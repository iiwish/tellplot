import { describe, expect, it } from 'vitest';

import {
  EVENT_PROPERTY_SCHEMAS,
  IMPORT_ERROR_CODES,
  MAX_BODY_BYTES,
  MAX_EVENTS_PER_BATCH,
  TELEMETRY_EVENT_NAMES,
  USAGE_EVENT_NAMES,
  bucketElapsed,
  bucketRows,
  isAnonymousId,
  isAppVersion,
  serializeTelemetryBatch,
  utf8ByteLength,
  validateTelemetryBatch,
  validateTelemetryEvent,
  type TelemetryEvent,
} from '../src/contract';

const ANON = '3b241101-e2bb-4255-8caf-4136c566a962';

function batch(events: unknown[], overrides: Record<string, unknown> = {}): unknown {
  return { anonymousId: ANON, appVersion: 'd6bd35a', events, ...overrides };
}

const validEvents: TelemetryEvent[] = [
  { event: 'workbench_opened', props: {} },
  {
    event: 'chart_created',
    props: {
      source: 'paste',
      family: 'waterfall',
      series: 1,
      rows: '11-30',
      first: true,
      elapsed: '<30s',
    },
  },
  { event: 'import_failed', props: { source: 'paste', code: 'AMBIGUOUS_UNIT' } },
  { event: 'data_updated', props: { mode: 'panel', reset: false } },
  { event: 'view_edited', props: {} },
  { event: 'chart_reopened', props: {} },
  { event: 'exported', props: { format: 'png', scale: 3, transparent: true } },
  { event: 'exported', props: { format: 'file', scale: 'none', transparent: 'none' } },
  { event: 'export_failed', props: { format: 'copy', code: 'CLIPBOARD_REJECTED' } },
  { event: 'copy_fallback_shown', props: {} },
  { event: 'pro_opened', props: { placement: 'home' } },
  { event: 'pro_email_submitted', props: {} },
];

describe('event whitelist', () => {
  it('defines exactly the TDR-027-D event set', () => {
    expect([...TELEMETRY_EVENT_NAMES].sort()).toEqual(
      [
        'workbench_opened',
        'chart_created',
        'import_failed',
        'data_updated',
        'view_edited',
        'chart_reopened',
        'exported',
        'export_failed',
        'copy_fallback_shown',
        'pro_opened',
        'pro_email_submitted',
      ].sort(),
    );
  });

  it('defines SC-010 usage events as a subset of the whitelist', () => {
    expect([...USAGE_EVENT_NAMES].sort()).toEqual(
      ['chart_created', 'data_updated', 'view_edited', 'chart_reopened', 'exported'].sort(),
    );
  });

  it('only allows enumerated, boolean or bucket values (no free-text property)', () => {
    for (const name of TELEMETRY_EVENT_NAMES) {
      const schema: Readonly<Record<string, readonly unknown[]>> = EVENT_PROPERTY_SCHEMAS[name];
      for (const [key, allowed] of Object.entries(schema)) {
        expect(allowed.length, `${name}.${key}`).toBeGreaterThan(0);
        for (const value of allowed) {
          expect(['string', 'number', 'boolean'], `${name}.${key}`).toContain(typeof value);
          if (typeof value === 'string') {
            expect(value.length, `${name}.${key}`).toBeLessThanOrEqual(40);
          }
        }
      }
    }
  });

  it('uses the import error codes as the import_failed.code enum', () => {
    expect(EVENT_PROPERTY_SCHEMAS.import_failed.code).toBe(IMPORT_ERROR_CODES);
    expect(new Set(IMPORT_ERROR_CODES).size).toBe(IMPORT_ERROR_CODES.length);
  });
});

describe('validateTelemetryEvent', () => {
  it.each(validEvents.map(event => [event.event, event] as const))('accepts %s', (_, event) => {
    expect(validateTelemetryEvent(event)).toEqual({ ok: true, value: event });
  });

  it('rejects unknown event names', () => {
    const result = validateTelemetryEvent({ event: 'page_view', props: {} });
    expect(result).toEqual({ ok: false, issues: [{ path: 'event', reason: 'unknown_event' }] });
  });

  it('rejects unknown top-level fields', () => {
    const result = validateTelemetryEvent({ event: 'view_edited', props: {}, url: '/x' });
    expect(result.ok).toBe(false);
    expect(result.ok ? [] : result.issues).toContainEqual({ path: 'url', reason: 'unknown_field' });
  });

  it('rejects unknown property fields, including prototype keys', () => {
    for (const extra of ['label', 'amount', '__proto__', 'constructor']) {
      const props = JSON.parse(`{"placement":"home","${extra}":"x"}`) as unknown;
      const result = validateTelemetryEvent({ event: 'pro_opened', props });
      expect(result.ok, extra).toBe(false);
      expect(result.ok ? [] : result.issues, extra).toContainEqual({
        path: `props.${extra}`,
        reason: 'unknown_field',
      });
    }
  });

  it('rejects missing properties and missing props object', () => {
    expect(validateTelemetryEvent({ event: 'pro_opened', props: {} })).toEqual({
      ok: false,
      issues: [{ path: 'props.placement', reason: 'missing_field' }],
    });
    expect(validateTelemetryEvent({ event: 'view_edited' })).toEqual({
      ok: false,
      issues: [{ path: 'props', reason: 'missing_field' }],
    });
  });

  it('rejects values outside the enum, including free text, amounts and wrong types', () => {
    const cases: [string, Record<string, unknown>][] = [
      ['pro_opened', { placement: 'sidebar' }],
      ['import_failed', { source: 'paste', code: '营业收入 12,345' }],
      ['import_failed', { source: 'paste', code: 'empty_cell' }],
      ['exported', { format: 'png', scale: '2', transparent: false }],
      ['exported', { format: 'png', scale: 2.5, transparent: false }],
      ['exported', { format: 'png', scale: 2, transparent: 'false' }],
      [
        'chart_created',
        {
          source: 'paste',
          family: 'waterfall',
          series: 1,
          rows: 12,
          first: true,
          elapsed: '<30s',
        },
      ],
      ['data_updated', { mode: 'panel', reset: 0 }],
    ];
    for (const [event, props] of cases) {
      const result = validateTelemetryEvent({ event, props });
      expect(result.ok, JSON.stringify(props)).toBe(false);
      expect(result.ok ? [] : result.issues.map(issue => issue.reason)).toContain('invalid_value');
    }
  });

  it('rejects non-object events and props', () => {
    for (const input of [null, [], 'chart_created', 1]) {
      expect(validateTelemetryEvent(input)).toEqual({
        ok: false,
        issues: [{ path: '', reason: 'not_object' }],
      });
    }
    expect(validateTelemetryEvent({ event: 'view_edited', props: [] })).toEqual({
      ok: false,
      issues: [{ path: 'props', reason: 'not_object' }],
    });
  });
});

describe('validateTelemetryBatch', () => {
  it('accepts a batch and returns a fresh validated copy', () => {
    const input = batch(validEvents);
    const result = validateTelemetryBatch(input);
    expect(result).toEqual({ ok: true, value: input });
    expect(result.ok && result.value).not.toBe(input);
  });

  it('rejects unknown envelope fields such as url, referrer or userAgent', () => {
    for (const field of ['url', 'referrer', 'userAgent', 'screen', 'timestamp']) {
      const result = validateTelemetryBatch(batch(validEvents.slice(0, 1), { [field]: 'x' }));
      expect(result.ok ? [] : result.issues, field).toContainEqual({
        path: field,
        reason: 'unknown_field',
      });
    }
  });

  it('rejects empty batches and batches over the limit', () => {
    expect(validateTelemetryBatch(batch([]))).toEqual({
      ok: false,
      issues: [{ path: 'events', reason: 'no_events' }],
    });
    const tooMany = Array.from({ length: MAX_EVENTS_PER_BATCH + 1 }, () => validEvents[0]);
    expect(validateTelemetryBatch(batch(tooMany))).toEqual({
      ok: false,
      issues: [{ path: 'events', reason: 'too_many_events' }],
    });
  });

  it('reports the index of an invalid event', () => {
    const result = validateTelemetryBatch(batch([validEvents[0], { event: 'nope', props: {} }]));
    expect(result).toEqual({
      ok: false,
      issues: [{ path: 'events[1].event', reason: 'unknown_event' }],
    });
  });

  it('rejects malformed anonymous ids and app versions', () => {
    for (const anonymousId of [
      'user@example.com',
      '3B241101-E2BB-4255-8CAF-4136C566A962',
      '3b241101-e2bb-1255-8caf-4136c566a962',
      '3b241101e2bb42558caf4136c566a962',
      '',
      42,
    ]) {
      const result = validateTelemetryBatch(batch(validEvents.slice(0, 1), { anonymousId }));
      expect(result.ok ? [] : result.issues, String(anonymousId)).toContainEqual({
        path: 'anonymousId',
        reason: 'invalid_anonymous_id',
      });
    }
    for (const appVersion of ['main', 'D6BD35A', 'd6bd35', 'a'.repeat(41), 'v2.0.0']) {
      const result = validateTelemetryBatch(batch(validEvents.slice(0, 1), { appVersion }));
      expect(result.ok ? [] : result.issues, appVersion).toContainEqual({
        path: 'appVersion',
        reason: 'invalid_app_version',
      });
    }
  });

  it('fits the largest possible batch inside the body limit', () => {
    const largest: TelemetryEvent = {
      event: 'chart_created',
      props: {
        source: 'sample',
        family: 'categorical',
        series: 4,
        rows: '101-200',
        first: false,
        elapsed: '60-120s',
      },
    };
    const longestCode = [...IMPORT_ERROR_CODES].sort((a, b) => b.length - a.length)[0];
    const longestImport: TelemetryEvent = {
      event: 'import_failed',
      props: { source: 'sample', code: longestCode ?? 'EMPTY_CELL' },
    };
    for (const event of [largest, longestImport]) {
      const body = serializeTelemetryBatch({
        anonymousId: ANON,
        appVersion: 'f'.repeat(40),
        events: Array.from({ length: MAX_EVENTS_PER_BATCH }, () => event),
      });
      expect(utf8ByteLength(body)).toBeLessThanOrEqual(MAX_BODY_BYTES);
    }
  });
});

describe('identifiers', () => {
  it('accepts lowercase v4 UUIDs from crypto.randomUUID', () => {
    expect(isAnonymousId(ANON)).toBe(true);
    expect(isAnonymousId(crypto.randomUUID())).toBe(true);
  });

  it('accepts lowercase hex commit hashes of 7 to 40 characters', () => {
    expect(isAppVersion('d6bd35a')).toBe(true);
    expect(isAppVersion('a'.repeat(40))).toBe(true);
    expect(isAppVersion('d6bd35')).toBe(false);
  });
});

describe('buckets', () => {
  it('buckets row counts and rejects counts outside 1..200', () => {
    expect(bucketRows(1)).toBe('1-10');
    expect(bucketRows(10)).toBe('1-10');
    expect(bucketRows(11)).toBe('11-30');
    expect(bucketRows(30)).toBe('11-30');
    expect(bucketRows(31)).toBe('31-100');
    expect(bucketRows(100)).toBe('31-100');
    expect(bucketRows(101)).toBe('101-200');
    expect(bucketRows(200)).toBe('101-200');
    for (const invalid of [0, 201, 1.5, Number.NaN, -1]) {
      expect(bucketRows(invalid)).toBeNull();
    }
  });

  it('buckets elapsed milliseconds with half-open intervals', () => {
    expect(bucketElapsed(null)).toBe('none');
    expect(bucketElapsed(0)).toBe('<30s');
    expect(bucketElapsed(29_999)).toBe('<30s');
    expect(bucketElapsed(30_000)).toBe('30-60s');
    expect(bucketElapsed(59_999)).toBe('30-60s');
    expect(bucketElapsed(60_000)).toBe('60-120s');
    expect(bucketElapsed(119_999)).toBe('60-120s');
    expect(bucketElapsed(120_000)).toBe('>120s');
    expect(bucketElapsed(-1)).toBe('none');
    expect(bucketElapsed(Number.POSITIVE_INFINITY)).toBe('none');
  });
});

describe('utf8ByteLength', () => {
  it('counts UTF-8 bytes', () => {
    expect(utf8ByteLength('abc')).toBe(3);
    expect(utf8ByteLength('万')).toBe(3);
    expect(utf8ByteLength('😀')).toBe(4);
    expect(utf8ByteLength('é')).toBe(2);
    expect(utf8ByteLength('万😀a')).toBe(new TextEncoder().encode('万😀a').length);
  });
});
