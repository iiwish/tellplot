import { describe, expect, it } from 'vitest';

import { validateTelemetryEvent } from '@tellplot/collector/contract';

import type { ChartCreatedReport } from '../../src/telemetry/client';
import {
  createWorkbenchTelemetry,
  type WorkbenchTelemetrySink,
} from '../../src/telemetry/workbenchTelemetry';

interface Recorded {
  readonly events: { event: string; props: unknown }[];
  readonly onceKeys: string[];
  readonly charts: ChartCreatedReport[];
  readonly sink: WorkbenchTelemetrySink;
}

function recorder(): Recorded {
  const events: { event: string; props: unknown }[] = [];
  const onceKeys: string[] = [];
  const charts: ChartCreatedReport[] = [];
  const seenOnce = new Set<string>();
  const sink: WorkbenchTelemetrySink = {
    track: (event, ...args) => {
      events.push({ event, props: args[0] ?? {} });
      return true;
    },
    trackOnce: (event, onceKey, ...args) => {
      onceKeys.push(onceKey);
      if (seenOnce.has(`${event}:${onceKey}`)) {
        return false;
      }
      seenOnce.add(`${event}:${onceKey}`);
      events.push({ event, props: args[0] ?? {} });
      return true;
    },
    trackChartCreated: report => {
      charts.push(report);
      return true;
    },
  };
  return { events, onceKeys, charts, sink };
}

function expectAllValid(recorded: Recorded): void {
  for (const event of recorded.events) {
    expect(validateTelemetryEvent(event).ok, JSON.stringify(event)).toBe(true);
  }
}

describe('workbench telemetry adapter', () => {
  it('reports pasted charts with counts only and leaves first/elapsed to the client', () => {
    const recorded = recorder();
    const events = createWorkbenchTelemetry(recorded.sink);

    events.onChartCreated?.({
      source: 'paste',
      family: 'categorical',
      seriesCount: 2,
      rowCount: 14,
    });

    expect(recorded.charts).toEqual([
      { source: 'paste', family: 'categorical', seriesCount: 2, rowCount: 14 },
    ]);
  });

  it('maps import failures, reporting data panel failures as own pasted data', () => {
    const recorded = recorder();
    const events = createWorkbenchTelemetry(recorded.sink);

    events.onImportFailed?.({ source: 'paste', code: 'AMBIGUOUS_UNIT', issueCount: 3 });
    events.onImportFailed?.({ source: 'panel', code: 'EMPTY_CELL', issueCount: 1 });

    expect(recorded.events).toEqual([
      { event: 'import_failed', props: { source: 'paste', code: 'AMBIGUOUS_UNIT' } },
      { event: 'import_failed', props: { source: 'paste', code: 'EMPTY_CELL' } },
    ]);
    expectAllValid(recorded);
  });

  it('maps data updates and drops undo, which the contract does not define', () => {
    const recorded = recorder();
    const events = createWorkbenchTelemetry(recorded.sink);

    events.onDataUpdated?.({ mode: 'panel', reset: false, confirmed: false });
    events.onDataUpdated?.({ mode: 'repaste', reset: true, confirmed: true });
    events.onDataUpdateUndone?.();

    expect(recorded.events).toEqual([
      { event: 'data_updated', props: { mode: 'panel', reset: false } },
      { event: 'data_updated', props: { mode: 'repaste', reset: true } },
    ]);
    expectAllValid(recorded);
  });

  it('sends view_edited once per chart, counting chart type switches as view edits', () => {
    const recorded = recorder();
    const events = createWorkbenchTelemetry(recorded.sink);

    events.onViewEdited?.({ command: 'createGroup' });
    events.onDataUpdated?.({ mode: 'chartType', reset: false, confirmed: false });
    events.onViewEdited?.({ command: 'setAnnotation' });
    events.onChartCreated?.({ source: 'paste', family: 'waterfall', seriesCount: 1, rowCount: 6 });
    events.onViewEdited?.({ command: 'createGroup' });
    events.onViewEdited?.({ command: 'createGroup' });

    expect(recorded.events).toEqual([
      { event: 'view_edited', props: {} },
      { event: 'view_edited', props: {} },
    ]);
    expect(new Set(recorded.onceKeys).size).toBe(2);
  });

  it('keeps view_edited keys distinct between workbench instances', () => {
    const recorded = recorder();
    createWorkbenchTelemetry(recorded.sink).onViewEdited?.({ command: 'createGroup' });
    createWorkbenchTelemetry(recorded.sink).onViewEdited?.({ command: 'createGroup' });

    expect(recorded.events).toHaveLength(2);
  });

  it('maps raster, vector and copy exports and drops ViewSpec developer files', () => {
    const recorded = recorder();
    const events = createWorkbenchTelemetry(recorded.sink);

    events.onExported?.({ format: 'png', scale: 3, transparent: true });
    events.onExported?.({ format: 'copy', scale: 2, transparent: false });
    events.onExported?.({ format: 'svg', scale: null, transparent: null });
    events.onExported?.({ format: 'viewspec', scale: null, transparent: null });

    expect(recorded.events).toEqual([
      { event: 'exported', props: { format: 'png', scale: 3, transparent: true } },
      { event: 'exported', props: { format: 'copy', scale: 2, transparent: false } },
      { event: 'exported', props: { format: 'svg', scale: 'none', transparent: 'none' } },
    ]);
    expectAllValid(recorded);
  });

  it('narrows export failure codes to the contract and reports copy fallbacks', () => {
    const recorded = recorder();
    const events = createWorkbenchTelemetry(recorded.sink);

    events.onExportFailed?.({ format: 'png', code: 'EXPORT_UNAVAILABLE' });
    events.onExportFailed?.({ format: 'svg', code: 'Some free text from an Error' });
    events.onCopyFallbackShown?.({ reason: 'rejected' });

    expect(recorded.events).toEqual([
      { event: 'export_failed', props: { format: 'png', code: 'EXPORT_UNAVAILABLE' } },
      { event: 'export_failed', props: { format: 'svg', code: 'EXPORT_FAILED' } },
      { event: 'copy_fallback_shown', props: {} },
    ]);
    expectAllValid(recorded);
  });
});
