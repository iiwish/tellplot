/**
 * Anonymous usage telemetry client (spec R9, TDR-027-A/D).
 *
 * Everything browser-specific is injected through {@link TelemetryEnvironment}, so the sending rules
 * are plain functions that unit tests drive without a DOM. Rules:
 *
 * - Events are validated against the shared closed contract before they are queued; anything else is
 *   dropped. Only enum, boolean and bucket values ever leave the browser.
 * - Sending requires a valid collector origin and build version, the production page origin
 *   `https://tellplot.com`, working local storage, `crypto.randomUUID` and `navigator.sendBeacon`.
 *   Local, Preview and E2E pages therefore never reach the production collector.
 * - The user can turn statistics off (which also deletes the identifier) or reset the identifier.
 *   `navigator.globalPrivacyControl === true` turns statistics off by default; only an explicit
 *   choice on the privacy page turns them back on.
 * - Batches are sent with `sendBeacon` as `text/plain`; failures are not retried or queued.
 */
import {
  EVENTS_CONTENT_TYPE,
  EVENTS_ENDPOINT_PATH,
  MAX_BODY_BYTES,
  MAX_EVENTS_PER_BATCH,
  isAnonymousId,
  isAppVersion,
  serializeTelemetryBatch,
  utf8ByteLength,
  validateTelemetryBatch,
  validateTelemetryEvent,
  type TelemetryEvent,
  type TelemetryEventName,
} from '@tellplot/collector/contract';

import {
  chartCreatedProps,
  type ChartFamily,
  type ChartSource,
  type TelemetryTrackArgs,
} from './events';

/** The only page origin that may send events. */
export const PRODUCTION_ORIGIN = 'https://tellplot.com';

/** Queued events are sent this long after the first one, unless the page is hidden earlier. */
export const FLUSH_DELAY_MS = 5_000;

/** localStorage keys. Only small preferences live here; no chart content is ever stored by telemetry. */
export const TELEMETRY_STORAGE_KEYS = {
  anonymousId: 'tellplot.telemetry.anonymousId',
  preference: 'tellplot.telemetry.preference',
  noticeDismissed: 'tellplot.telemetry.noticeDismissed',
  firstChartRecorded: 'tellplot.telemetry.firstChartRecorded',
} as const;

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type TimerHandle = ReturnType<typeof setTimeout> | number;

export interface TelemetryEnvironment {
  /** Build-time `VITE_TELLPLOT_COLLECTOR_URL`: the collector origin, e.g. `https://api.tellplot.com`. */
  readonly collectorUrl: string | undefined;
  /** Build-time commit hash (lowercase hex, 7 to 40 characters). */
  readonly appVersion: string | undefined;
  /** `location.origin` of the current page. */
  readonly pageOrigin: string;
  readonly storage: KeyValueStorage | null;
  readonly globalPrivacyControl: boolean;
  readonly sendBeacon: ((url: string, body: Blob) => boolean) | null;
  readonly randomUUID: (() => string) | null;
  /** Monotonic milliseconds, used only to bucket the first chart creation time. */
  readonly now: () => number;
  readonly setTimer: (callback: () => void, delayMs: number) => TimerHandle;
  readonly clearTimer: (handle: TimerHandle) => void;
}

export type TelemetryPreference = 'enabled' | 'disabled' | 'default';

export interface TelemetryState {
  /** Whether usage statistics are on for this browser (user choice, else the GPC default). */
  readonly enabled: boolean;
  readonly preference: TelemetryPreference;
  readonly globalPrivacyControl: boolean;
  readonly noticeDismissed: boolean;
  /** Whether this page can send at all (production origin and complete build configuration). */
  readonly transportAvailable: boolean;
}

export interface ChartCreatedReport {
  readonly source: ChartSource;
  readonly family: ChartFamily;
  readonly seriesCount: number;
  readonly rowCount: number;
}

export interface TelemetryClient {
  /** Queues a whitelisted event. Returns `false` when it was dropped (off, invalid or no transport). */
  track<E extends TelemetryEventName>(event: E, ...args: TelemetryTrackArgs<E>): boolean;
  /** Like {@link track}, but at most once per `onceKey` in this page session (e.g. `view_edited`). */
  trackOnce<E extends TelemetryEventName>(
    event: E,
    onceKey: string,
    ...args: TelemetryTrackArgs<E>
  ): boolean;
  /**
   * Sends `chart_created`, deriving `first` and the elapsed bucket inside the client: `first` is the
   * first `paste`/`file` chart of this identifier, timed from this page's first `workbench_opened`.
   */
  trackChartCreated(report: ChartCreatedReport): boolean;
  /** Sends everything queued now. */
  flush(): void;
  getState(): TelemetryState;
  subscribe(listener: () => void): () => void;
  /** Turns statistics on or off. Turning off drops the queue and deletes the identifier. */
  setEnabled(enabled: boolean): void;
  /** Deletes the identifier; the next send generates a new one. Queued events are dropped. */
  resetAnonymousId(): void;
  dismissNotice(): void;
  /** Re-reads stored preferences (for example after another tab changed them). */
  refresh(): void;
}

/** Accepts only a bare `https:` origin (an optional trailing slash is tolerated). */
export function parseCollectorOrigin(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  if (trimmed === '') {
    return null;
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') {
    return null;
  }
  if (trimmed !== url.origin && trimmed !== `${url.origin}/`) {
    return null;
  }
  return url.origin;
}

function safeGet(storage: KeyValueStorage | null, key: string): string | null {
  if (storage === null) {
    return null;
  }
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(storage: KeyValueStorage | null, key: string, value: string): boolean {
  if (storage === null) {
    return false;
  }
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function safeRemove(storage: KeyValueStorage | null, key: string): void {
  if (storage === null) {
    return;
  }
  try {
    storage.removeItem(key);
  } catch {
    // Storage that cannot be written holds nothing of ours either.
  }
}

function storageWorks(storage: KeyValueStorage | null): boolean {
  const probeKey = 'tellplot.telemetry.probe';
  if (!safeSet(storage, probeKey, '1')) {
    return false;
  }
  const readable = safeGet(storage, probeKey) === '1';
  safeRemove(storage, probeKey);
  return readable;
}

function readPreference(storage: KeyValueStorage | null): TelemetryPreference {
  const stored = safeGet(storage, TELEMETRY_STORAGE_KEYS.preference);
  return stored === 'enabled' || stored === 'disabled' ? stored : 'default';
}

export function createTelemetryClient(env: TelemetryEnvironment): TelemetryClient {
  const collectorOrigin = parseCollectorOrigin(env.collectorUrl);
  const endpoint = collectorOrigin === null ? null : `${collectorOrigin}${EVENTS_ENDPOINT_PATH}`;
  const appVersion = isAppVersion(env.appVersion) ? env.appVersion : null;
  const transportAvailable =
    endpoint !== null &&
    appVersion !== null &&
    env.pageOrigin === PRODUCTION_ORIGIN &&
    env.sendBeacon !== null &&
    env.randomUUID !== null &&
    storageWorks(env.storage);

  const listeners = new Set<() => void>();
  const onceKeys = new Set<string>();
  let queue: TelemetryEvent[] = [];
  let timer: TimerHandle | null = null;
  let workbenchOpenedAt: number | null = null;
  let state = computeState();

  function computeState(): TelemetryState {
    const preference = readPreference(env.storage);
    return {
      enabled: preference === 'default' ? !env.globalPrivacyControl : preference === 'enabled',
      preference,
      globalPrivacyControl: env.globalPrivacyControl,
      noticeDismissed: safeGet(env.storage, TELEMETRY_STORAGE_KEYS.noticeDismissed) === '1',
      transportAvailable,
    };
  }

  function updateState(): void {
    const next = computeState();
    if (
      next.enabled === state.enabled &&
      next.preference === state.preference &&
      next.noticeDismissed === state.noticeDismissed
    ) {
      return;
    }
    state = next;
    if (!state.enabled) {
      discardQueue();
    }
    for (const listener of [...listeners]) {
      listener();
    }
  }

  function canSend(): boolean {
    return state.enabled && state.transportAvailable;
  }

  function cancelTimer(): void {
    if (timer !== null) {
      env.clearTimer(timer);
      timer = null;
    }
  }

  function discardQueue(): void {
    cancelTimer();
    queue = [];
  }

  function ensureAnonymousId(): string | null {
    const stored = safeGet(env.storage, TELEMETRY_STORAGE_KEYS.anonymousId);
    if (isAnonymousId(stored)) {
      return stored;
    }
    let generated: string;
    try {
      generated = env.randomUUID?.() ?? '';
    } catch {
      return null;
    }
    if (!isAnonymousId(generated)) {
      return null;
    }
    // Without a persisted identifier every page load would look like a new visitor; do not send.
    if (!safeSet(env.storage, TELEMETRY_STORAGE_KEYS.anonymousId, generated)) {
      return null;
    }
    return generated;
  }

  function send(anonymousId: string, version: string, events: readonly TelemetryEvent[]): void {
    if (endpoint === null || env.sendBeacon === null) {
      return;
    }
    const checked = validateTelemetryBatch({ anonymousId, appVersion: version, events });
    if (!checked.ok) {
      return;
    }
    const body = serializeTelemetryBatch(checked.value);
    if (utf8ByteLength(body) > MAX_BODY_BYTES) {
      return;
    }
    try {
      env.sendBeacon(endpoint, new Blob([body], { type: EVENTS_CONTENT_TYPE }));
    } catch {
      // Blocked or unsupported: telemetry never retries and never affects the page.
    }
  }

  function fitsOneBatch(anonymousId: string, version: string, events: readonly TelemetryEvent[]) {
    return (
      events.length <= MAX_EVENTS_PER_BATCH &&
      utf8ByteLength(serializeTelemetryBatch({ anonymousId, appVersion: version, events })) <=
        MAX_BODY_BYTES
    );
  }

  function flush(): void {
    cancelTimer();
    if (queue.length === 0) {
      return;
    }
    const pending = queue;
    queue = [];
    if (!canSend() || appVersion === null) {
      return;
    }
    const anonymousId = ensureAnonymousId();
    if (anonymousId === null) {
      return;
    }
    let batch: TelemetryEvent[] = [];
    for (const event of pending) {
      const candidate = [...batch, event];
      if (fitsOneBatch(anonymousId, appVersion, candidate)) {
        batch = candidate;
        continue;
      }
      if (batch.length > 0) {
        send(anonymousId, appVersion, batch);
      }
      batch = fitsOneBatch(anonymousId, appVersion, [event]) ? [event] : [];
    }
    if (batch.length > 0) {
      send(anonymousId, appVersion, batch);
    }
  }

  function enqueue(input: unknown): boolean {
    if (!canSend()) {
      return false;
    }
    const checked = validateTelemetryEvent(input);
    if (!checked.ok) {
      return false;
    }
    if (checked.value.event === 'workbench_opened' && workbenchOpenedAt === null) {
      workbenchOpenedAt = env.now();
    }
    queue.push(checked.value);
    if (queue.length >= MAX_EVENTS_PER_BATCH) {
      flush();
    } else if (timer === null) {
      timer = env.setTimer(flush, FLUSH_DELAY_MS);
    }
    return true;
  }

  function track<E extends TelemetryEventName>(event: E, ...args: TelemetryTrackArgs<E>): boolean {
    const props: unknown = args.length === 0 ? {} : args[0];
    return enqueue({ event, props });
  }

  return {
    track,
    trackOnce(event, onceKey, ...args) {
      const key = `${event}\u0000${onceKey}`;
      if (onceKeys.has(key) || !canSend()) {
        return false;
      }
      const accepted = track(event, ...args);
      if (accepted) {
        onceKeys.add(key);
      }
      return accepted;
    },
    trackChartCreated(report) {
      if (!canSend()) {
        return false;
      }
      // `first` counts only charts built from the user's own data; samples never take it (SC-012).
      const ownData = report.source !== 'sample';
      const first =
        ownData && safeGet(env.storage, TELEMETRY_STORAGE_KEYS.firstChartRecorded) !== '1';
      const props = chartCreatedProps({
        ...report,
        first,
        elapsedMs: first && workbenchOpenedAt !== null ? env.now() - workbenchOpenedAt : null,
      });
      if (props === null) {
        return false;
      }
      const accepted = enqueue({ event: 'chart_created', props });
      if (accepted && first) {
        safeSet(env.storage, TELEMETRY_STORAGE_KEYS.firstChartRecorded, '1');
      }
      return accepted;
    },
    flush,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setEnabled(enabled) {
      if (!enabled) {
        discardQueue();
        safeRemove(env.storage, TELEMETRY_STORAGE_KEYS.anonymousId);
        safeRemove(env.storage, TELEMETRY_STORAGE_KEYS.firstChartRecorded);
      }
      safeSet(env.storage, TELEMETRY_STORAGE_KEYS.preference, enabled ? 'enabled' : 'disabled');
      updateState();
    },
    resetAnonymousId() {
      discardQueue();
      onceKeys.clear();
      safeRemove(env.storage, TELEMETRY_STORAGE_KEYS.anonymousId);
      safeRemove(env.storage, TELEMETRY_STORAGE_KEYS.firstChartRecorded);
    },
    dismissNotice() {
      safeSet(env.storage, TELEMETRY_STORAGE_KEYS.noticeDismissed, '1');
      updateState();
    },
    refresh: updateState,
  };
}
