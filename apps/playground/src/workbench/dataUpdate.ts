import type { ChartConfig, ViewSpec } from 'tellplot';

import { reconcileView, type ReconcileReport } from '../import/reconcileView';
import type { BuildChartResult } from '../import/tableToChart';
import { composeChartConfig } from './composeConfig';

export interface ChartSnapshot {
  readonly config: ChartConfig;
  readonly view: ViewSpec | undefined;
}

export type BuiltChart = Extract<BuildChartResult, { readonly ok: true }>;

export interface PreparedUpdate {
  readonly config: ChartConfig;
  readonly view: ViewSpec;
  /** Null when there is no previous view to carry over (new chart). */
  readonly report: ReconcileReport | null;
  readonly requiresConfirmation: boolean;
}

export interface PrepareOptions {
  /**
   * `update` reconciles the current view onto the new data (spec R5). `replace` starts a new
   * chart from the imported data (used when the current chart is a built-in example).
   */
  readonly mode: 'update' | 'replace';
  readonly title: string | undefined;
}

/**
 * Turns a successful import into the next chart state without touching the current one. The
 * caller applies it directly, or after the user confirms when `requiresConfirmation` is true.
 */
export function prepareDataUpdate(
  current: ChartSnapshot,
  built: BuiltChart,
  options: PrepareOptions,
): PreparedUpdate {
  const config = composeChartConfig(built.config, current.config, { title: options.title });
  if (options.mode === 'replace' || current.view === undefined) {
    return { config, view: built.view, report: null, requiresConfirmation: false };
  }
  const { view, report } = reconcileView({
    previousSource: current.config.data,
    previousView: current.view,
    nextSource: config.data,
    nextChartType: config.type,
  });
  return { config, view, report, requiresConfirmation: report.requiresConfirmation };
}
