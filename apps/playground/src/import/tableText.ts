import type { ImportIssue } from './importErrors';
import { isBlankCell, parseNumberText } from './numberText';

/** Maximum number of data rows (NFR-002 verified visible item scale). */
export const TABLE_ROW_LIMIT = 200;

export type TableCells = readonly (readonly string[])[];

export interface TableTextResult {
  /** Rectangular matrix of raw cell text after trailing blank rows and columns are removed. */
  readonly cells: TableCells;
  /** Structural problems; any issue blocks the import. */
  readonly issues: readonly ImportIssue[];
}

type CellEnd = 'cell' | 'row' | 'end';

function readTerminator(text: string, index: number): { end: CellEnd; next: number } | undefined {
  const character = text.charAt(index);
  if (index >= text.length) {
    return { end: 'end', next: index };
  }
  if (character === '\t') {
    return { end: 'cell', next: index + 1 };
  }
  if (character === '\r') {
    return { end: 'row', next: text.charAt(index + 1) === '\n' ? index + 2 : index + 1 };
  }
  if (character === '\n') {
    return { end: 'row', next: index + 1 };
  }
  return undefined;
}

function readRows(text: string): { rows: string[][]; issue?: ImportIssue } {
  const rows: string[][] = [];
  let row: string[] = [];
  let index = 0;

  while (index <= text.length) {
    const position = { row: rows.length + 1, column: row.length + 1 };
    let value: string;
    if (text.charAt(index) === '"') {
      let cursor = index + 1;
      let buffer = '';
      for (;;) {
        const quote = text.indexOf('"', cursor);
        if (quote < 0) {
          return { rows, issue: { code: 'UNCLOSED_QUOTE', ...position } };
        }
        buffer += text.slice(cursor, quote);
        if (text.charAt(quote + 1) === '"') {
          buffer += '"';
          cursor = quote + 2;
          continue;
        }
        cursor = quote + 1;
        break;
      }
      value = buffer;
      index = cursor;
      if (readTerminator(text, index) === undefined) {
        return { rows, issue: { code: 'MALFORMED_QUOTE', ...position } };
      }
    } else {
      let cursor = index;
      while (readTerminator(text, cursor) === undefined) {
        cursor += 1;
      }
      value = text.slice(index, cursor);
      index = cursor;
    }

    row.push(value);
    const terminator = readTerminator(text, index) as { end: CellEnd; next: number };
    index = terminator.next;
    if (terminator.end === 'cell') {
      continue;
    }
    rows.push(row);
    row = [];
    if (terminator.end === 'end' || index >= text.length) {
      break;
    }
  }
  return { rows };
}

/**
 * Parses clipboard `text/plain` into raw cells (spec R1). Only tabs separate cells; Excel/WPS
 * quoting is decoded; trailing blank rows and columns are dropped; other blank rows are errors.
 */
export function parseTableText(text: string): TableTextResult {
  const { rows, issue } = readRows(text);
  if (issue !== undefined) {
    return { cells: [], issues: [issue] };
  }

  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const padded = rows.map(row => [...row, ...Array<string>(width - row.length).fill('')]);
  let lastRow = padded.length - 1;
  while (lastRow >= 0 && (padded[lastRow] ?? []).every(isBlankCell)) {
    lastRow -= 1;
  }
  const kept = padded.slice(0, lastRow + 1);
  if (kept.length === 0) {
    return { cells: [], issues: [{ code: 'EMPTY_TABLE' }] };
  }

  let lastColumn = width - 1;
  while (lastColumn >= 0 && kept.every(row => isBlankCell(row[lastColumn] ?? ''))) {
    lastColumn -= 1;
  }
  const cells = kept.map(row => row.slice(0, lastColumn + 1));

  const issues: ImportIssue[] = [];
  if (cells.length > TABLE_ROW_LIMIT + 1) {
    issues.push({
      code: 'TOO_MANY_ROWS',
      details: { limit: TABLE_ROW_LIMIT, actual: cells.length },
    });
  }
  cells.forEach((row, index) => {
    if (row.every(isBlankCell)) {
      issues.push({ code: 'BLANK_ROW', row: index + 1 });
    }
  });
  return { cells, issues };
}

/**
 * Suggests treating the first row as a header when none of its value cells (all but the first
 * column) parses as a number under R2. This is a format check only; the user can override it.
 */
export function suggestHeaderRow(cells: TableCells): boolean {
  const first = cells[0];
  if (first === undefined || first.length < 2) {
    return false;
  }
  return first.slice(1).every(cell => !parseNumberText(cell).ok);
}
