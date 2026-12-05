import { describe, expect, it } from 'vitest';

import { addDays, shanghaiDay } from '../src/calendar';
import type { TelemetryEvent } from '../src/contract';
import { ALLOWED_ORIGIN, handleCollectorRequest } from '../src/handler';
import { retentionCutoffDay } from '../src/storage';
import worker from '../src/worker';
import { SqliteD1, migrationNames, readCollectorFile } from './support/sqliteD1';

// 第 4 类强制测试：迁移与查询在 Node 内置 SQLite（node:sqlite，与 D1 同为 SQLite 引擎）上真实执行，
// 样本数据经由请求处理函数写入，而不是手写 INSERT。

const LAUNCH_DAY = '2026-12-01';

/** 样本用户 a 至 h 的匿名标识（首段为 11111111 至 88888888）。 */
function anon(letter: string): string {
  const digit = (letter.charCodeAt(0) - 96).toString(16);
  return `${digit.repeat(8)}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`;
}

/** 上海某日中午对应的时刻。 */
function noonOf(day: string): Date {
  return new Date(`${day}T04:00:00.000Z`);
}

async function ingest(
  db: SqliteD1,
  anonymousId: string,
  now: Date,
  events: TelemetryEvent[],
): Promise<void> {
  const request = new Request('https://api.tellplot.com/v1/events', {
    method: 'POST',
    headers: {
      origin: ALLOWED_ORIGIN,
      'content-type': 'text/plain;charset=UTF-8',
      'user-agent': 'Mozilla/5.0 SampleUA',
      'cf-connecting-ip': '203.0.113.9',
    },
    body: JSON.stringify({ anonymousId, appVersion: 'd6bd35a', events }),
  });
  const response = await handleCollectorRequest(request, { db, now: () => now });
  expect(response.status).toBe(204);
}

function created(
  source: 'paste' | 'sample' | 'file',
  first: boolean,
  elapsed: '<30s' | '30-60s' | '60-120s' | '>120s' | 'none',
): TelemetryEvent {
  return {
    event: 'chart_created',
    props: { source, family: 'waterfall', series: 1, rows: '1-10', first, elapsed },
  };
}

function exportedAs(format: 'png' | 'svg' | 'copy' | 'file'): TelemetryEvent {
  return format === 'file'
    ? { event: 'exported', props: { format, scale: 'none', transparent: 'none' } }
    : { event: 'exported', props: { format, scale: 2, transparent: false } };
}

const opened: TelemetryEvent = { event: 'workbench_opened', props: {} };
const reopened: TelemetryEvent = { event: 'chart_reopened', props: {} };
const edited: TelemetryEvent = { event: 'view_edited', props: {} };
const updated: TelemetryEvent = { event: 'data_updated', props: { mode: 'repaste', reset: false } };
const importFailed: TelemetryEvent = {
  event: 'import_failed',
  props: { source: 'paste', code: 'EMPTY_CELL' },
};

/**
 * 样本（上线日 2026-12-01，窗口 2026-12-01 至 2027-01-25）：
 * A 粘贴成图并导出 PNG（上海 12-01 00:30，测试时区边界），12-08 回访          → SC-009 分子；SC-010 回访
 * B 粘贴成图，只导出图表文件，同一 ISO 周内两天使用                            → SC-009 仅分母；不回访
 * C 示例成图并导出 SVG，下一周只打开工作台                                     → 不入 SC-009；不回访
 * D 粘贴成图（耗时 >120s），复制图片；窗口最后一天 2027-01-25 更新数据          → SC-009 分子；SC-010 回访
 * E 上线前（11-30）编辑过，窗口内只在 12-08 一周使用                            → 不回访
 * F 窗口内 2027-01-20 使用，2027-02-01（窗口外）再次使用                        → 不回访
 * G 只有 import_failed 与 workbench_opened，跨两周                             → 不是使用者
 * H 没有粘贴成图，但在 12-01 与 12-15 导出 PNG                                  → 不入 SC-009；SC-010 回访
 */
async function seedSample(db: SqliteD1): Promise<void> {
  await ingest(db, anon('a'), new Date('2026-11-30T16:30:00.000Z'), [
    opened,
    created('paste', true, '<30s'),
    exportedAs('png'),
  ]);
  await ingest(db, anon('a'), noonOf('2026-12-08'), [reopened]);

  await ingest(db, anon('b'), noonOf('2026-12-02'), [created('paste', true, '30-60s')]);
  await ingest(db, anon('b'), noonOf('2026-12-03'), [edited, exportedAs('file')]);

  await ingest(db, anon('c'), noonOf('2026-12-01'), [
    created('sample', true, '<30s'),
    exportedAs('svg'),
  ]);
  await ingest(db, anon('c'), noonOf('2026-12-09'), [opened]);

  await ingest(db, anon('d'), noonOf('2026-12-05'), [created('paste', true, '>120s')]);
  await ingest(db, anon('d'), noonOf('2026-12-06'), [
    created('paste', false, '<30s'),
    exportedAs('copy'),
  ]);
  await ingest(db, anon('d'), new Date('2027-01-25T15:59:00.000Z'), [updated]);

  await ingest(db, anon('e'), noonOf('2026-11-30'), [edited]);
  await ingest(db, anon('e'), noonOf('2026-12-08'), [edited]);

  await ingest(db, anon('f'), noonOf('2027-01-20'), [reopened]);
  await ingest(db, anon('f'), noonOf('2027-02-01'), [reopened]);

  await ingest(db, anon('g'), noonOf('2026-12-01'), [opened, importFailed]);
  await ingest(db, anon('g'), noonOf('2026-12-15'), [opened, importFailed]);

  await ingest(db, anon('h'), noonOf('2026-12-01'), [exportedAs('png')]);
  await ingest(db, anon('h'), noonOf('2026-12-15'), [exportedAs('png')]);
}

function withLaunchDay(sql: string, day: string): string {
  return sql.replaceAll('__LAUNCH_DAY__', `'${day}'`);
}

describe('migrated schema', () => {
  it('creates only the columns allowed by TDR-027-A', () => {
    const db = SqliteD1.migrated();
    const columns = db.all("SELECT name FROM pragma_table_info('events') ORDER BY cid");
    expect(columns.map(column => column['name'])).toEqual([
      'id',
      'anon_id',
      'event',
      'props',
      'app_version',
      'day',
      'iso_week',
    ]);
    const tables = db.all(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
    );
    expect(tables.map(table => table['name'])).toEqual(['events']);
  });

  it('rejects malformed rows at the database layer as defence in depth', () => {
    const db = SqliteD1.migrated();
    const insert = db.db.prepare(
      'INSERT INTO events (anon_id, event, props, app_version, day, iso_week) VALUES (?, ?, ?, ?, ?, ?)',
    );
    const valid = [anon('a'), 'chart_reopened', '{}', 'd6bd35a', '2026-12-01', '2026-W49'] as const;
    expect(() => insert.run(...valid)).not.toThrow();
    const broken: [number, string][] = [
      [0, '203.0.113.9'],
      [0, 'AAAAAAAA-aaaa-4aaa-8aaa-aaaaaaaaaaaa'],
      [0, '11111111-aaaa-1aaa-8aaa-aaaaaaaaaaaa'],
      [0, '11111111-aaaa-4aaa-7aaa-aaaaaaaaaaaa'],
      [0, '11111111-aaaa-4aaa-caaa-aaaaaaaaaaaa'],
      [0, '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaa'],
      [0, '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaaa'],
      [0, '11111111aaaaa-4aaa-8aaa-aaaaaaaaaaaa'],
      [0, '1111-111-aaaa-4aaa-8aaa-aaaaaaaaaaaa'],
      [0, '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaag'],
      [0, '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaa '],
      [0, '11111111_aaaa_4aaa_8aaa_aaaaaaaaaaaa'],
      [1, 'Chart Created'],
      [2, 'not json'],
      [2, '["array"]'],
      [2, JSON.stringify({ text: 'x'.repeat(600) })],
      [3, 'Mozilla/5.0'],
      [4, '2026/12/01'],
      [5, '2026-49'],
    ];
    for (const [index, value] of broken) {
      const row: string[] = [...valid];
      row[index] = value;
      expect(() => insert.run(...row), `${index}=${value}`).toThrow(/CHECK constraint failed/);
    }
  });
});

describe('D1 platform limits', () => {
  // D1 把 LIKE 与 GLOB 的模式限制在 50 字节以内，超过时语句在运行期失败；node:sqlite 默认上限
  // 是 50000 字节，不会暴露这个问题，所以对最终 schema 里的每个模式做静态检查。
  const D1_PATTERN_LIMIT_BYTES = 50;

  it('keeps every LIKE and GLOB pattern in the final schema within the D1 limit', () => {
    const db = SqliteD1.migrated();
    const definitions = db
      .all('SELECT sql FROM sqlite_master WHERE sql IS NOT NULL')
      .map(row => String(row['sql']));
    const patterns = definitions.flatMap(sql =>
      [...sql.matchAll(/\b(?:GLOB|LIKE)\s+'((?:[^']|'')*)'/giu)].map(match => match[1] ?? ''),
    );
    expect(patterns.length).toBeGreaterThanOrEqual(4);
    for (const pattern of patterns) {
      expect(new TextEncoder().encode(pattern).length, pattern).toBeLessThanOrEqual(
        D1_PATTERN_LIMIT_BYTES,
      );
    }
  });

  it('accepts every UUID v4 variant nibble', () => {
    const db = SqliteD1.migrated();
    const insert = db.db.prepare(
      "INSERT INTO events (anon_id, event, props, app_version, day, iso_week) VALUES (?, 'chart_reopened', '{}', 'd6bd35a', '2026-12-01', '2026-W49')",
    );
    for (const variant of ['8', '9', 'a', 'b']) {
      expect(
        () => insert.run(`0123abcd-4567-4ef0-${variant}123-456789abcdef`),
        variant,
      ).not.toThrow();
    }
  });

  it('keeps rows and indexes when a database created by 0001 is upgraded', () => {
    const [first, ...rest] = migrationNames();
    expect(first).toBe('0001_init.sql');
    const db = new SqliteD1();
    db.applyMigration('0001_init.sql');
    db.db.exec(
      `INSERT INTO events (anon_id, event, props, app_version, day, iso_week) VALUES ('${anon('a')}', 'chart_reopened', '{}', 'd6bd35a', '2026-12-01', '2026-W49')`,
    );
    for (const name of rest) {
      db.applyMigration(name);
    }
    expect(db.all('SELECT anon_id, event, day FROM events')).toEqual([
      { anon_id: anon('a'), event: 'chart_reopened', day: '2026-12-01' },
    ]);
    const indexes = db.all(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    );
    expect(indexes.map(index => index['name'])).toEqual([
      'events_anon_week',
      'events_day',
      'events_event_anon',
    ]);
  });
});

describe('ingestion writes into the migrated schema', () => {
  it('stores server-side day and ISO week and nothing from request headers', async () => {
    const db = SqliteD1.migrated();
    await ingest(db, anon('a'), new Date('2026-11-30T16:30:00.000Z'), [exportedAs('png')]);
    const rows = db.all('SELECT anon_id, event, props, app_version, day, iso_week FROM events');
    expect(rows).toEqual([
      {
        anon_id: anon('a'),
        event: 'exported',
        props: '{"format":"png","scale":2,"transparent":false}',
        app_version: 'd6bd35a',
        day: '2026-12-01',
        iso_week: '2026-W49',
      },
    ]);
    const dump = JSON.stringify(db.all('SELECT * FROM events'));
    expect(dump).not.toContain('Mozilla');
    expect(dump).not.toContain('203.0.113.9');
  });
});

describe('SC queries on sample data', () => {
  it('SC-009 counts paste creators who exported an image', async () => {
    const db = SqliteD1.migrated();
    await seedSample(db);
    expect(db.all(readCollectorFile('queries/sc009_export_rate.sql'))).toEqual([
      { denominator: 3, numerator: 2, percent: 66.7 },
    ]);
  });

  it('SC-009 returns NULL percent on an empty table', () => {
    const db = SqliteD1.migrated();
    expect(db.all(readCollectorFile('queries/sc009_export_rate.sql'))).toEqual([
      { denominator: 0, numerator: 0, percent: null },
    ]);
  });

  it('SC-010 counts users with usage in two or more ISO weeks inside the 8-week window', async () => {
    const db = SqliteD1.migrated();
    await seedSample(db);
    const sql = withLaunchDay(readCollectorFile('queries/sc010_weekly_return.sql'), LAUNCH_DAY);
    expect(db.all(sql)).toEqual([
      {
        window_start: '2026-12-01',
        window_end: '2027-01-25',
        launch_day_valid: 1,
        returning_users: 3,
        active_users: 7,
      },
    ]);
  });

  it('SC-010 fails loudly when the launch day placeholder is not replaced', () => {
    const db = SqliteD1.migrated();
    expect(() => db.all(readCollectorFile('queries/sc010_weekly_return.sql'))).toThrow(
      /no such column: __LAUNCH_DAY__/,
    );
  });

  it('SC-010 flags a malformed launch day', () => {
    const db = SqliteD1.migrated();
    const sql = withLaunchDay(readCollectorFile('queries/sc010_weekly_return.sql'), '2026-12-1');
    expect(db.all(sql)[0]?.['launch_day_valid']).toBe(0);
  });

  it('SC-012 measures first paste charts within 60 seconds', async () => {
    const db = SqliteD1.migrated();
    await seedSample(db);
    expect(db.all(readCollectorFile('queries/sc012_first_chart_time.sql'))).toEqual([
      {
        first_paste_charts: 3,
        within_60s: 2,
        percent_within_60s: 66.7,
        bucket_under_30s: 1,
        bucket_30_60s: 1,
        bucket_60_120s: 0,
        bucket_over_120s: 1,
        bucket_none: 0,
      },
    ]);
  });
});

describe('retention cleanup', () => {
  async function seedAges(db: SqliteD1, today: string, ages: number[]): Promise<void> {
    for (const age of ages) {
      await ingest(db, anon('a'), noonOf(addDays(today, -age)), [reopened]);
    }
  }

  function remainingDays(db: SqliteD1): string[] {
    return db.all('SELECT day FROM events ORDER BY day DESC').map(row => String(row['day']));
  }

  it('the manual SQL keeps the latest 180 Shanghai days relative to the real clock', async () => {
    const db = SqliteD1.migrated();
    const today = shanghaiDay(new Date());
    await seedAges(db, today, [0, 1, 179, 180, 181, 400]);
    db.db.exec(readCollectorFile('queries/retention_cleanup.sql'));
    expect(remainingDays(db)).toEqual([today, addDays(today, -1), addDays(today, -179)]);
  });

  it('the Worker cron applies the same rule for its scheduled time', async () => {
    const db = SqliteD1.migrated();
    const scheduledTime = new Date('2027-06-01T19:00:00.000Z');
    const today = shanghaiDay(scheduledTime);
    expect(today).toBe('2027-06-02');
    expect(retentionCutoffDay(scheduledTime)).toBe('2026-12-04');
    await seedAges(db, today, [0, 179, 180, 181]);
    const pending: Promise<unknown>[] = [];
    worker.scheduled(
      { scheduledTime: scheduledTime.getTime() },
      { DB: db },
      {
        waitUntil: promise => pending.push(promise),
      },
    );
    await Promise.all(pending);
    expect(remainingDays(db)).toEqual([today, addDays(today, -179)]);
  });

  it('deletes smoke-test data for one anonymous id only', async () => {
    const db = SqliteD1.migrated();
    await seedSample(db);
    const before = db.all('SELECT count(*) AS n FROM events')[0]?.['n'];
    const aRows = db.all(`SELECT count(*) AS n FROM events WHERE anon_id = '${anon('a')}'`)[0]?.[
      'n'
    ];
    const sql = readCollectorFile('queries/delete_anon_id.sql').replaceAll(
      '__ANON_ID__',
      `'${anon('a')}'`,
    );
    db.db.exec(sql);
    expect(db.all('SELECT count(*) AS n FROM events')[0]?.['n']).toBe(
      Number(before) - Number(aRows),
    );
    expect(db.all(`SELECT count(*) AS n FROM events WHERE anon_id = '${anon('a')}'`)).toEqual([
      { n: 0 },
    ]);
    expect(() => db.db.exec(readCollectorFile('queries/delete_anon_id.sql'))).toThrow(
      /no such column: __ANON_ID__/,
    );
  });
});
