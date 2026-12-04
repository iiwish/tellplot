/**
 * Public telemetry entry for the online tool. Call sites only use {@link track} (plus the two
 * helpers that need client state) with properties built by the pure helpers re-exported below.
 */
import { useSyncExternalStore } from 'react';

import {
  createTelemetryClient,
  type ChartCreatedReport,
  type KeyValueStorage,
  type TelemetryClient,
  type TelemetryEnvironment,
  type TelemetryState,
} from './client';
import { type TelemetryEventName, type TelemetryTrackArgs } from './events';
import { createWorkbenchTelemetry } from './workbenchTelemetry';
import type { WorkbenchEvents } from '../workbench/workbenchEvents';

export {
  chartCreatedProps,
  chartFamilyOf,
  dataUpdatedProps,
  exportFailedProps,
  exportedProps,
  importFailedProps,
  proOpenedProps,
  type ChartSource,
  type DataUpdateMode,
  type ExportFormat,
  type ExportedInput,
  type PlaygroundChartType,
  type ProPlacement,
  type TelemetryEventName,
  type TelemetryEventProps,
} from './events';
export { type ChartCreatedReport, type TelemetryState } from './client';

const TELEMETRY_KEY_PREFIX = 'tellplot.telemetry.';

function browserStorage(): KeyValueStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function browserEnvironment(): TelemetryEnvironment {
  const uuid = globalThis.crypto;
  return {
    collectorUrl: import.meta.env.VITE_TELLPLOT_COLLECTOR_URL,
    appVersion: import.meta.env.VITE_TELLPLOT_APP_VERSION,
    pageOrigin: window.location.origin,
    storage: browserStorage(),
    globalPrivacyControl: window.navigator.globalPrivacyControl === true,
    sendBeacon:
      typeof window.navigator.sendBeacon === 'function'
        ? (url, body) => window.navigator.sendBeacon(url, body)
        : null,
    randomUUID:
      window.isSecureContext && typeof uuid?.randomUUID === 'function'
        ? () => uuid.randomUUID()
        : null,
    now: () => window.performance.now(),
    setTimer: (callback, delayMs) => setTimeout(callback, delayMs),
    clearTimer: handle => clearTimeout(handle),
  };
}

/** Rendering without a browser (static markup tests): nothing can be sent or stored. */
const SERVER_ENVIRONMENT: TelemetryEnvironment = {
  collectorUrl: undefined,
  appVersion: undefined,
  pageOrigin: '',
  storage: null,
  globalPrivacyControl: false,
  sendBeacon: null,
  randomUUID: null,
  now: () => 0,
  setTimer: (callback, delayMs) => setTimeout(callback, delayMs),
  clearTimer: handle => clearTimeout(handle),
};

let serverClient: TelemetryClient | null = null;
let browserClient: TelemetryClient | null = null;

function serverTelemetryClient(): TelemetryClient {
  serverClient ??= createTelemetryClient(SERVER_ENVIRONMENT);
  return serverClient;
}

/** Lazily creates the page-wide client and wires page lifecycle flushing. */
export function getTelemetryClient(): TelemetryClient {
  if (typeof window === 'undefined') {
    return serverTelemetryClient();
  }
  if (browserClient !== null) {
    return browserClient;
  }
  const client = createTelemetryClient(browserEnvironment());
  browserClient = client;
  window.addEventListener('pagehide', () => client.flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      client.flush();
    }
  });
  window.addEventListener('storage', event => {
    if (event.key === null || event.key.startsWith(TELEMETRY_KEY_PREFIX)) {
      client.refresh();
    }
  });
  return client;
}

/** Records a whitelisted event. Returns `false` when it was not queued (off, invalid, not production). */
export function track<E extends TelemetryEventName>(
  event: E,
  ...args: TelemetryTrackArgs<E>
): boolean {
  return getTelemetryClient().track(event, ...args);
}

/** Records an event at most once per key in this page session (`view_edited` per chart). */
export function trackOnce<E extends TelemetryEventName>(
  event: E,
  onceKey: string,
  ...args: TelemetryTrackArgs<E>
): boolean {
  return getTelemetryClient().trackOnce(event, onceKey, ...args);
}

/** Records `chart_created`; `first` and the elapsed bucket are derived by the client. */
export function trackChartCreated(report: ChartCreatedReport): boolean {
  return getTelemetryClient().trackChartCreated(report);
}

export function setTelemetryEnabled(enabled: boolean): void {
  getTelemetryClient().setEnabled(enabled);
}

export function resetTelemetryAnonymousId(): void {
  getTelemetryClient().resetAnonymousId();
}

export function dismissTelemetryNotice(): void {
  getTelemetryClient().dismissNotice();
}

function subscribe(listener: () => void): () => void {
  return getTelemetryClient().subscribe(listener);
}

function snapshot(): TelemetryState {
  return getTelemetryClient().getState();
}

function serverSnapshot(): TelemetryState {
  return serverTelemetryClient().getState();
}

export function useTelemetryState(): TelemetryState {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}

/**
 * Measurement exits for one mounted workbench, mapped onto the telemetry contract. Create a new set
 * for every workbench mount (`workbenchKey` changes) so `view_edited` stays once per chart.
 */
export function createWorkbenchTelemetryEvents(workbenchKey: string): WorkbenchEvents {
  return createWorkbenchTelemetry(getTelemetryClient(), workbenchKey);
}
