import type { IdFactory, IdKind } from '../../src/import/rowIdentity';
import {
  buildChartFromTable,
  type BuildChartInput,
  type BuildChartResult,
  type ImportChartType,
} from '../../src/import/tableToChart';
import { parseTableText, suggestHeaderRow } from '../../src/import/tableText';

/** Deterministic ID factory: `item-1`, `item-2`, `series-1`, `dataset-1`, ... */
export function sequentialIds(prefix = ''): IdFactory {
  const counters: Record<IdKind, number> = { dataset: 0, item: 0, series: 0 };
  return kind => {
    counters[kind] += 1;
    return `${prefix}${kind}-${counters[kind]}`;
  };
}

/** Rows joined by tabs and LF, the way a spreadsheet selection is copied. */
export function tsv(rows: readonly (readonly string[])[]): string {
  return rows.map(row => row.join('\t')).join('\n');
}

export type BuildOverrides = Partial<Omit<BuildChartInput, 'cells' | 'chartType'>>;

/** Parses clipboard text, applies the header suggestion and builds the chart. */
export function buildFromText(
  text: string,
  chartType: ImportChartType,
  overrides: BuildOverrides = {},
): BuildChartResult {
  const parsed = parseTableText(text);
  if (parsed.issues.length > 0) {
    throw new Error(`Unexpected table issues: ${JSON.stringify(parsed.issues)}`);
  }
  return buildChartFromTable({
    cells: parsed.cells,
    chartType,
    hasHeader: overrides.hasHeader ?? suggestHeaderRow(parsed.cells),
    identity: overrides.identity ?? {},
    createId: overrides.createId ?? sequentialIds(),
    ...(overrides.subtotalRows === undefined ? {} : { subtotalRows: overrides.subtotalRows }),
    ...(overrides.locale === undefined ? {} : { locale: overrides.locale }),
    ...(overrides.appearance === undefined ? {} : { appearance: overrides.appearance }),
  });
}

/** Unwraps a successful build or fails the test with the issues. */
export function expectBuilt(
  result: BuildChartResult,
): Extract<BuildChartResult, { readonly ok: true }> {
  if (!result.ok) {
    throw new Error(`Expected a chart, got issues: ${JSON.stringify(result.issues)}`);
  }
  return result;
}

/** Unwraps a failed build. */
export function expectIssues(
  result: BuildChartResult,
): Extract<BuildChartResult, { readonly ok: false }> {
  if (result.ok) {
    throw new Error('Expected import issues, got a chart');
  }
  return result;
}
