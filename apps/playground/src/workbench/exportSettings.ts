import type { ExportOptions } from 'tellplot';

export type PngScale = 1 | 2 | 3;

export const PNG_SCALES: readonly PngScale[] = [1, 2, 3];
export const DEFAULT_PNG_SCALE: PngScale = 2;
export const WHITE_BACKGROUND = '#ffffff';
export const FALLBACK_FILE_NAME = 'TellPlot 图表';

export interface ExportSettings {
  readonly scale: PngScale;
  readonly transparent: boolean;
}

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = {
  scale: DEFAULT_PNG_SCALE,
  transparent: false,
};

/** File name base from the chart name (its title); the engine makes it filesystem-safe. */
export function chartFileName(title: string | undefined): string {
  const trimmed = title?.trim() ?? '';
  return trimmed.length === 0 ? FALLBACK_FILE_NAME : trimmed;
}

/** Download options. Transparent PNG omits the background; SVG is always white and 1x. */
export function imageExportOptions(
  format: 'svg' | 'png',
  settings: ExportSettings,
  title: string | undefined,
): ExportOptions {
  const filename = chartFileName(title);
  if (format === 'svg') {
    return { format, filename, background: WHITE_BACKGROUND };
  }
  return {
    format,
    filename,
    pixelRatio: settings.scale,
    ...(settings.transparent ? {} : { background: WHITE_BACKGROUND }),
  };
}

/**
 * Copy always uses a white 2x PNG (TDR-027-E): clipboard bitmaps in Windows and several office
 * and chat apps handle transparency inconsistently, so transparency is offered by download only.
 */
export function copyImageExportOptions(title: string | undefined): ExportOptions {
  return {
    format: 'png',
    filename: chartFileName(title),
    pixelRatio: DEFAULT_PNG_SCALE,
    background: WHITE_BACKGROUND,
  };
}
