import type { ChartLocale, SourceData, ViewSpec } from 'tellplot';

import {
  identityFromChart,
  inheritSubtotalRows,
  type IdFactory,
  type ImportIdentity,
  type PreviousIdentity,
} from '../import/rowIdentity';
import {
  buildChartFromTable,
  type BuildChartResult,
  type ImportChartType,
} from '../import/tableToChart';
import { suggestHeaderRow, type TableCells } from '../import/tableText';

/**
 * The table shown in the data panel. Editing it is data entry (spec boundary): every committed
 * change produces new `SourceData` through `buildChartFromTable`, never a chart command.
 */
export interface PanelTable {
  readonly chartType: ImportChartType;
  readonly hasHeader: boolean;
  /** Rectangular raw cell text, header row included when `hasHeader`. */
  readonly cells: TableCells;
  /** Panel-held identity per data row (spec R5.1); `undefined` until the row has been built. */
  readonly rowIds: readonly (string | undefined)[];
  /** Panel-held identity per value column (multi-series only). */
  readonly seriesIds: readonly (string | undefined)[];
  /** Waterfall only: 0-based data-row indexes marked as subtotal by the user. */
  readonly subtotalRows: readonly number[];
  /** Stays constant for the lifetime of one chart. */
  readonly datasetId?: string;
  /** Re-paste only: rows without a panel identity are matched by name against these. */
  readonly previous?: PreviousIdentity;
}

export interface CurrentChart {
  readonly source: SourceData;
  readonly view: ViewSpec | undefined;
}

const LABEL_HEADER = '项目';
const SINGLE_VALUE_HEADER = '数值';

export function headerOffset(table: PanelTable): number {
  return table.hasHeader ? 1 : 0;
}

export function dataRowCount(table: PanelTable): number {
  return table.cells.length - headerOffset(table);
}

export function tableWidth(table: PanelTable): number {
  return table.cells.reduce((max, row) => Math.max(max, row.length), 0);
}

/** Plain decimal text for an amount, without grouping or exponent where possible. */
export function amountText(amount: number): string {
  const text = String(amount);
  if (!Number.isFinite(amount) || !/e/iu.test(text)) {
    return text;
  }
  return amount.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 });
}

function itemAmounts(source: SourceData, seriesCount: number): readonly (readonly string[])[] {
  return source.items.map(item => {
    if ('values' in item) {
      return Array.from({ length: seriesCount }, (_, index) =>
        amountText(item.values[index]?.amount ?? Number.NaN),
      );
    }
    return [amountText(item.amount)];
  });
}

/** Shows an existing chart's data (example, fixture or developer config) in the panel. */
export function tableFromSource(source: SourceData, chartType: ImportChartType): PanelTable {
  const series = source.schemaVersion === '3.0.0' ? source.series : [];
  const valueHeaders = series.length > 0 ? series.map(entry => entry.label) : [SINGLE_VALUE_HEADER];
  const amounts = itemAmounts(source, Math.max(series.length, 1));
  const subtotalRows: number[] = [];
  source.items.forEach((item, index) => {
    if ('kind' in item && item.kind === 'subtotal') {
      subtotalRows.push(index);
    }
  });
  return {
    chartType,
    hasHeader: true,
    cells: [
      [LABEL_HEADER, ...valueHeaders],
      ...source.items.map((item, index) => [item.label, ...(amounts[index] ?? [])]),
    ],
    rowIds: source.items.map(item => item.id),
    seriesIds: series.length > 0 ? series.map(entry => entry.id) : [undefined],
    subtotalRows,
    datasetId: source.datasetId,
  };
}

/**
 * Prepares a pasted table. With a current chart (re-paste) identities are matched by normalized
 * name and the user's previous subtotal marks are inherited; without one a new chart is created.
 */
export function tableFromPaste(
  cells: TableCells,
  chartType: ImportChartType,
  current: CurrentChart | null,
): PanelTable {
  const hasHeader = suggestHeaderRow(cells);
  const width = cells.reduce((max, row) => Math.max(max, row.length), 0);
  const dataRows = hasHeader ? cells.slice(1) : cells;
  const identity: ImportIdentity =
    current === null ? {} : identityFromChart(current.source, current.view);
  const subtotalRows =
    chartType === 'waterfall' && current !== null
      ? inheritSubtotalRows(
          dataRows.map(row => row[0] ?? ''),
          current.source,
        )
      : [];
  return {
    chartType,
    hasHeader,
    cells,
    rowIds: dataRows.map(() => undefined),
    seriesIds: Array.from({ length: Math.max(width - 1, 0) }, () => undefined),
    subtotalRows,
    ...(identity.datasetId === undefined ? {} : { datasetId: identity.datasetId }),
    ...(identity.previous === undefined ? {} : { previous: identity.previous }),
  };
}

function validSubtotalRows(table: PanelTable): readonly number[] {
  const rows = dataRowCount(table);
  return [...new Set(table.subtotalRows)]
    .filter(index => Number.isInteger(index) && index > 0 && index < rows - 1)
    .sort((left, right) => left - right);
}

export function identityOf(table: PanelTable): ImportIdentity {
  return {
    ...(table.datasetId === undefined ? {} : { datasetId: table.datasetId }),
    rowIds: table.rowIds,
    seriesIds: table.seriesIds,
    ...(table.previous === undefined ? {} : { previous: table.previous }),
  };
}

export interface BuildTableOptions {
  readonly createId: IdFactory;
  readonly locale?: ChartLocale;
}

/** Runs the import pipeline on the panel table with panel-held identities. */
export function buildTable(table: PanelTable, options: BuildTableOptions): BuildChartResult {
  const subtotalRows = table.chartType === 'waterfall' ? validSubtotalRows(table) : [];
  return buildChartFromTable({
    cells: table.cells,
    chartType: table.chartType,
    hasHeader: table.hasHeader,
    ...(subtotalRows.length === 0 ? {} : { subtotalRows }),
    identity: identityOf(table),
    createId: options.createId,
    ...(options.locale === undefined ? {} : { locale: options.locale }),
  });
}

/** After a successful build the panel holds the built identities (name matching is done). */
export function tableFromBuild(
  table: PanelTable,
  built: Extract<BuildChartResult, { readonly ok: true }>,
): PanelTable {
  return {
    chartType: table.chartType,
    hasHeader: table.hasHeader,
    cells: table.cells,
    rowIds: built.rows.map(row => row.id),
    seriesIds: built.series.map(entry => entry.id ?? undefined),
    subtotalRows: built.rows.flatMap((row, index) => (row.role === 'subtotal' ? [index] : [])),
    datasetId: built.source.datasetId,
  };
}

/** Replaces one cell; `row` and `column` are 0-based matrix positions. */
export function setCell(table: PanelTable, row: number, column: number, text: string): PanelTable {
  if (row < 0 || row >= table.cells.length || column < 0 || column >= tableWidth(table)) {
    return table;
  }
  return {
    ...table,
    cells: table.cells.map((cells, rowIndex) =>
      rowIndex === row
        ? cells.map((cell, columnIndex) => (columnIndex === column ? text : cell))
        : cells,
    ),
  };
}

/** Inserts an empty data row after `dataIndex` (or first when `dataIndex` is -1). */
export function insertRowAfter(table: PanelTable, dataIndex: number): PanelTable {
  const rows = dataRowCount(table);
  if (dataIndex < -1 || dataIndex >= rows) {
    return table;
  }
  const at = headerOffset(table) + dataIndex + 1;
  const blank = Array.from({ length: tableWidth(table) }, () => '');
  return {
    ...table,
    cells: [...table.cells.slice(0, at), blank, ...table.cells.slice(at)],
    rowIds: [
      ...table.rowIds.slice(0, dataIndex + 1),
      undefined,
      ...table.rowIds.slice(dataIndex + 1),
    ],
    subtotalRows: table.subtotalRows.map(index => (index > dataIndex ? index + 1 : index)),
  };
}

export function deleteRow(table: PanelTable, dataIndex: number): PanelTable {
  if (dataIndex < 0 || dataIndex >= dataRowCount(table)) {
    return table;
  }
  const at = headerOffset(table) + dataIndex;
  return {
    ...table,
    cells: table.cells.filter((_, index) => index !== at),
    rowIds: table.rowIds.filter((_, index) => index !== dataIndex),
    subtotalRows: table.subtotalRows
      .filter(index => index !== dataIndex)
      .map(index => (index > dataIndex ? index - 1 : index)),
  };
}

export function toggleSubtotal(table: PanelTable, dataIndex: number): PanelTable {
  const marked = table.subtotalRows.includes(dataIndex);
  return {
    ...table,
    subtotalRows: marked
      ? table.subtotalRows.filter(index => index !== dataIndex)
      : [...table.subtotalRows, dataIndex].sort((left, right) => left - right),
  };
}

/** Switches the header interpretation while keeping each data row's identity on its text. */
export function setHasHeader(table: PanelTable, hasHeader: boolean): PanelTable {
  if (table.hasHeader === hasHeader) {
    return table;
  }
  if (hasHeader) {
    return {
      ...table,
      hasHeader,
      rowIds: table.rowIds.slice(1),
      subtotalRows: table.subtotalRows.map(index => index - 1).filter(index => index >= 0),
    };
  }
  return {
    ...table,
    hasHeader,
    rowIds: [undefined, ...table.rowIds],
    subtotalRows: table.subtotalRows.map(index => index + 1),
  };
}

export function setChartType(table: PanelTable, chartType: ImportChartType): PanelTable {
  return table.chartType === chartType ? table : { ...table, chartType };
}
