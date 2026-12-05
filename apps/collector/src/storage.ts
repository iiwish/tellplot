import { addDays, isoWeekOfDay, shanghaiDay } from './calendar';
import type { TelemetryBatch, TelemetryEvent } from './contract';
import type { D1DatabaseLike, D1Value } from './d1';

/**
 * 写入列只有这六个：不保存精确时间、IP、User-Agent、referrer、URL 或任何请求头。
 * 列定义见 `migrations/` 下最新一次重建事件表的迁移。
 */
export const INSERT_EVENT_SQL =
  'INSERT INTO events (anon_id, event, props, app_version, day, iso_week) VALUES (?1, ?2, ?3, ?4, ?5, ?6)';

/** 事件保存天数（spec R9 / TDR-027-D）。 */
export const EVENT_RETENTION_DAYS = 180;

/** 删除 `day` 早于或等于截止日的事件；截止日由 `retentionCutoffDay` 计算。 */
export const DELETE_EXPIRED_EVENTS_SQL = 'DELETE FROM events WHERE day <= ?1';

export interface EventRow {
  readonly anonId: string;
  readonly event: string;
  readonly props: string;
  readonly appVersion: string;
  readonly day: string;
  readonly isoWeek: string;
}

/** 以排序后的键序列化已校验的属性，使相同属性始终得到相同文本。 */
export function canonicalProps(event: TelemetryEvent): string {
  const props: Readonly<Record<string, string | number | boolean>> = event.props;
  const sorted: Record<string, string | number | boolean> = {};
  for (const key of Object.keys(props).sort()) {
    const value = props[key];
    if (value !== undefined) {
      sorted[key] = value;
    }
  }
  return JSON.stringify(sorted);
}

/** 由已校验的批次与服务端时间生成写入行；日期与 ISO 周只由服务端决定。 */
export function buildEventRows(batch: TelemetryBatch, now: Date): EventRow[] {
  const day = shanghaiDay(now);
  const isoWeek = isoWeekOfDay(day);
  return batch.events.map(event => ({
    anonId: batch.anonymousId,
    event: event.event,
    props: canonicalProps(event),
    appVersion: batch.appVersion,
    day,
    isoWeek,
  }));
}

export async function writeEventRows(db: D1DatabaseLike, rows: readonly EventRow[]): Promise<void> {
  const statements = rows.map(row => {
    const values: D1Value[] = [
      row.anonId,
      row.event,
      row.props,
      row.appVersion,
      row.day,
      row.isoWeek,
    ];
    return db.prepare(INSERT_EVENT_SQL).bind(...values);
  });
  await db.batch(statements);
}

/**
 * 保留期截止日：上海今天往前 180 天。`day` 不晚于该日的事件已满 180 天，应删除；
 * 保留的是最近 180 个自然日（含今天）。
 */
export function retentionCutoffDay(now: Date): string {
  return addDays(shanghaiDay(now), -EVENT_RETENTION_DAYS);
}

export async function deleteExpiredEvents(db: D1DatabaseLike, now: Date): Promise<void> {
  await db.prepare(DELETE_EXPIRED_EVENTS_SQL).bind(retentionCutoffDay(now)).run();
}
