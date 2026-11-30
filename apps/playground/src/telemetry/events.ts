/**
 * Browser-side wrappers around the shared telemetry contract (`apps/collector/src/contract.ts`, TDR-027-A).
 *
 * The contract is the single source of truth for event names, property enums and buckets. This file
 * only re-exports what the playground needs and adds pure property builders, so call sites never
 * assemble a property object by hand and never see raw counts, labels, amounts or other content.
 */
import {
  SERIES_COUNTS,
  bucketElapsed,
  bucketRows,
  type CHART_FAMILIES,
  type CHART_SOURCES,
  type DATA_UPDATE_MODES,
  type EXPORT_FORMATS,
  type ExportFailureCode,
  type ImportErrorCode,
  type PRO_PLACEMENTS,
  type TelemetryEventName,
  type TelemetryEventProps,
} from '@tellplot/collector/contract';

export {
  IMPORT_ERROR_CODES,
  EXPORT_FAILURE_CODES,
  TELEMETRY_EVENT_NAMES,
  type ExportFailureCode,
  type ImportErrorCode,
  type TelemetryEvent,
  type TelemetryEventName,
  type TelemetryEventProps,
} from '@tellplot/collector/contract';

export type ChartSource = (typeof CHART_SOURCES)[number];
export type ChartFamily = (typeof CHART_FAMILIES)[number];
export type DataUpdateMode = (typeof DATA_UPDATE_MODES)[number];
export type ExportFormat = (typeof EXPORT_FORMATS)[number];
export type ProPlacement = (typeof PRO_PLACEMENTS)[number];
export type SeriesCount = (typeof SERIES_COUNTS)[number];

/** Chart types the online tool can build. */
export type PlaygroundChartType = 'waterfall' | 'bar' | 'column';

/** Events whose contract defines no properties. */
export type PropertylessTelemetryEvent = {
  [E in TelemetryEventName]: keyof TelemetryEventProps<E> extends never ? E : never;
}[TelemetryEventName];

/** Arguments after the event name: nothing for propertyless events, otherwise the closed props. */
export type TelemetryTrackArgs<E extends TelemetryEventName> = E extends PropertylessTelemetryEvent
  ? readonly []
  : readonly [props: TelemetryEventProps<E>];

export function chartFamilyOf(chartType: PlaygroundChartType): ChartFamily {
  return chartType === 'waterfall' ? 'waterfall' : 'categorical';
}

function seriesCountOf(count: number): SeriesCount | null {
  return SERIES_COUNTS.find(candidate => candidate === count) ?? null;
}

export interface ChartCreatedInput {
  readonly source: ChartSource;
  readonly family: ChartFamily;
  /** Number of value series (1 for waterfall and scalar charts). */
  readonly seriesCount: number;
  /** Number of data rows (items) in the chart. */
  readonly rowCount: number;
  /**
   * Whether this is the first chart built from the user's own data (`paste` or `file`) for the
   * current anonymous identifier. Sample charts are never `first`.
   */
  readonly first: boolean;
  /** Milliseconds from opening the workbench to this chart, or `null` when unknown. */
  readonly elapsedMs: number | null;
}

/**
 * `chart_created` properties. Returns `null` when the counts fall outside the contract (for example
 * more than 200 rows); callers must then skip the event instead of sending something approximate.
 */
export function chartCreatedProps(
  input: ChartCreatedInput,
): TelemetryEventProps<'chart_created'> | null {
  const rows = bucketRows(input.rowCount);
  const series = seriesCountOf(input.seriesCount);
  if (rows === null || series === null) {
    return null;
  }
  return {
    source: input.source,
    family: input.family,
    series,
    rows,
    first: input.first,
    elapsed: bucketElapsed(input.elapsedMs),
  };
}

export function importFailedProps(
  source: ChartSource,
  code: ImportErrorCode,
): TelemetryEventProps<'import_failed'> {
  return { source, code };
}

export function dataUpdatedProps(
  mode: DataUpdateMode,
  reset: boolean,
): TelemetryEventProps<'data_updated'> {
  return { mode, reset };
}

export type ExportedInput =
  | { readonly format: 'png' | 'copy'; readonly scale: 1 | 2 | 3; readonly transparent: boolean }
  | { readonly format: 'svg' | 'file' };

/** `exported` properties; scale and transparency exist only for raster output. */
export function exportedProps(input: ExportedInput): TelemetryEventProps<'exported'> {
  if (input.format === 'png' || input.format === 'copy') {
    return { format: input.format, scale: input.scale, transparent: input.transparent };
  }
  return { format: input.format, scale: 'none', transparent: 'none' };
}

export function exportFailedProps(
  format: ExportFormat,
  code: ExportFailureCode,
): TelemetryEventProps<'export_failed'> {
  return { format, code };
}

export function proOpenedProps(placement: ProPlacement): TelemetryEventProps<'pro_opened'> {
  return { placement };
}
