import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import {
  EVENT_PROPERTY_SCHEMAS,
  MAX_BODY_BYTES,
  TELEMETRY_EVENT_NAMES,
  isAnonymousId,
  isAppVersion,
  validateTelemetryEvent,
  type TelemetryEvent,
  type TelemetryEventName,
} from '../src/contract';
import { ALLOWED_ORIGIN, handleCollectorRequest } from '../src/handler';
import { INSERT_EVENT_SQL } from '../src/storage';
import worker from '../src/worker';
import { RecordingD1 } from './support/recordingD1';

const ENDPOINT = 'https://api.tellplot.com/v1/events';
const ANON = '3b241101-e2bb-4255-8caf-4136c566a962';
const APP_VERSION = 'd6bd35a';
// 2026-11-29T16:30Z 为上海时间 2026-11-30 00:30（ISO 2026-W49 周一）。
const NOW = new Date('2026-11-29T16:30:00.000Z');

const SENSITIVE_HEADERS = {
  'user-agent': 'Mozilla/5.0 (SensitiveUA-7f3a) Chrome/131.0',
  'cf-connecting-ip': '203.0.113.77',
  'x-forwarded-for': '198.51.100.23, 203.0.113.77',
  'x-real-ip': '203.0.113.77',
  referer: 'https://tellplot.com/playground?fixture=secret-referrer',
  'accept-language': 'zh-CN,zh;q=0.9',
  cookie: 'session=cookie-secret',
};
const SENSITIVE_STRINGS = [
  'SensitiveUA',
  'Mozilla',
  '203.0.113.77',
  '198.51.100.23',
  'secret-referrer',
  'zh-CN',
  'cookie-secret',
];

const chartCreated: TelemetryEvent = {
  event: 'chart_created',
  props: {
    source: 'paste',
    family: 'categorical',
    series: 2,
    rows: '11-30',
    first: true,
    elapsed: '30-60s',
  },
};
const exported: TelemetryEvent = {
  event: 'exported',
  props: { format: 'png', scale: 2, transparent: false },
};

function body(events: unknown[], extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ anonymousId: ANON, appVersion: APP_VERSION, events, ...extra });
}

interface RequestOptions {
  readonly method?: string;
  readonly url?: string;
  readonly origin?: string | null;
  readonly contentType?: string | null;
  readonly headers?: Record<string, string>;
  readonly body?: BodyInit | null;
}

function request(options: RequestOptions = {}): Request {
  const method = options.method ?? 'POST';
  const headers = new Headers(options.headers);
  const origin = options.origin === undefined ? ALLOWED_ORIGIN : options.origin;
  if (origin !== null) headers.set('origin', origin);
  const contentType = options.contentType === undefined ? 'text/plain' : options.contentType;
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const init: RequestInit = { method, headers };
  if (hasBody) {
    init.body = options.body === undefined ? body([chartCreated]) : options.body;
  }
  const result = new Request(options.url ?? ENDPOINT, init);
  // Node 会为字符串请求体自动补 `text/plain;charset=UTF-8`；按测试意图覆盖或删除。
  if (contentType === null) {
    result.headers.delete('content-type');
  } else {
    result.headers.set('content-type', contentType);
  }
  return result;
}

let db: RecordingD1;
let consoleSpies: MockInstance[];

async function send(req: Request): Promise<Response> {
  return handleCollectorRequest(req, { db, now: () => NOW });
}

beforeEach(() => {
  db = new RecordingD1();
  consoleSpies = (['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).map(method =>
    vi.spyOn(console, method).mockImplementation(() => undefined),
  );
});

afterEach(() => {
  // Security And Privacy：接收端不写任何日志（更不能写包含请求内容的日志）。
  for (const spy of consoleSpies) {
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  }
});

async function expectRejected(response: Response, status: number, error: string): Promise<void> {
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error });
  expect(db.executed).toEqual([]);
}

describe('accepting events', () => {
  it('writes one row per event and answers 204 with CORS headers', async () => {
    const response = await send(request({ body: body([chartCreated, exported]) }));
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe(ALLOWED_ORIGIN);
    expect(response.headers.get('vary')).toBe('Origin');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('access-control-allow-credentials')).toBeNull();
    expect(db.executed).toEqual([
      {
        sql: INSERT_EVENT_SQL,
        values: [
          ANON,
          'chart_created',
          '{"elapsed":"30-60s","family":"categorical","first":true,"rows":"11-30","series":2,"source":"paste"}',
          APP_VERSION,
          '2026-11-30',
          '2026-W49',
        ],
      },
      {
        sql: INSERT_EVENT_SQL,
        values: [
          ANON,
          'exported',
          '{"format":"png","scale":2,"transparent":false}',
          APP_VERSION,
          '2026-11-30',
          '2026-W49',
        ],
      },
    ]);
  });

  it('accepts text/plain with a charset parameter as sent by sendBeacon', async () => {
    for (const contentType of ['text/plain;charset=UTF-8', 'Text/Plain; charset=utf-8']) {
      db = new RecordingD1();
      const response = await send(request({ contentType }));
      expect(response.status, contentType).toBe(204);
      expect(db.executed).toHaveLength(1);
    }
  });

  it('routes fetch through the Worker entry with the DB binding', async () => {
    const response = await worker.fetch(request(), { DB: db });
    expect(response.status).toBe(204);
    expect(db.executed).toHaveLength(1);
  });
});

describe('mandatory 1: closed schema and whitelist rejection', () => {
  it.each([
    ['unknown event', body([{ event: 'page_view', props: {} }])],
    ['unknown event field', body([{ ...chartCreated, url: 'https://tellplot.com/x' }])],
    [
      'unknown property',
      body([{ event: 'pro_opened', props: { placement: 'home', label: '营业收入' } }]),
    ],
    [
      'free text property value',
      body([{ event: 'import_failed', props: { source: 'paste', code: '收入 1,234.5 万' } }]),
    ],
    [
      'amount as property value',
      body([{ event: 'exported', props: { ...exported.props, scale: 1234.5 } }]),
    ],
    ['missing property', body([{ event: 'pro_opened', props: {} }])],
    ['unknown envelope field', body([chartCreated], { userAgent: 'Mozilla' })],
    ['referrer envelope field', body([chartCreated], { referrer: 'https://example.com' })],
    ['email-like anonymous id', body([chartCreated], { anonymousId: 'a@example.com' })],
    ['invalid app version', body([chartCreated], { appVersion: 'dev build' })],
    ['empty batch', body([])],
    ['too many events', body(Array.from({ length: 21 }, () => chartCreated))],
    [
      'prototype key',
      `{"anonymousId":"${ANON}","appVersion":"${APP_VERSION}","events":[],"__proto__":{}}`,
    ],
    ['array body', JSON.stringify([chartCreated])],
    ['null body', 'null'],
    ['invalid JSON', '{"anonymousId":'],
    ['empty body', ''],
  ])('rejects %s with 400 and writes nothing', async (_, payload) => {
    await expectRejected(await send(request({ body: payload })), 400, 'INVALID_BODY');
  });

  it('rejects the whole batch when any event is invalid', async () => {
    const payload = body([chartCreated, exported, { event: 'nope', props: {} }]);
    await expectRejected(await send(request({ body: payload })), 400, 'INVALID_BODY');
  });

  it('rejects invalid UTF-8', async () => {
    const bytes = new Uint8Array([0x7b, 0xff, 0xfe, 0x7d]);
    await expectRejected(await send(request({ body: bytes })), 400, 'INVALID_BODY');
  });

  it('never echoes request content in the error response', async () => {
    const payload = body([
      { event: 'pro_opened', props: { placement: 'home', note: 'SECRET-NOTE' } },
    ]);
    const response = await send(request({ body: payload }));
    expect(await response.text()).not.toContain('SECRET');
  });
});

describe('mandatory 2: body size, origin, content type and method limits', () => {
  it('accepts a body of exactly the limit and rejects one byte more', async () => {
    const base = body([chartCreated]);
    const exact = base + ' '.repeat(MAX_BODY_BYTES - base.length);
    expect(new TextEncoder().encode(exact).length).toBe(MAX_BODY_BYTES);
    expect((await send(request({ body: exact }))).status).toBe(204);
    db = new RecordingD1();
    await expectRejected(await send(request({ body: `${exact} ` })), 413, 'PAYLOAD_TOO_LARGE');
  });

  it('counts bytes, not characters', async () => {
    const payload = body([chartCreated], { padding: '万'.repeat(1400) });
    expect(payload.length).toBeLessThan(MAX_BODY_BYTES);
    await expectRejected(await send(request({ body: payload })), 413, 'PAYLOAD_TOO_LARGE');
  });

  it('rejects a declared Content-Length over the limit before reading the body', async () => {
    const req = request({ headers: { 'content-length': String(MAX_BODY_BYTES + 1) } });
    await expectRejected(await send(req), 413, 'PAYLOAD_TOO_LARGE');
    expect(req.bodyUsed).toBe(false);
  });

  it('enforces the limit on streamed bodies without Content-Length', async () => {
    const chunk = new TextEncoder().encode('x'.repeat(1024));
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(chunk);
      },
    });
    const req = new Request(ENDPOINT, {
      method: 'POST',
      headers: { origin: ALLOWED_ORIGIN, 'content-type': 'text/plain' },
      body: stream,
      duplex: 'half',
    } as RequestInit);
    await expectRejected(await send(req), 413, 'PAYLOAD_TOO_LARGE');
    expect(pulled).toBeLessThanOrEqual(Math.ceil(MAX_BODY_BYTES / chunk.length) + 2);
  });

  it.each([
    ['missing', null],
    ['other site', 'https://evil.example'],
    ['http scheme', 'http://tellplot.com'],
    ['www subdomain', 'https://www.tellplot.com'],
    ['suffix attack', 'https://tellplot.com.evil.example'],
    ['explicit port', 'https://tellplot.com:443'],
    ['opaque origin', 'null'],
    ['localhost', 'http://localhost:5173'],
    ['vercel preview', 'https://tellplot-git-feature.vercel.app'],
  ])('rejects POST from %s origin with 403', async (_, origin) => {
    const response = await send(request({ origin }));
    await expectRejected(response, 403, 'ORIGIN_NOT_ALLOWED');
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
  });

  it.each([
    ['missing', null],
    ['application/json', 'application/json'],
    ['form', 'application/x-www-form-urlencoded'],
    ['text/html', 'text/html'],
    ['look-alike', 'text/plainx'],
  ])('rejects %s content type with 415', async (_, contentType) => {
    await expectRejected(await send(request({ contentType })), 415, 'UNSUPPORTED_CONTENT_TYPE');
  });

  it.each(['GET', 'PUT', 'DELETE', 'PATCH'])(
    'rejects %s with 405 and an Allow header',
    async method => {
      const response = await send(request({ method }));
      await expectRejected(response, 405, 'METHOD_NOT_ALLOWED');
      expect(response.headers.get('allow')).toBe('POST, OPTIONS');
    },
  );

  it.each([
    'https://api.tellplot.com/',
    'https://api.tellplot.com/v1/interest',
    'https://api.tellplot.com/v1/events/',
    'https://api.tellplot.com/v2/events',
  ])('answers 404 for %s', async url => {
    await expectRejected(await send(request({ url })), 404, 'NOT_FOUND');
  });

  it('answers CORS preflight from the allowed origin', async () => {
    const response = await send(
      request({
        method: 'OPTIONS',
        body: null,
        contentType: null,
        headers: {
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type',
        },
      }),
    );
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe(ALLOWED_ORIGIN);
    expect(response.headers.get('access-control-allow-methods')).toBe('POST');
    expect(response.headers.get('access-control-allow-headers')).toBe('Content-Type');
    expect(response.headers.get('access-control-max-age')).toBe('86400');
    expect(response.headers.get('vary')).toBe('Origin');
    expect(db.executed).toEqual([]);
  });

  it('refuses CORS preflight from other origins', async () => {
    const response = await send(
      request({ method: 'OPTIONS', body: null, contentType: null, origin: 'https://evil.example' }),
    );
    expect(response.status).toBe(403);
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
    expect(response.headers.get('access-control-allow-methods')).toBeNull();
  });

  it('returns 503 without logging when storage fails', async () => {
    db.failWith = new Error(`D1 failure mentioning ${ANON}`);
    const response = await send(request());
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'STORAGE_UNAVAILABLE' });
  });
});

describe('mandatory 3: stored records contain no IP, User-Agent or free text', () => {
  const everyEvent: TelemetryEvent[] = TELEMETRY_EVENT_NAMES.map(name => {
    const schema: Readonly<Record<string, readonly unknown[]>> = EVENT_PROPERTY_SCHEMAS[name];
    const props = Object.fromEntries(
      Object.entries(schema).map(([key, values]) => [key, values[values.length - 1]]),
    );
    const result = validateTelemetryEvent({ event: name, props });
    if (!result.ok) throw new Error(`fixture for ${name} is invalid`);
    return result.value;
  });

  it('binds only contract-derived values for every event type', async () => {
    const response = await send(request({ headers: SENSITIVE_HEADERS, body: body(everyEvent) }));
    expect(response.status).toBe(204);
    expect(db.executed).toHaveLength(everyEvent.length);
    for (const [index, statement] of db.executed.entries()) {
      expect(statement.sql).toBe(INSERT_EVENT_SQL);
      expect(statement.values).toHaveLength(6);
      const [anonId, event, props, appVersion, day, isoWeek] = statement.values;
      expect(isAnonymousId(anonId)).toBe(true);
      expect(TELEMETRY_EVENT_NAMES).toContain(event);
      expect(event).toBe(everyEvent[index]?.event);
      expect(typeof props).toBe('string');
      const parsedProps = JSON.parse(String(props)) as unknown;
      expect(validateTelemetryEvent({ event, props: parsedProps })).toEqual({
        ok: true,
        value: everyEvent[index],
      });
      expect(isAppVersion(appVersion)).toBe(true);
      expect(day).toBe('2026-11-30');
      expect(isoWeek).toBe('2026-W49');
      for (const value of statement.values) {
        for (const sensitive of SENSITIVE_STRINGS) {
          expect(String(value)).not.toContain(sensitive);
        }
      }
    }
  });

  it('does not reference IP, UA, referrer or precise time columns in the insert', () => {
    const columns = /\(([^)]*)\)\s*VALUES/i
      .exec(INSERT_EVENT_SQL)?.[1]
      ?.split(',')
      .map(c => c.trim());
    expect(columns).toEqual(['anon_id', 'event', 'props', 'app_version', 'day', 'iso_week']);
  });

  it('cannot persist free text even when smuggled into allowed fields', async () => {
    const smuggled = [
      body([{ event: 'pro_opened', props: { placement: 'home ' } }]),
      body([{ event: 'pro_opened', props: { placement: ['home'] } }]),
      body([{ event: 'pro_opened', props: { placement: { value: 'home' } } }]),
      body([{ event: 'chart_created ', props: chartCreated.props }]),
      body([chartCreated], { appVersion: 'd6bd35a 营业收入' }),
      body([chartCreated], { anonymousId: `${ANON} 营业收入` }),
    ];
    for (const payload of smuggled) {
      const response = await send(request({ body: payload, headers: SENSITIVE_HEADERS }));
      expect(response.status, payload).toBe(400);
    }
    expect(db.executed).toEqual([]);
  });

  it('stores props as canonical JSON regardless of client key order', async () => {
    const reordered = {
      event: 'exported',
      props: { transparent: 'none', scale: 'none', format: 'file' },
    };
    await send(request({ body: body([reordered]) }));
    expect(db.executed[0]?.values[2]).toBe('{"format":"file","scale":"none","transparent":"none"}');
  });

  it('keeps every event name in the whitelist typed', () => {
    const names: readonly TelemetryEventName[] = TELEMETRY_EVENT_NAMES;
    expect(names.length).toBe(11);
  });
});
