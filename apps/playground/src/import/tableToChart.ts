import {
  createInitialViewSpec,
  projectWaterfall,
  validateChartConfig,
  type ChartAppearance,
  type ChartConfig,
  type ChartLocale,
  type SourceData,
  type ValidationIssue,
  type ViewSpec,
  type WaterfallSourceItemKind,
} from 'tellplot';

import { IMPORT_ISSUE_LIMIT, type ImportIssue } from './importErrors';
import { exactDecimalSum, parseNumberText, type NumberUnit } from './numberText';
import {
  assignIds,
  createIdAllocator,
  normalizeLabel,
  type IdFactory,
  type ImportIdentity,
} from './rowIdentity';
import {
  resolveTableNumbers,
  type CellRef,
  type ConvertedUnit,
  type NumberColumnInput,
  type NumberConversion,
  type ResolvedNumberCell,
} from './tableNumbers';
import { TABLE_ROW_LIMIT, type TableCells } from './tableText';

/** Chart family chosen by the user before pasting (spec R3); never guessed from the data. */
export type ImportChartType = 'waterfall' | 'bar' | 'column';

/** Maximum number of value columns for bar and column charts. */
export const SERIES_LIMIT = 4;

export interface BuildChartInput {
  /** Raw cells from `parseTableText`, or a matrix rebuilt by the data panel. */
  readonly cells: TableCells;
  readonly chartType: ImportChartType;
  /** Whether the first row is a header (see `suggestHeaderRow`; the user can override it). */
  readonly hasHeader: boolean;
  /** Waterfall only: 0-based data-row indexes marked as subtotal by the user. */
  readonly subtotalRows?: readonly number[];
  readonly identity: ImportIdentity;
  readonly createId: IdFactory;
  /** Passed through to the public ChartConfig and validated with it. */
  readonly locale?: ChartLocale;
  readonly appearance?: ChartAppearance;
}

export interface ImportedRow {
  readonly id: string;
  /** Normalized item label. */
  readonly label: string;
  /** 1-based row in the pasted table. */
  readonly row: number;
  /** Waterfall role, or null for categorical charts. */
  readonly role: WaterfallSourceItemKind | null;
}

export interface ImportedSeries {
  /** Series identifier for schema 3.0.0, null for single-series schema 2.0.0 and waterfall. */
  readonly id: string | null;
  readonly label: string;
  /** 1-based column in the pasted table. */
  readonly column: number;
}

/** Non-blocking information for the data panel (spec R4); never stored with the chart. */
export interface ImportNotices {
  /** Cells shown as a dash and read as 0 (“按 0 处理”). */
  readonly dashZeroCells: readonly CellRef[];
  readonly percentColumns: readonly { readonly column: number; readonly label: string }[];
  /** Every value column is a percent column; enables “在标题中注明单位”. */
  readonly allValueColumnsPercent: boolean;
  /** Shared unit kept as surface numbers (“数值单位：万（表面数字，未换算）”). */
  readonly displayUnit: NumberUnit | null;
  /** Cells converted to base values (“已换算”), with original text and result. */
  readonly conversions: readonly NumberConversion[];
  readonly convertedUnits: readonly ConvertedUnit[];
  /** Percent and non-percent series share one value axis. */
  readonly mixedPercentSeries: boolean;
}

export type BuildChartResult =
  | {
      readonly ok: true;
      readonly config: ChartConfig;
      readonly source: SourceData;
      readonly view: ViewSpec;
      readonly rows: readonly ImportedRow[];
      readonly series: readonly ImportedSeries[];
      readonly notices: ImportNotices;
    }
  | {
      readonly ok: false;
      /** At most {@link IMPORT_ISSUE_LIMIT} issues. */
      readonly issues: readonly ImportIssue[];
      readonly totalIssueCount: number;
    };

function failed(issues: readonly ImportIssue[]): BuildChartResult {
  return {
    ok: false,
    issues: issues.slice(0, IMPORT_ISSUE_LIMIT),
    totalIssueCount: issues.length,
  };
}

interface TableLayout {
  readonly headerRow: readonly string[] | undefined;
  readonly dataRows: readonly (readonly string[])[];
  readonly firstDataRow: number;
  readonly valueColumnCount: number;
}

function columnLabelFor(layout: TableLayout, column: number): string | undefined {
  if (layout.headerRow === undefined) {
    return undefined;
  }
  const label = normalizeLabel(layout.headerRow[column - 1] ?? '');
  return label.length > 0 ? label : undefined;
}

function withLabel(label: string | undefined): { readonly columnLabel?: string } {
  return label === undefined ? {} : { columnLabel: label };
}

function structureIssues(layout: TableLayout, input: BuildChartInput): readonly ImportIssue[] {
  const { valueColumnCount, dataRows } = layout;
  if (valueColumnCount < 1) {
    return [{ code: 'NO_VALUE_COLUMN' }];
  }
  if (dataRows.length === 0) {
    return [{ code: 'NO_DATA_ROWS' }];
  }
  if (dataRows.length > TABLE_ROW_LIMIT) {
    return [
      { code: 'TOO_MANY_ROWS', details: { limit: TABLE_ROW_LIMIT, actual: dataRows.length } },
    ];
  }
  if (input.chartType === 'waterfall') {
    if (valueColumnCount !== 1) {
      return [
        {
          code: 'WATERFALL_COLUMN_COUNT',
          column: 3,
          ...withLabel(columnLabelFor(layout, 3)),
          details: { actual: valueColumnCount },
        },
      ];
    }
    if (dataRows.length < 2) {
      return [{ code: 'WATERFALL_TOO_FEW_ROWS', details: { actual: dataRows.length } }];
    }
    const invalidRoles = (input.subtotalRows ?? [])
      .filter(index => !Number.isInteger(index) || index <= 0 || index >= dataRows.length - 1)
      .map((index): ImportIssue => ({ code: 'INVALID_ROLE', row: layout.firstDataRow + index }));
    return invalidRoles;
  }
  if (valueColumnCount > SERIES_LIMIT) {
    const column = SERIES_LIMIT + 2;
    return [
      {
        code: 'TOO_MANY_SERIES',
        column,
        ...withLabel(columnLabelFor(layout, column)),
        details: { limit: SERIES_LIMIT, actual: valueColumnCount },
      },
    ];
  }
  return [];
}

function duplicateIssues(
  texts: readonly string[],
  positions: readonly { readonly row: number; readonly column: number }[],
  emptyCode: 'EMPTY_LABEL' | 'EMPTY_SERIES_LABEL',
  duplicateCode: 'DUPLICATE_LABEL' | 'DUPLICATE_SERIES_LABEL',
): readonly ImportIssue[] {
  const counts = new Map<string, number>();
  for (const text of texts) {
    const key = normalizeLabel(text);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const issues: ImportIssue[] = [];
  texts.forEach((text, index) => {
    const position = positions[index] as { readonly row: number; readonly column: number };
    const key = normalizeLabel(text);
    if (key.length === 0) {
      issues.push({ code: emptyCode, ...position });
    } else if ((counts.get(key) ?? 0) > 1) {
      issues.push({ code: duplicateCode, ...position, raw: text });
    }
  });
  return issues;
}

function waterfallKinds(
  rowCount: number,
  subtotalRows: readonly number[],
): WaterfallSourceItemKind[] {
  const subtotals = new Set(subtotalRows);
  return Array.from({ length: rowCount }, (_, index) => {
    if (index === 0) {
      return 'start';
    }
    if (index === rowCount - 1) {
      return 'end';
    }
    return subtotals.has(index) ? 'subtotal' : 'contribution';
  });
}

/**
 * Exact expected amount for each subtotal/end, keyed by data-row index. Each segment starts from
 * the previous anchor's expected value, so the suggestions stay consistent with each other once
 * the user copies them back.
 */
function expectedAnchors(
  kinds: readonly WaterfallSourceItemKind[],
  cells: readonly ResolvedNumberCell[],
): ReadonlyMap<number, string> {
  const expected = new Map<number, string>();
  let segment: string[] = [];
  kinds.forEach((kind, index) => {
    const decimal = (cells[index] as ResolvedNumberCell).decimal;
    if (kind === 'contribution') {
      segment.push(decimal);
      return;
    }
    if (kind === 'start') {
      segment = [decimal];
      return;
    }
    const value = exactDecimalSum(segment);
    expected.set(index, value);
    segment = [value];
  });
  return expected;
}

const ITEM_PATH = /^\/data\/items\/(\d+)(?:\/(amount|label|values\/(\d+)(?:\/.*)?))?/;
const SERIES_PATH = /^\/data\/series\/(\d+)/;

function publicIssue(issue: ValidationIssue, layout: TableLayout): ImportIssue {
  const details = { reason: issue.reason, path: issue.path };
  const item = ITEM_PATH.exec(issue.path);
  if (item !== null) {
    const row = layout.firstDataRow + Number(item[1]);
    const field = item[2];
    const column =
      field === 'label'
        ? 1
        : field === 'amount'
          ? 2
          : item[3] !== undefined
            ? Number(item[3]) + 2
            : undefined;
    return {
      code: 'CHART_VALIDATION_FAILED',
      row,
      ...(column === undefined ? {} : { column }),
      details,
    };
  }
  const series = SERIES_PATH.exec(issue.path);
  if (series !== null && layout.headerRow !== undefined) {
    return { code: 'CHART_VALIDATION_FAILED', row: 1, column: Number(series[1]) + 2, details };
  }
  return { code: 'CHART_VALIDATION_FAILED', details };
}

function replaceAmount(source: SourceData, index: number, amount: number): SourceData {
  if (source.schemaVersion !== '2.0.0' || source.dataKind !== 'waterfall') {
    return source;
  }
  return {
    ...source,
    items: source.items.map((item, itemIndex) =>
      itemIndex === index ? { ...item, amount } : item,
    ),
  };
}

/**
 * Checks every waterfall anchor with the public projection, which stays the only authority.
 * After a failing anchor is found it is replaced by its exact computed value so that the next
 * anchor can be checked too; this lists all inconsistent anchors at once.
 */
function waterfallAnchorIssues(
  source: SourceData,
  view: ViewSpec,
  layout: TableLayout,
  cells: readonly ResolvedNumberCell[],
  expected: ReadonlyMap<number, string>,
): readonly ImportIssue[] {
  const issues: ImportIssue[] = [];
  const flagged = new Set<number>();
  let candidate = source;
  for (let attempt = 0; attempt <= expected.size; attempt += 1) {
    const projection = projectWaterfall(candidate, view);
    if (projection.ok) {
      return issues;
    }
    const failure = projection.errors[0] as ValidationIssue;
    const sourceIndex = failure.details['sourceIndex'];
    const index = typeof sourceIndex === 'number' ? sourceIndex : -1;
    const cell = cells[index];
    const value = expected.get(index);
    if (
      failure.reason === 'INVALID_ANCHOR' &&
      cell !== undefined &&
      value !== undefined &&
      !flagged.has(index)
    ) {
      flagged.add(index);
      issues.push({
        code: 'ANCHOR_MISMATCH',
        row: cell.row,
        column: cell.column,
        ...withLabel(columnLabelFor(layout, cell.column)),
        raw: cell.raw,
        details: {
          anchor: failure.details['anchor'] === 'end' ? 'end' : 'subtotal',
          expected: value,
        },
      });
      candidate = replaceAmount(candidate, index, Number(value));
      continue;
    }
    if (failure.reason === 'UNSAFE_AMOUNT' && cell !== undefined) {
      issues.push({
        code: 'OUT_OF_RANGE',
        row: cell.row,
        column: cell.column,
        ...withLabel(columnLabelFor(layout, cell.column)),
        raw: cell.raw,
        details: { operation: String(failure.details['operation'] ?? 'accumulate') },
      });
      return issues;
    }
    issues.push(publicIssue(failure, layout));
    return issues;
  }
  return issues;
}

/**
 * Turns a pasted table into public chart data (spec R3, R4, R5.1): structure checks, R2 cell and
 * table number rules, stable identifiers, then `validateChartConfig`, `createInitialViewSpec`
 * and (waterfall) `projectWaterfall`. Any failure returns issues and no partial chart.
 */
export function buildChartFromTable(input: BuildChartInput): BuildChartResult {
  const { cells, chartType, hasHeader, identity } = input;
  if (cells.length === 0) {
    return failed([{ code: 'EMPTY_TABLE' }]);
  }
  const width = cells.reduce((max, row) => Math.max(max, row.length), 0);
  const layout: TableLayout = {
    headerRow: hasHeader ? cells[0] : undefined,
    dataRows: hasHeader ? cells.slice(1) : cells,
    firstDataRow: hasHeader ? 2 : 1,
    valueColumnCount: width - 1,
  };
  const structural = structureIssues(layout, input);
  if (structural.length > 0) {
    return failed(structural);
  }

  const rowCount = layout.dataRows.length;
  const rawLabels = layout.dataRows.map(row => row[0] ?? '');
  const issues: ImportIssue[] = [
    ...duplicateIssues(
      rawLabels,
      rawLabels.map((_, index) => ({ row: layout.firstDataRow + index, column: 1 })),
      'EMPTY_LABEL',
      'DUPLICATE_LABEL',
    ),
  ];

  const valueColumns = Array.from({ length: layout.valueColumnCount }, (_, index) => index + 2);
  const multiSeries = chartType !== 'waterfall' && valueColumns.length > 1;
  const rawSeriesLabels = valueColumns.map(column =>
    layout.headerRow === undefined ? `序列 ${column - 1}` : (layout.headerRow[column - 1] ?? ''),
  );
  if (multiSeries && layout.headerRow !== undefined) {
    issues.push(
      ...duplicateIssues(
        rawSeriesLabels,
        valueColumns.map(column => ({ row: 1, column })),
        'EMPTY_SERIES_LABEL',
        'DUPLICATE_SERIES_LABEL',
      ),
    );
  }

  const numberColumns: NumberColumnInput[] = valueColumns.map(column => {
    const label = columnLabelFor(layout, column);
    return {
      column,
      ...(label === undefined ? {} : { label }),
      cells: layout.dataRows.map((row, index) => {
        const raw = row[column - 1] ?? '';
        return { row: layout.firstDataRow + index, column, raw, parsed: parseNumberText(raw) };
      }),
    };
  });
  for (const column of numberColumns) {
    for (const cell of column.cells) {
      if (!cell.parsed.ok) {
        issues.push({
          code: cell.parsed.code,
          row: cell.row,
          column: cell.column,
          ...withLabel(column.label),
          raw: cell.raw,
        });
      }
    }
  }
  const numbers = resolveTableNumbers(numberColumns);
  issues.push(...numbers.issues);
  if (issues.length > 0) {
    return failed(issues);
  }

  const labels = rawLabels.map(normalizeLabel);
  const seriesLabels = rawSeriesLabels.map(normalizeLabel);
  const previous = identity.previous;
  const allocator = createIdAllocator(input.createId, previous?.reservedIds ?? []);
  const datasetId = identity.datasetId ?? allocator.allocate('dataset');
  const itemIds = assignIds({
    labels,
    ...(identity.rowIds === undefined ? {} : { explicitIds: identity.rowIds }),
    ...(previous === undefined ? {} : { previous: previous.items }),
    kind: 'item',
    allocator,
  });
  const seriesIds = multiSeries
    ? assignIds({
        labels: seriesLabels,
        ...(identity.seriesIds === undefined ? {} : { explicitIds: identity.seriesIds }),
        ...(previous === undefined ? {} : { previous: previous.series }),
        kind: 'series',
        allocator,
      })
    : [];

  const resolvedColumns = numbers.columns.map(
    column => column.cells as readonly ResolvedNumberCell[],
  );
  const firstColumn = resolvedColumns[0] as readonly ResolvedNumberCell[];
  const itemId = (index: number): string => itemIds[index] as string;
  const kinds = chartType === 'waterfall' ? waterfallKinds(rowCount, input.subtotalRows ?? []) : [];

  let source: SourceData;
  if (chartType === 'waterfall') {
    source = {
      schemaVersion: '2.0.0',
      dataKind: 'waterfall',
      datasetId,
      items: labels.map((label, index) => ({
        id: itemId(index),
        label,
        amount: (firstColumn[index] as ResolvedNumberCell).value,
        kind: kinds[index] as WaterfallSourceItemKind,
      })),
    };
  } else if (multiSeries) {
    source = {
      schemaVersion: '3.0.0',
      dataKind: 'categorical',
      datasetId,
      series: seriesLabels.map((label, index) => ({ id: seriesIds[index] as string, label })),
      items: labels.map((label, index) => ({
        id: itemId(index),
        label,
        values: resolvedColumns.map((column, columnIndex) => ({
          seriesId: seriesIds[columnIndex] as string,
          amount: (column[index] as ResolvedNumberCell).value,
        })),
      })),
    };
  } else {
    source = {
      schemaVersion: '2.0.0',
      dataKind: 'categorical',
      datasetId,
      items: labels.map((label, index) => ({
        id: itemId(index),
        label,
        amount: (firstColumn[index] as ResolvedNumberCell).value,
      })),
    };
  }

  const configResult = validateChartConfig({
    type: chartType,
    data: source,
    ...(input.locale === undefined ? {} : { locale: input.locale }),
    ...(input.appearance === undefined ? {} : { appearance: input.appearance }),
  });
  if (!configResult.ok) {
    return failed(configResult.errors.map(issue => publicIssue(issue, layout)));
  }
  const viewResult = createInitialViewSpec(source, { chartType });
  if (!viewResult.ok) {
    return failed(viewResult.errors.map(issue => publicIssue(issue, layout)));
  }
  if (chartType === 'waterfall') {
    const anchorIssues = waterfallAnchorIssues(
      source,
      viewResult.value,
      layout,
      firstColumn,
      expectedAnchors(kinds, firstColumn),
    );
    if (anchorIssues.length > 0) {
      return failed(anchorIssues);
    }
  }

  const percentColumns = numbers.columns
    .map((column, index) => ({ column, index }))
    .filter(entry => entry.column.percent)
    .map(entry => ({
      column: entry.column.column,
      label:
        columnLabelFor(layout, entry.column.column) ??
        (multiSeries ? (seriesLabels[entry.index] as string) : `第 ${entry.column.column} 列`),
    }));

  return {
    ok: true,
    config: configResult.value,
    source,
    view: viewResult.value,
    rows: labels.map((label, index) => ({
      id: itemId(index),
      label,
      row: layout.firstDataRow + index,
      role: chartType === 'waterfall' ? (kinds[index] as WaterfallSourceItemKind) : null,
    })),
    series: valueColumns.map((column, index) => ({
      id: multiSeries ? (seriesIds[index] as string) : null,
      label:
        multiSeries || layout.headerRow === undefined
          ? (seriesLabels[index] as string)
          : (columnLabelFor(layout, column) ?? ''),
      column,
    })),
    notices: {
      dashZeroCells: numbers.dashZeroCells,
      percentColumns,
      allValueColumnsPercent:
        numbers.columns.length > 0 && numbers.columns.every(column => column.percent),
      displayUnit: numbers.displayUnit,
      conversions: numbers.conversions,
      convertedUnits: numbers.convertedUnits,
      mixedPercentSeries: numbers.mixedPercentSeries,
    },
  };
}

/**
 * Title for the “在标题中注明单位” action: appends “（单位：万）” or “（%）”, or returns
 * “单位：万” / “单位：%” for an empty title. Returns null when the action is not offered (no shared
 * display unit and not every value column is a percent column). Never applied automatically.
 */
export function appendUnitToTitle(
  title: string | undefined,
  notices: ImportNotices,
): string | null {
  const unit = notices.displayUnit ?? (notices.allValueColumnsPercent ? '%' : null);
  if (unit === null) {
    return null;
  }
  const trimmed = title?.trim() ?? '';
  if (trimmed.length === 0) {
    return `单位：${unit}`;
  }
  return unit === '%' ? `${trimmed}（%）` : `${trimmed}（单位：${unit}）`;
}
