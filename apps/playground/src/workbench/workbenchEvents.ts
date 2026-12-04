import type { CommandEvent } from 'tellplot';

import type { ImportErrorCode } from '../import/importErrors';
import type { PngScale } from './exportSettings';

/**
 * Single exits for the workbench's key actions, so anonymous usage measurement (T156) can be
 * attached without touching workbench logic. Payloads carry only enums, booleans and counts —
 * never amounts, names, labels, annotations, titles or file names.
 */
export interface WorkbenchEvents {
  /** The user's own pasted data replaced a built-in example and a chart was drawn. */
  readonly onChartCreated?: (event: {
    readonly source: 'paste';
    readonly family: 'waterfall' | 'categorical';
    readonly seriesCount: number;
    readonly rowCount: number;
  }) => void;
  /** A paste or data-panel change could not produce a chart; the chart is unchanged. */
  readonly onImportFailed?: (event: {
    readonly source: 'paste' | 'panel';
    readonly code: ImportErrorCode;
    readonly issueCount: number;
  }) => void;
  /** New SourceData was applied to the current chart (after confirmation when one was needed). */
  readonly onDataUpdated?: (event: {
    readonly mode: 'panel' | 'repaste' | 'chartType';
    readonly reset: boolean;
    readonly confirmed: boolean;
  }) => void;
  /** “撤销本次数据更新” restored the previous data and view. */
  readonly onDataUpdateUndone?: () => void;
  /** A chart command changed the ViewSpec (direct manipulation, outline, keyboard). */
  readonly onViewEdited?: (event: { readonly command: CommandEvent['type'] }) => void;
  readonly onExported?: (event: {
    readonly format: 'png' | 'svg' | 'copy' | 'viewspec';
    readonly scale: PngScale | null;
    readonly transparent: boolean | null;
  }) => void;
  readonly onExportFailed?: (event: {
    readonly format: 'png' | 'svg' | 'copy';
    readonly code: string;
  }) => void;
  /** Copying the image was not possible and the right-click / download panel was shown. */
  readonly onCopyFallbackShown?: (event: { readonly reason: 'unsupported' | 'rejected' }) => void;
}
