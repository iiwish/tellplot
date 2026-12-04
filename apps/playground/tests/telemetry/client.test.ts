import { describe, expect, it } from 'vitest';

import {
  EVENTS_CONTENT_TYPE,
  MAX_BODY_BYTES,
  MAX_EVENTS_PER_BATCH,
  validateTelemetryBatch,
  type TelemetryBatch,
} from '@tellplot/collector/contract';

import {
  FLUSH_DELAY_MS,
  PRODUCTION_ORIGIN,
  TELEMETRY_STORAGE_KEYS,
  createTelemetryClient,
  parseCollectorOrigin,
  type KeyValueStorage,
  type TelemetryEnvironment,
} from '../../src/telemetry/client';

const COLLECTOR = 'https://api.tellplot.com';
const APP_VERSION = 'd6bd35a';

class MemoryStorage implements KeyValueStorage {
  readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

interface Beacon {
  readonly url: string;
  readonly body: Blob;
}

interface Harness {
  readonly env: TelemetryEnvironment;
  readonly storage: MemoryStorage;
  readonly beacons: Beacon[];
  readonly timers: Map<number, () => void>;
  runTimers(): void;
  advance(ms: number): void;
}

function harness(overrides: Partial<TelemetryEnvironment> = {}): Harness {
  const storage = new MemoryStorage();
  const beacons: Beacon[] = [];
  const timers = new Map<number, () => void>();
  let nextTimer = 1;
  let uuidCounter = 0;
  let clock = 1_000;
  const env: TelemetryEnvironment = {
    collectorUrl: COLLECTOR,
    appVersion: APP_VERSION,
    pageOrigin: PRODUCTION_ORIGIN,
    storage,
    globalPrivacyControl: false,
    sendBeacon: (url, body) => {
      beacons.push({ url, body });
      return true;
    },
    randomUUID: () => {
      uuidCounter += 1;
      return `3b241101-e2bb-4255-8caf-${uuidCounter.toString(16).padStart(12, '0')}`;
    },
    now: () => clock,
    setTimer: (callback, delay) => {
      expect(delay).toBe(FLUSH_DELAY_MS);
      const id = nextTimer;
      nextTimer += 1;
      timers.set(id, callback);
      return id;
    },
    clearTimer: handle => {
      if (typeof handle === 'number') {
        timers.delete(handle);
      }
    },
    ...overrides,
  };
  return {
    env,
    storage,
    beacons,
    timers,
    runTimers() {
      const callbacks = [...timers.values()];
      timers.clear();
      for (const callback of callbacks) {
        callback();
      }
    },
    advance(ms: number) {
      clock += ms;
    },
  };
}

async function batchOf(beacon: Beacon | undefined): Promise<TelemetryBatch> {
  if (beacon === undefined) {
    throw new Error('Expected a beacon');
  }
  expect(beacon.url).toBe(`${COLLECTOR}/v1/events`);
  expect(beacon.body.type).toBe(EVENTS_CONTENT_TYPE);
  const text = await beacon.body.text();
  expect(new TextEncoder().encode(text).byteLength).toBeLessThanOrEqual(MAX_BODY_BYTES);
  const result = validateTelemetryBatch(JSON.parse(text));
  if (!result.ok) {
    throw new Error(`Invalid batch: ${JSON.stringify(result.issues)}`);
  }
  return result.value;
}

describe('collector origin parsing', () => {
  it.each([
    ['https://api.tellplot.com', 'https://api.tellplot.com'],
    ['https://api.tellplot.com/', 'https://api.tellplot.com'],
    ['https://collector.tellplot.test', 'https://collector.tellplot.test'],
  ])('accepts the bare https origin %s', (input, expected) => {
    expect(parseCollectorOrigin(input)).toBe(expected);
  });

  it.each([
    undefined,
    '',
    '   ',
    'http://api.tellplot.com',
    'https://api.tellplot.com/v1/events',
    'https://api.tellplot.com?x=1',
    'https://user:secret@api.tellplot.com',
    'api.tellplot.com',
  ])('rejects %s', input => {
    expect(parseCollectorOrigin(input)).toBeNull();
  });
});

describe('telemetry client whitelist', () => {
  it('sends whitelisted events in one batch after the flush delay', async () => {
    const h = harness();
    const client = createTelemetryClient(h.env);

    expect(client.track('workbench_opened')).toBe(true);
    expect(client.track('data_updated', { mode: 'panel', reset: false })).toBe(true);
    expect(h.beacons).toHaveLength(0);
    expect(h.timers.size).toBe(1);

    h.runTimers();

    expect(h.beacons).toHaveLength(1);
    const batch = await batchOf(h.beacons[0]);
    expect(batch.appVersion).toBe(APP_VERSION);
    expect(batch.anonymousId).toBe(h.storage.getItem(TELEMETRY_STORAGE_KEYS.anonymousId));
    expect(batch.events).toEqual([
      { event: 'workbench_opened', props: {} },
      { event: 'data_updated', props: { mode: 'panel', reset: false } },
    ]);
  });

  it('rejects unknown events, unknown properties and free-text values at runtime', () => {
    const h = harness();
    const client = createTelemetryClient(h.env);
    const untypedTrack = client.track as (event: string, props?: unknown) => boolean;

    expect(untypedTrack('page_viewed', {})).toBe(false);
    expect(untypedTrack('workbench_opened', { title: '利润桥' })).toBe(false);
    expect(untypedTrack('data_updated', { mode: 'panel', reset: false, label: '营业收入' })).toBe(
      false,
    );
    expect(untypedTrack('data_updated', { mode: '营业收入', reset: false })).toBe(false);
    expect(untypedTrack('exported', { format: 'png', scale: '2', transparent: false })).toBe(false);
    expect(untypedTrack('import_failed', { source: 'paste' })).toBe(false);
    expect(untypedTrack('chart_created', null)).toBe(false);

    client.flush();
    expect(h.beacons).toHaveLength(0);
    expect(h.timers.size).toBe(0);
  });

  it('strips nothing silently: accepted events are sent exactly as validated', async () => {
    const h = harness();
    const client = createTelemetryClient(h.env);
    client.track('exported', { format: 'png', scale: 3, transparent: true });
    client.flush();

    const batch = await batchOf(h.beacons[0]);
    expect(batch.events).toEqual([
      { event: 'exported', props: { format: 'png', scale: 3, transparent: true } },
    ]);
  });

  it('flushes immediately when a batch is full and never exceeds the contract limits', async () => {
    const h = harness();
    const client = createTelemetryClient(h.env);

    for (let index = 0; index < MAX_EVENTS_PER_BATCH + 3; index += 1) {
      client.track('chart_created', {
        source: 'sample',
        family: 'categorical',
        series: 4,
        rows: '101-200',
        first: false,
        elapsed: '60-120s',
      });
    }
    expect(h.beacons).toHaveLength(1);
    client.flush();
    expect(h.beacons).toHaveLength(2);

    const [first, second] = await Promise.all(h.beacons.map(beacon => batchOf(beacon)));
    expect(first?.events).toHaveLength(MAX_EVENTS_PER_BATCH);
    expect(second?.events).toHaveLength(3);
  });

  it('drops a batch the browser refuses without retrying or throwing', () => {
    const h = harness({
      sendBeacon: () => {
        throw new TypeError('blocked');
      },
    });
    const client = createTelemetryClient(h.env);
    client.track('workbench_opened');

    expect(() => client.flush()).not.toThrow();
    client.flush();
    expect(h.timers.size).toBe(0);
  });
});

describe('telemetry client environment gate', () => {
  it.each([
    ['no collector address', { collectorUrl: undefined }],
    ['an invalid collector address', { collectorUrl: 'http://api.tellplot.com' }],
    ['a local page', { pageOrigin: 'http://127.0.0.1:4174' }],
    ['a preview deployment', { pageOrigin: 'https://tellplot-git-feat.vercel.app' }],
    ['the www host', { pageOrigin: 'https://www.tellplot.com' }],
    ['no build version', { appVersion: undefined }],
    ['an invalid build version', { appVersion: 'v2.0.0' }],
    ['no local storage', { storage: null }],
    ['no beacon support', { sendBeacon: null }],
    ['no random UUID support', { randomUUID: null }],
  ] as const)('does not send with %s', (_name, override) => {
    const h = harness(override);
    const client = createTelemetryClient(h.env);

    client.track('workbench_opened');
    client.flush();

    expect(h.beacons).toHaveLength(0);
    expect(h.storage.getItem(TELEMETRY_STORAGE_KEYS.anonymousId)).toBeNull();
    expect(client.getState().transportAvailable).toBe(false);
  });

  it('treats storage that throws as unavailable', () => {
    const throwing: KeyValueStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    const h = harness({ storage: throwing });
    const client = createTelemetryClient(h.env);

    client.track('workbench_opened');
    client.flush();

    expect(h.beacons).toHaveLength(0);
  });
});

describe('telemetry client user controls', () => {
  it('stops sending and forgets the identifier after statistics are turned off', () => {
    const h = harness();
    const client = createTelemetryClient(h.env);
    client.track('workbench_opened');
    client.flush();
    expect(h.beacons).toHaveLength(1);

    client.track('view_edited');
    client.setEnabled(false);
    client.flush();
    expect(client.track('workbench_opened')).toBe(false);
    client.flush();

    expect(h.beacons).toHaveLength(1);
    expect(h.timers.size).toBe(0);
    expect(h.storage.getItem(TELEMETRY_STORAGE_KEYS.preference)).toBe('disabled');
    expect(h.storage.getItem(TELEMETRY_STORAGE_KEYS.anonymousId)).toBeNull();
    expect(client.getState()).toMatchObject({ enabled: false, preference: 'disabled' });
  });

  it('keeps statistics off across page loads', () => {
    const h = harness();
    createTelemetryClient(h.env).setEnabled(false);
    const reloaded = createTelemetryClient(h.env);

    reloaded.track('workbench_opened');
    reloaded.flush();

    expect(h.beacons).toHaveLength(0);
    expect(reloaded.getState().enabled).toBe(false);
  });

  it('generates a new identifier after a reset and drops events queued for the old one', async () => {
    const h = harness();
    const client = createTelemetryClient(h.env);
    client.track('workbench_opened');
    client.flush();
    const before = await batchOf(h.beacons[0]);

    client.track('view_edited');
    client.resetAnonymousId();
    client.flush();
    expect(h.beacons).toHaveLength(1);

    client.track('chart_reopened');
    client.flush();
    const after = await batchOf(h.beacons[1]);

    expect(after.anonymousId).not.toBe(before.anonymousId);
    expect(after.events).toEqual([{ event: 'chart_reopened', props: {} }]);
    expect(h.storage.getItem(TELEMETRY_STORAGE_KEYS.anonymousId)).toBe(after.anonymousId);
  });

  it('reuses a stored identifier and replaces a corrupted one', async () => {
    const h = harness();
    h.storage.setItem(TELEMETRY_STORAGE_KEYS.anonymousId, '3b241101-e2bb-4255-8caf-4136c566a962');
    const client = createTelemetryClient(h.env);
    client.track('workbench_opened');
    client.flush();
    expect((await batchOf(h.beacons[0])).anonymousId).toBe('3b241101-e2bb-4255-8caf-4136c566a962');

    h.storage.setItem(TELEMETRY_STORAGE_KEYS.anonymousId, 'not-a-uuid');
    const reloaded = createTelemetryClient(h.env);
    reloaded.track('workbench_opened');
    reloaded.flush();
    expect((await batchOf(h.beacons[1])).anonymousId).not.toBe('not-a-uuid');
  });

  it('does not send by default when Global Privacy Control is on', () => {
    const h = harness({ globalPrivacyControl: true });
    const client = createTelemetryClient(h.env);

    expect(client.getState()).toMatchObject({
      enabled: false,
      preference: 'default',
      globalPrivacyControl: true,
    });
    expect(client.track('workbench_opened')).toBe(false);
    client.flush();
    expect(h.beacons).toHaveLength(0);
    expect(h.storage.getItem(TELEMETRY_STORAGE_KEYS.anonymousId)).toBeNull();
  });

  it('sends under Global Privacy Control only after the user explicitly turns statistics on', () => {
    const h = harness({ globalPrivacyControl: true });
    const client = createTelemetryClient(h.env);
    client.setEnabled(true);

    client.track('workbench_opened');
    client.flush();

    expect(h.beacons).toHaveLength(1);
    expect(client.getState()).toMatchObject({ enabled: true, preference: 'enabled' });
  });

  it('remembers that the notice was dismissed and notifies subscribers', () => {
    const h = harness();
    const client = createTelemetryClient(h.env);
    const snapshots: boolean[] = [];
    const unsubscribe = client.subscribe(() => snapshots.push(client.getState().noticeDismissed));

    expect(client.getState().noticeDismissed).toBe(false);
    client.dismissNotice();
    unsubscribe();
    client.setEnabled(false);

    expect(snapshots).toEqual([true]);
    expect(createTelemetryClient(h.env).getState().noticeDismissed).toBe(true);
  });

  it('keeps the state snapshot stable until something changes', () => {
    const client = createTelemetryClient(harness().env);
    const first = client.getState();

    expect(client.getState()).toBe(first);
    client.setEnabled(false);
    expect(client.getState()).not.toBe(first);
  });
});

describe('telemetry client session helpers', () => {
  it('sends a once-per-key event only once per page session', async () => {
    const h = harness();
    const client = createTelemetryClient(h.env);

    expect(client.trackOnce('view_edited', 'chart-a')).toBe(true);
    expect(client.trackOnce('view_edited', 'chart-a')).toBe(false);
    expect(client.trackOnce('view_edited', 'chart-b')).toBe(true);
    client.flush();

    expect((await batchOf(h.beacons[0])).events).toHaveLength(2);
  });

  it('marks only the first chart of an identifier and times it from the workbench opening', async () => {
    const h = harness();
    const client = createTelemetryClient(h.env);
    client.track('workbench_opened');
    h.advance(42_000);

    client.trackChartCreated({
      source: 'paste',
      family: 'waterfall',
      seriesCount: 1,
      rowCount: 8,
    });
    client.trackChartCreated({
      source: 'paste',
      family: 'categorical',
      seriesCount: 3,
      rowCount: 12,
    });
    client.flush();

    const batch = await batchOf(h.beacons[0]);
    expect(batch.events.slice(1)).toEqual([
      {
        event: 'chart_created',
        props: {
          source: 'paste',
          family: 'waterfall',
          series: 1,
          rows: '1-10',
          first: true,
          elapsed: '30-60s',
        },
      },
      {
        event: 'chart_created',
        props: {
          source: 'paste',
          family: 'categorical',
          series: 3,
          rows: '11-30',
          first: false,
          elapsed: 'none',
        },
      },
    ]);

    const reloaded = createTelemetryClient(h.env);
    reloaded.trackChartCreated({
      source: 'sample',
      family: 'categorical',
      seriesCount: 2,
      rowCount: 5,
    });
    reloaded.flush();
    expect((await batchOf(h.beacons[1])).events[0]).toMatchObject({ props: { first: false } });
  });

  it('never marks a sample chart as first and keeps first for the first own-data chart', async () => {
    const h = harness();
    const client = createTelemetryClient(h.env);
    client.track('workbench_opened');
    h.advance(12_000);

    client.trackChartCreated({
      source: 'sample',
      family: 'waterfall',
      seriesCount: 1,
      rowCount: 8,
    });
    h.advance(10_000);
    client.trackChartCreated({ source: 'file', family: 'waterfall', seriesCount: 1, rowCount: 8 });
    client.flush();

    const events = (await batchOf(h.beacons[0])).events.slice(1);
    expect(events.map(event => event.props)).toEqual([
      expect.objectContaining({ source: 'sample', first: false, elapsed: 'none' }),
      expect.objectContaining({ source: 'file', first: true, elapsed: '<30s' }),
    ]);
  });

  it('does not send a chart_created whose counts fall outside the contract', () => {
    const h = harness();
    const client = createTelemetryClient(h.env);

    expect(
      client.trackChartCreated({
        source: 'paste',
        family: 'categorical',
        seriesCount: 5,
        rowCount: 8,
      }),
    ).toBe(false);
    client.flush();
    expect(h.beacons).toHaveLength(0);
  });
});
