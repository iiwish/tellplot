/**
 * Maps the workbench's measurement exits (`workbench/workbenchEvents.ts`) onto the closed telemetry
 * contract. Exits that the contract has no event or value for are dropped on purpose:
 *
 * - `onDataUpdated` with `mode: 'chartType'` (switching bar/column) changes how the chart is shown,
 *   not its data, so it counts as the chart's `view_edited` (once per chart).
 * - `onDataUpdateUndone` has no contract event and is dropped.
 * - `onImportFailed` from the data panel (`source: 'panel'`) is the user's own data and is reported as
 *   `source: 'paste'`, the only own-data entry the online tool has in batch A.
 * - `onExported` with `format: 'viewspec'` is a developer file, not a chart file (`file` is reserved
 *   for `.tellplot` in batch B and is excluded from SC-009), so it is dropped.
 * - Export failure codes outside the contract enum are reported as `EXPORT_FAILED`.
 */
import { EXPORT_FAILURE_CODES, type ExportFailureCode } from '@tellplot/collector/contract';

import type { WorkbenchEvents } from '../workbench/workbenchEvents';
import type { TelemetryClient } from './client';
import { dataUpdatedProps, exportFailedProps, exportedProps, importFailedProps } from './events';

export type WorkbenchTelemetrySink = Pick<
  TelemetryClient,
  'track' | 'trackOnce' | 'trackChartCreated'
>;

function exportFailureCode(code: string): ExportFailureCode {
  return EXPORT_FAILURE_CODES.find(candidate => candidate === code) ?? 'EXPORT_FAILED';
}

let workbenchInstances = 0;

/**
 * Creates the event handlers for one mounted workbench. `view_edited` is sent at most once per
 * chart: a chart is the initial one of this workbench instance or each one created from pasted data.
 */
export function createWorkbenchTelemetry(
  sink: WorkbenchTelemetrySink,
  workbenchKey = '',
): WorkbenchEvents {
  workbenchInstances += 1;
  const instance = `${workbenchInstances}:${workbenchKey}`;
  let chartSequence = 0;
  const chartKey = (): string => `workbench-${instance}-chart-${chartSequence}`;

  return {
    onChartCreated(event) {
      chartSequence += 1;
      sink.trackChartCreated({
        source: event.source,
        family: event.family,
        seriesCount: event.seriesCount,
        rowCount: event.rowCount,
      });
    },
    onImportFailed(event) {
      sink.track(
        'import_failed',
        importFailedProps(event.source === 'panel' ? 'paste' : event.source, event.code),
      );
    },
    onDataUpdated(event) {
      if (event.mode === 'chartType') {
        sink.trackOnce('view_edited', chartKey());
        return;
      }
      sink.track('data_updated', dataUpdatedProps(event.mode, event.reset));
    },
    onViewEdited() {
      sink.trackOnce('view_edited', chartKey());
    },
    onExported(event) {
      if (event.format === 'viewspec') {
        return;
      }
      if (event.format === 'svg') {
        sink.track('exported', exportedProps({ format: 'svg' }));
        return;
      }
      sink.track(
        'exported',
        exportedProps({
          format: event.format,
          scale: event.scale ?? 2,
          transparent: event.transparent ?? false,
        }),
      );
    },
    onExportFailed(event) {
      sink.track('export_failed', exportFailedProps(event.format, exportFailureCode(event.code)));
    },
    onCopyFallbackShown() {
      sink.track('copy_fallback_shown');
    },
  };
}
