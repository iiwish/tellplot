import { describe, expect, it } from 'vitest';

import { parseTableText, suggestHeaderRow, TABLE_ROW_LIMIT } from '../../src/import/tableText';
import {
  EXCEL_ACCOUNTING,
  EXCEL_PERCENT,
  EXCEL_THOUSANDS_K,
  EXCEL_TRAILING_BLANKS,
  EXCEL_TWO_SERIES,
  EXCEL_WAN,
  EXCEL_WATERFALL,
  WPS_FOUR_SERIES,
} from './fixtures/clipboardSamples';

describe('parseTableText R1 separators', () => {
  it('splits tab-separated cells on CRLF, LF and CR row separators', () => {
    expect(parseTableText('a\tb\r\nc\td\ne\tf\rg\th')).toEqual({
      cells: [
        ['a', 'b'],
        ['c', 'd'],
        ['e', 'f'],
        ['g', 'h'],
      ],
      issues: [],
    });
  });

  it('treats multi-line text without tabs as one column', () => {
    expect(parseTableText('收入\n成本\n利润').cells).toEqual([['收入'], ['成本'], ['利润']]);
  });

  it('keeps cell text raw and does not split on commas or spaces', () => {
    expect(parseTableText('  项目 , 一 \t 1,234 ').cells).toEqual([['  项目 , 一 ', ' 1,234 ']]);
  });

  it('pads ragged rows with empty cells', () => {
    expect(parseTableText('a\tb\tc\nd').cells).toEqual([
      ['a', 'b', 'c'],
      ['d', '', ''],
    ]);
  });
});

describe('parseTableText R1 quoting', () => {
  it('supports quoted cells containing tabs, line breaks and doubled quotes', () => {
    expect(parseTableText('"a\tb"\t"line1\nline2"\r\n"say ""hi"""\t""').cells).toEqual([
      ['a\tb', 'line1\nline2'],
      ['say "hi"', ''],
    ]);
  });

  it('only treats a quote at the start of a cell as an opening quote', () => {
    expect(parseTableText('5" pipe\t1').cells).toEqual([['5" pipe', '1']]);
  });

  it('reports an unclosed quote with its position', () => {
    expect(parseTableText('a\tb\nc\t"open\nmore').issues).toEqual([
      { code: 'UNCLOSED_QUOTE', row: 2, column: 2 },
    ]);
  });

  it('reports text after a closing quote', () => {
    expect(parseTableText('"12"34\t1').issues).toEqual([
      { code: 'MALFORMED_QUOTE', row: 1, column: 1 },
    ]);
  });
});

describe('parseTableText R1 blank rows and columns', () => {
  it('drops trailing blank rows and trailing blank columns', () => {
    expect(parseTableText(EXCEL_TRAILING_BLANKS)).toEqual({
      cells: [
        ['项目', '金额'],
        ['收入', '100'],
      ],
      issues: [],
    });
  });

  it('treats whitespace-only cells as blank when trimming', () => {
    expect(parseTableText('a\t1\t 　\n \t\t').cells).toEqual([['a', '1']]);
  });

  it('rejects blank rows in the middle and names each row', () => {
    expect(parseTableText('a\t1\n\t\nb\t2\n \nc\t3').issues).toEqual([
      { code: 'BLANK_ROW', row: 2 },
      { code: 'BLANK_ROW', row: 4 },
    ]);
  });

  it('rejects leading blank rows', () => {
    expect(parseTableText('\na\t1').issues).toEqual([{ code: 'BLANK_ROW', row: 1 }]);
  });

  it('rejects empty clipboard text', () => {
    expect(parseTableText('').issues).toEqual([{ code: 'EMPTY_TABLE' }]);
    expect(parseTableText(' \r\n\t\r\n').issues).toEqual([{ code: 'EMPTY_TABLE' }]);
  });
});

describe('parseTableText R1 row limit', () => {
  const rows = (count: number): string =>
    Array.from({ length: count }, (_, index) => `项目${index}\t${index}`).join('\r\n');

  it('accepts 200 data rows plus a header row', () => {
    expect(TABLE_ROW_LIMIT).toBe(200);
    expect(parseTableText(`项目\t金额\r\n${rows(200)}`).issues).toEqual([]);
  });

  it('rejects more rows than 200 data rows plus a header', () => {
    expect(parseTableText(rows(202)).issues).toEqual([
      { code: 'TOO_MANY_ROWS', details: { limit: 200, actual: 202 } },
    ]);
  });
});

describe('suggestHeaderRow', () => {
  it('detects text headers', () => {
    expect(suggestHeaderRow(parseTableText(EXCEL_WATERFALL).cells)).toBe(true);
    expect(suggestHeaderRow(parseTableText(EXCEL_TWO_SERIES).cells)).toBe(true);
    expect(suggestHeaderRow(parseTableText(WPS_FOUR_SERIES).cells)).toBe(true);
  });

  it('treats dash zero, percentages and unit values as numbers', () => {
    expect(suggestHeaderRow([['收入', '-']])).toBe(false);
    expect(suggestHeaderRow([['收入', '¥ -']])).toBe(false);
    expect(suggestHeaderRow([['毛利率', '12.5%']])).toBe(false);
    expect(suggestHeaderRow([['收入', '12.5万']])).toBe(false);
    expect(suggestHeaderRow([['收入', '3K', '标题']])).toBe(false);
  });

  it('ignores the first column when deciding', () => {
    expect(suggestHeaderRow([['2025', '收入']])).toBe(true);
    expect(suggestHeaderRow([['项目', '100']])).toBe(false);
  });

  it('keeps unit text in headers as plain names', () => {
    const cells = parseTableText('项目\t金额（万元）\t单位：万元\t%\n收入\t1\t2\t3').cells;
    expect(suggestHeaderRow(cells)).toBe(true);
    expect(cells[0]).toEqual(['项目', '金额（万元）', '单位：万元', '%']);
  });

  it('does not suggest a header without value columns', () => {
    expect(suggestHeaderRow([['项目']])).toBe(false);
    expect(suggestHeaderRow([])).toBe(false);
  });
});

describe('Excel and WPS clipboard samples', () => {
  it('parses every sample without structural issues', () => {
    const samples = [
      EXCEL_WATERFALL,
      EXCEL_ACCOUNTING,
      EXCEL_PERCENT,
      EXCEL_WAN,
      EXCEL_THOUSANDS_K,
      EXCEL_TWO_SERIES,
      WPS_FOUR_SERIES,
    ];
    for (const sample of samples) {
      expect(parseTableText(sample).issues).toEqual([]);
    }
  });

  it('keeps accounting padding raw for the number parser', () => {
    expect(parseTableText(EXCEL_ACCOUNTING).cells).toEqual([
      ['项目', '本期'],
      ['收入', ' ¥1,200.00 '],
      ['补贴', ' ¥ -   '],
      ['成本', ' -¥300.00 '],
      ['其他', ' -   '],
    ]);
  });

  it('decodes quoted multi-line labels', () => {
    expect(parseTableText(EXCEL_TWO_SERIES).cells.map(row => row[0])).toEqual([
      '地区',
      '华东\n（含上海）',
      '"重点"区域',
      '华南',
    ]);
  });
});
