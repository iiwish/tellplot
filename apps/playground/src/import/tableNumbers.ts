import type { ImportIssue } from './importErrors';
import {
  NUMBER_UNIT_EXPONENTS,
  shiftDecimal,
  type NumberForm,
  type NumberParseResult,
  type NumberUnit,
} from './numberText';

/** A cell position in the pasted table (1-based) with its original text. */
export interface CellRef {
  readonly row: number;
  readonly column: number;
  readonly raw: string;
}

export interface NumberCellInput extends CellRef {
  readonly parsed: NumberParseResult;
}

export interface NumberColumnInput {
  /** 1-based column number in the pasted table. */
  readonly column: number;
  /** Header text used in issues; omitted when the table has no header. */
  readonly label?: string;
  readonly cells: readonly NumberCellInput[];
}

export interface ResolvedNumberCell extends CellRef {
  /** Final value written to SourceData. */
  readonly value: number;
  /** Final decimal text (surface or converted) used for exact anchor sums. */
  readonly decimal: string;
  readonly form: NumberForm;
  readonly unit: NumberUnit | null;
  readonly converted: boolean;
}

export interface ResolvedNumberColumn {
  readonly column: number;
  /** True when every non-neutral cell carries a percent sign. */
  readonly percent: boolean;
  /** Aligned with the input cells; `null` where the cell itself failed to parse. */
  readonly cells: readonly (ResolvedNumberCell | null)[];
}

export interface NumberConversion extends CellRef {
  readonly unit: NumberUnit;
  readonly exponent: number;
  readonly decimal: string;
  readonly value: number;
}

export interface ConvertedUnit {
  readonly unit: NumberUnit;
  readonly exponent: number;
  readonly count: number;
}

export interface ResolvedTableNumbers {
  readonly columns: readonly ResolvedNumberColumn[];
  /** Shared unit kept as surface numbers; null when absent or when cells were converted. */
  readonly displayUnit: NumberUnit | null;
  readonly conversions: readonly NumberConversion[];
  readonly convertedUnits: readonly ConvertedUnit[];
  readonly dashZeroCells: readonly CellRef[];
  /** Some value columns are percent columns and others are not (non-blocking notice). */
  readonly mixedPercentSeries: boolean;
  readonly issues: readonly ImportIssue[];
}

type ParsedCell = NumberCellInput & {
  readonly parsed: Extract<NumberParseResult, { readonly ok: true }>;
};

function isParsed(cell: NumberCellInput): cell is ParsedCell {
  return cell.parsed.ok;
}

function cellIssue(
  code: ImportIssue['code'],
  cell: CellRef,
  label: string | undefined,
  details: Readonly<Record<string, string | number>>,
): ImportIssue {
  return {
    code,
    row: cell.row,
    column: cell.column,
    ...(label === undefined ? {} : { columnLabel: label }),
    raw: cell.raw,
    details,
  };
}

/** A zero value (including dash zero, `0%` and `0万`) never takes part in consistency checks. */
function isNeutral(cell: ParsedCell): boolean {
  return cell.parsed.value === 0;
}

/**
 * Applies the table-level rules R2.6 (percent consistency per column) and R2.7 (quantity unit
 * consistency across all non-percent columns). Unit conversion shifts decimal text and never
 * multiplies floating-point numbers.
 */
export function resolveTableNumbers(columns: readonly NumberColumnInput[]): ResolvedTableNumbers {
  const issues: ImportIssue[] = [];
  const dashZeroCells: CellRef[] = [];
  const percentByColumn: boolean[] = [];
  const participatingColumns: boolean[] = [];

  for (const column of columns) {
    const parsed = column.cells.filter(isParsed);
    for (const cell of parsed) {
      if (cell.parsed.form === 'dashZero') {
        dashZeroCells.push({ row: cell.row, column: cell.column, raw: cell.raw });
      }
    }
    const active = parsed.filter(cell => !isNeutral(cell));
    const percentCells = active.filter(cell => cell.parsed.form === 'percent');
    const plainCells = active.filter(cell => cell.parsed.form !== 'percent');
    const first = active[0];
    const percentMajority =
      percentCells.length !== plainCells.length
        ? percentCells.length > plainCells.length
        : first?.parsed.form === 'percent';
    if (percentCells.length > 0 && plainCells.length > 0) {
      const minority = percentMajority ? plainCells : percentCells;
      for (const cell of minority) {
        issues.push(
          cellIssue('MIXED_PERCENT', cell, column.label, {
            expected: percentMajority ? 'percent' : 'plain',
          }),
        );
      }
    }
    percentByColumn.push(active.length > 0 && percentMajority);
    participatingColumns.push(active.length > 0);
  }

  const unitCells = columns
    .filter((_, index) => percentByColumn[index] !== true)
    .flatMap(column => column.cells.filter(isParsed).filter(cell => !isNeutral(cell)));
  const units = new Set(unitCells.map(cell => cell.parsed.unit));
  const sharedUnit = units.size === 1 ? (units.values().next().value ?? null) : null;
  const convert = units.size > 1;

  const conversions: NumberConversion[] = [];
  const convertedCounts = new Map<NumberUnit, number>();
  const resolvedColumns = columns.map((column, columnIndex): ResolvedNumberColumn => {
    const percent = percentByColumn[columnIndex] === true;
    const cells = column.cells.map((cell): ResolvedNumberCell | null => {
      if (!isParsed(cell)) {
        return null;
      }
      const base = {
        row: cell.row,
        column: cell.column,
        raw: cell.raw,
        form: cell.parsed.form,
        unit: cell.parsed.unit,
      };
      const unit = cell.parsed.unit;
      if (!convert || percent || unit === null || isNeutral(cell)) {
        return {
          ...base,
          value: cell.parsed.value,
          decimal: cell.parsed.decimal,
          converted: false,
        };
      }
      const exponent = NUMBER_UNIT_EXPONENTS[unit];
      const decimal = shiftDecimal(cell.parsed.decimal, exponent);
      const value = Number(decimal);
      if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) {
        issues.push(cellIssue('OUT_OF_RANGE', cell, column.label, { converted: decimal }));
      }
      conversions.push({
        row: cell.row,
        column: cell.column,
        raw: cell.raw,
        unit,
        exponent,
        decimal,
        value,
      });
      convertedCounts.set(unit, (convertedCounts.get(unit) ?? 0) + 1);
      return { ...base, value, decimal, converted: true };
    });
    return { column: column.column, percent, cells };
  });

  const percentColumnCount = percentByColumn.filter(
    (percent, index) => percent && participatingColumns[index] === true,
  ).length;
  const plainColumnCount = percentByColumn.filter(
    (percent, index) => !percent && participatingColumns[index] === true,
  ).length;
  const unitOrder = Object.keys(NUMBER_UNIT_EXPONENTS) as NumberUnit[];

  return {
    columns: resolvedColumns,
    displayUnit: convert ? null : sharedUnit,
    conversions,
    convertedUnits: unitOrder
      .filter(unit => convertedCounts.has(unit))
      .map(unit => ({
        unit,
        exponent: NUMBER_UNIT_EXPONENTS[unit],
        count: convertedCounts.get(unit) ?? 0,
      })),
    dashZeroCells,
    mixedPercentSeries: percentColumnCount > 0 && plainColumnCount > 0,
    issues,
  };
}
