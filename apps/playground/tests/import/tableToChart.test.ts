import { describe, expect, it } from 'vitest';

import {
  createInitialViewSpec,
  projectWaterfall,
  validateChartConfig,
  validateViewSpec,
  type SourceData,
} from 'tellplot';

import { IMPORT_ISSUE_LIMIT } from '../../src/import/importErrors';
import { appendUnitToTitle, buildChartFromTable } from '../../src/import/tableToChart';
import {
  EXCEL_ACCOUNTING,
  EXCEL_ACCOUNTING_SPACED,
  EXCEL_PERCENT,
  EXCEL_THOUSANDS_K,
  EXCEL_TWO_SERIES,
  EXCEL_WAN,
  EXCEL_WATERFALL,
  WPS_FOUR_SERIES,
} from './fixtures/clipboardSamples';
import { buildFromText, expectBuilt, expectIssues, sequentialIds, tsv } from './importTestUtils';

function amounts(source: SourceData): readonly number[] {
  return source.schemaVersion === '3.0.0'
    ? source.items.flatMap(item => item.values.map(value => value.amount))
    : source.items.map(item => item.amount);
}

function expectPublicContract(result: ReturnType<typeof expectBuilt>): void {
  expect(validateChartConfig(result.config).ok).toBe(true);
  expect(createInitialViewSpec(result.source, { chartType: result.config.type })).toEqual({
    ok: true,
    value: result.view,
    errors: [],
  });
  expect(validateViewSpec(result.view, result.source).ok).toBe(true);
  expect(result.config.data).toBe(result.source);
}

describe('buildChartFromTable waterfall (R3)', () => {
  it('builds start, contributions and end from an Excel selection', () => {
    const result = expectBuilt(buildFromText(EXCEL_WATERFALL, 'waterfall'));

    expect(result.source).toEqual({
      schemaVersion: '2.0.0',
      dataKind: 'waterfall',
      datasetId: 'dataset-1',
      items: [
        { id: 'item-1', label: '期初收入', amount: 1200.5, kind: 'start' },
        { id: 'item-2', label: '新客户', amount: 320, kind: 'contribution' },
        { id: 'item-3', label: '流失', amount: -85.5, kind: 'contribution' },
        { id: 'item-4', label: '期末收入', amount: 1435, kind: 'end' },
      ],
    });
    expect(result.config).toEqual({ type: 'waterfall', data: result.source });
    expect(result.view.rootOrder).toEqual(['item-2', 'item-3']);
    expect(result.rows).toEqual([
      { id: 'item-1', label: '期初收入', row: 2, role: 'start' },
      { id: 'item-2', label: '新客户', row: 3, role: 'contribution' },
      { id: 'item-3', label: '流失', row: 4, role: 'contribution' },
      { id: 'item-4', label: '期末收入', row: 5, role: 'end' },
    ]);
    expect(projectWaterfall(result.source, result.view).ok).toBe(true);
    expectPublicContract(result);
  });

  it('keeps unit words in headers as plain text without inferring a unit', () => {
    const result = expectBuilt(buildFromText(EXCEL_WATERFALL, 'waterfall'));
    expect(result.notices.displayUnit).toBeNull();
    expect(result.notices.conversions).toEqual([]);
    expect(amounts(result.source)).toEqual([1200.5, 320, -85.5, 1435]);
  });

  it('marks user-selected middle rows as subtotals', () => {
    const text = tsv([
      ['期初', '100'],
      ['增长', '20'],
      ['小计', '120'],
      ['下降', '-30'],
      ['期末', '90'],
    ]);
    const result = expectBuilt(buildFromText(text, 'waterfall', { subtotalRows: [2] }));
    expect(result.source.items.map(item => ('kind' in item ? item.kind : null))).toEqual([
      'start',
      'contribution',
      'subtotal',
      'contribution',
      'end',
    ]);
    expect(projectWaterfall(result.source, result.view).ok).toBe(true);
    expectPublicContract(result);
  });

  it('never guesses subtotals from names', () => {
    const text = tsv([
      ['期初', '100'],
      ['小计', '0'],
      ['期末', '100'],
    ]);
    const result = expectBuilt(buildFromText(text, 'waterfall'));
    expect(result.rows.map(row => row.role)).toEqual(['start', 'contribution', 'end']);
  });

  it('rejects subtotal marks on the first or last row', () => {
    const text = tsv([
      ['期初', '100'],
      ['期末', '100'],
    ]);
    expect(expectIssues(buildFromText(text, 'waterfall', { subtotalRows: [0, 1] })).issues).toEqual(
      [
        { code: 'INVALID_ROLE', row: 1 },
        { code: 'INVALID_ROLE', row: 2 },
      ],
    );
  });

  it('lists every inconsistent anchor with an exact computed value', () => {
    const text = tsv([
      ['期初', '100'],
      ['增长', '20'],
      ['小计', '125'],
      ['下降', '-30'],
      ['期末', '100'],
    ]);
    const issues = expectIssues(buildFromText(text, 'waterfall', { subtotalRows: [2] })).issues;
    expect(issues).toEqual([
      {
        code: 'ANCHOR_MISMATCH',
        row: 3,
        column: 2,
        raw: '125',
        details: { anchor: 'subtotal', expected: '120' },
      },
      {
        code: 'ANCHOR_MISMATCH',
        row: 5,
        column: 2,
        raw: '100',
        details: { anchor: 'end', expected: '90' },
      },
    ]);
  });

  it('chains computed values so that fixing an earlier anchor fixes later ones', () => {
    const text = tsv([
      ['期初', '100'],
      ['增长', '20'],
      ['小计', '125'],
      ['下降', '-30'],
      ['期末', '90'],
    ]);
    expect(
      expectIssues(buildFromText(text, 'waterfall', { subtotalRows: [2] })).issues,
    ).toMatchObject([{ code: 'ANCHOR_MISMATCH', row: 3, details: { expected: '120' } }]);
  });

  it('computes decimal anchor values exactly so that copying them back passes', () => {
    const wrong = tsv([
      ['期初', '0'],
      ['甲', '0.1'],
      ['乙', '0.2'],
      ['小计', '0.4'],
      ['期末', '0.4'],
    ]);
    const issues = expectIssues(buildFromText(wrong, 'waterfall', { subtotalRows: [3] })).issues;
    expect(issues[0]).toMatchObject({ code: 'ANCHOR_MISMATCH', details: { expected: '0.3' } });

    const fixed = wrong.replace('小计\t0.4', '小计\t0.3').replace('期末\t0.4', '期末\t0.3');
    expectBuilt(buildFromText(fixed, 'waterfall', { subtotalRows: [3] }));
  });

  it('shows the computed value at the widest participating fraction', () => {
    const text = tsv([
      ['期初', '1.50'],
      ['甲', '2.5'],
      ['期末', '3'],
    ]);
    expect(expectIssues(buildFromText(text, 'waterfall')).issues[0]).toMatchObject({
      details: { expected: '4.00' },
    });
  });

  it('accepts a fully percent waterfall column', () => {
    const text = tsv([
      ['期初', '10%'],
      ['变化', '2.5%'],
      ['期末', '12.5%'],
    ]);
    const result = expectBuilt(buildFromText(text, 'waterfall'));
    expect(amounts(result.source)).toEqual([10, 2.5, 12.5]);
    expect(result.notices.percentColumns).toEqual([{ column: 2, label: '第 2 列' }]);
    expect(result.notices.allValueColumnsPercent).toBe(true);
  });

  it('requires exactly one value column and two rows', () => {
    const twoColumns = tsv([
      ['期初', '1', '2'],
      ['期末', '1', '2'],
    ]);
    expect(expectIssues(buildFromText(twoColumns, 'waterfall')).issues).toEqual([
      { code: 'WATERFALL_COLUMN_COUNT', column: 3, details: { actual: 2 } },
    ]);
    expect(expectIssues(buildFromText(tsv([['期初', '1']]), 'waterfall')).issues).toEqual([
      { code: 'WATERFALL_TOO_FEW_ROWS', details: { actual: 1 } },
    ]);
  });
});

describe('buildChartFromTable categorical (R3)', () => {
  it('builds a single-series schema 2.0.0 chart', () => {
    const result = expectBuilt(buildFromText(EXCEL_PERCENT, 'column'));
    expect(result.source).toEqual({
      schemaVersion: '2.0.0',
      dataKind: 'categorical',
      datasetId: 'dataset-1',
      items: [
        { id: 'item-1', label: '华东', amount: 12.5 },
        { id: 'item-2', label: '华北', amount: -3.2 },
        { id: 'item-3', label: '华南', amount: 0 },
      ],
    });
    expect(result.view.chartType).toBe('column');
    expect(result.series).toEqual([{ id: null, label: '毛利率', column: 2 }]);
    expect(result.notices.percentColumns).toEqual([{ column: 2, label: '毛利率' }]);
    expectPublicContract(result);
  });

  it('builds two series as schema 3.0.0 with header names and quoted labels', () => {
    const result = expectBuilt(buildFromText(EXCEL_TWO_SERIES, 'bar'));
    expect(result.source).toEqual({
      schemaVersion: '3.0.0',
      dataKind: 'categorical',
      datasetId: 'dataset-1',
      series: [
        { id: 'series-1', label: '2025 年' },
        { id: 'series-2', label: '2026 年' },
      ],
      items: [
        {
          id: 'item-1',
          label: '华东\n（含上海）',
          values: [
            { seriesId: 'series-1', amount: 1200 },
            { seriesId: 'series-2', amount: 1350 },
          ],
        },
        {
          id: 'item-2',
          label: '"重点"区域',
          values: [
            { seriesId: 'series-1', amount: 800 },
            { seriesId: 'series-2', amount: 760 },
          ],
        },
        {
          id: 'item-3',
          label: '华南',
          values: [
            { seriesId: 'series-1', amount: 500 },
            { seriesId: 'series-2', amount: 620 },
          ],
        },
      ],
    });
    expect(result.view).toMatchObject({ schemaVersion: '3.0.0', chartType: 'bar' });
    expectPublicContract(result);
  });

  it('builds four series from WPS text and marks dash zeros', () => {
    const result = expectBuilt(buildFromText(WPS_FOUR_SERIES, 'column'));
    expect(result.source.schemaVersion).toBe('3.0.0');
    expect(result.series.map(series => series.label)).toEqual(['Q1', 'Q2', 'Q3', 'Q4']);
    expect(result.notices.dashZeroCells).toEqual([{ row: 4, column: 3, raw: '-' }]);
    expectPublicContract(result);
  });

  it('names series 序列 1 to 序列 n without a header', () => {
    const text = tsv([
      ['A', '1', '2', '3'],
      ['B', '4', '5', '6'],
    ]);
    const result = expectBuilt(buildFromText(text, 'column', { hasHeader: false }));
    expect(result.series.map(series => series.label)).toEqual(['序列 1', '序列 2', '序列 3']);
    expect(result.rows.map(row => row.row)).toEqual([1, 2]);
  });

  it('rejects a fifth value column', () => {
    const text = tsv([
      ['项目', 'a', 'b', 'c', 'd', 'e'],
      ['A', '1', '2', '3', '4', '5'],
    ]);
    expect(expectIssues(buildFromText(text, 'column')).issues).toEqual([
      { code: 'TOO_MANY_SERIES', column: 6, columnLabel: 'e', details: { limit: 4, actual: 5 } },
    ]);
  });

  it('requires a value column and data rows', () => {
    expect(expectIssues(buildFromText('A\nB', 'column')).issues).toEqual([
      { code: 'NO_VALUE_COLUMN' },
    ]);
    expect(
      expectIssues(buildFromText(tsv([['项目', '金额']]), 'column', { hasHeader: true })).issues,
    ).toEqual([{ code: 'NO_DATA_ROWS' }]);
  });

  it('rejects more than 200 data rows', () => {
    const cells = Array.from({ length: 201 }, (_, index) => [`项目${index}`, `${index}`]);
    expect(
      expectIssues(
        buildChartFromTable({
          cells,
          chartType: 'column',
          hasHeader: false,
          identity: {},
          createId: sequentialIds(),
        }),
      ).issues,
    ).toEqual([{ code: 'TOO_MANY_ROWS', details: { limit: 200, actual: 201 } }]);
  });
});

describe('buildChartFromTable labels and duplicates (R1, R3)', () => {
  it('normalizes labels with NFC and trimming', () => {
    const text = tsv([
      ['  Café ', '1'],
      ['　华东 ', '2'],
    ]);
    const result = expectBuilt(buildFromText(text, 'column', { hasHeader: false }));
    expect(result.rows.map(row => row.label)).toEqual(['Café', '华东']);
  });

  it('lists every duplicate item position after normalization', () => {
    const text = tsv([
      ['项目', '金额'],
      ['华东', '1'],
      ['华北', '2'],
      [' 华东', '3'],
      ['Café', '4'],
      ['Café', '5'],
    ]);
    expect(expectIssues(buildFromText(text, 'column')).issues).toEqual([
      { code: 'DUPLICATE_LABEL', row: 2, column: 1, raw: '华东' },
      { code: 'DUPLICATE_LABEL', row: 4, column: 1, raw: ' 华东' },
      { code: 'DUPLICATE_LABEL', row: 5, column: 1, raw: 'Café' },
      { code: 'DUPLICATE_LABEL', row: 6, column: 1, raw: 'Café' },
    ]);
  });

  it('lists empty labels and duplicate or empty series names', () => {
    const text = tsv([
      ['项目', '收入', ' 收入', ''],
      ['', '1', '2', '3'],
      ['B', '4', '5', '6'],
    ]);
    expect(expectIssues(buildFromText(text, 'column', { hasHeader: true })).issues).toEqual([
      { code: 'EMPTY_LABEL', row: 2, column: 1 },
      { code: 'DUPLICATE_SERIES_LABEL', row: 1, column: 2, raw: '收入' },
      { code: 'DUPLICATE_SERIES_LABEL', row: 1, column: 3, raw: ' 收入' },
      { code: 'EMPTY_SERIES_LABEL', row: 1, column: 4 },
    ]);
  });
});

describe('buildChartFromTable errors (R4)', () => {
  it('reports every cell error with position, column name and raw text', () => {
    const text = tsv([
      ['项目', '收入', '成本'],
      ['A', '1,5', '#N/A'],
      ['B', '', '5M'],
    ]);
    expect(expectIssues(buildFromText(text, 'column')).issues).toEqual([
      { code: 'COMMA_DECIMAL', row: 2, column: 2, columnLabel: '收入', raw: '1,5' },
      { code: 'EMPTY_CELL', row: 3, column: 2, columnLabel: '收入', raw: '' },
      { code: 'SPREADSHEET_ERROR', row: 2, column: 3, columnLabel: '成本', raw: '#N/A' },
      { code: 'AMBIGUOUS_UNIT', row: 3, column: 3, columnLabel: '成本', raw: '5M' },
    ]);
  });

  it('caps the list at 50 issues and reports the total', () => {
    const cells = Array.from({ length: 60 }, (_, index) => [`项目${index}`, 'x']);
    const failure = expectIssues(
      buildChartFromTable({
        cells,
        chartType: 'column',
        hasHeader: false,
        identity: {},
        createId: sequentialIds(),
      }),
    );
    expect(failure.issues).toHaveLength(IMPORT_ISSUE_LIMIT);
    expect(failure.totalIssueCount).toBe(60);
  });

  it('returns no partial chart on failure', () => {
    const result = buildFromText(tsv([['A', 'x']]), 'column', { hasHeader: false });
    expect(Object.keys(result).sort()).toEqual(['issues', 'ok', 'totalIssueCount']);
  });
});

describe('buildChartFromTable percentages (R2.6)', () => {
  it('ignores neutral cells when checking percent consistency', () => {
    const text = tsv([
      ['A', '12%'],
      ['B', '0'],
      ['C', '-'],
      ['D', '0万'],
      ['E', '13%'],
    ]);
    const result = expectBuilt(buildFromText(text, 'column', { hasHeader: false }));
    expect(amounts(result.source)).toEqual([12, 0, 0, 0, 13]);
    expect(result.notices.percentColumns).toEqual([{ column: 2, label: '第 2 列' }]);
    expect(result.notices.dashZeroCells).toEqual([{ row: 3, column: 2, raw: '-' }]);
  });

  it('rejects mixed percent forms and lists the minority cells', () => {
    const text = tsv([
      ['项目', '毛利率'],
      ['A', '12%'],
      ['B', '5'],
      ['C', '13%'],
    ]);
    expect(expectIssues(buildFromText(text, 'column')).issues).toEqual([
      {
        code: 'MIXED_PERCENT',
        row: 3,
        column: 2,
        columnLabel: '毛利率',
        raw: '5',
        details: { expected: 'percent' },
      },
    ]);
  });

  it('breaks ties with the first non-neutral cell', () => {
    const text = tsv([
      ['A', '0%'],
      ['B', '5'],
      ['C', '12%'],
    ]);
    expect(expectIssues(buildFromText(text, 'column', { hasHeader: false })).issues).toEqual([
      { code: 'MIXED_PERCENT', row: 3, column: 2, raw: '12%', details: { expected: 'plain' } },
    ]);
  });

  it('builds mixed percent and plain series with a non-blocking notice', () => {
    const text = tsv([
      ['项目', '毛利率', '收入'],
      ['A', '12%', '100'],
      ['B', '8%', '80'],
    ]);
    const result = expectBuilt(buildFromText(text, 'column'));
    expect(result.notices.mixedPercentSeries).toBe(true);
    expect(result.notices.allValueColumnsPercent).toBe(false);
    expect(result.notices.percentColumns).toEqual([{ column: 2, label: '毛利率' }]);
    expect(amounts(result.source)).toEqual([12, 100, 8, 80]);
  });
});

describe('buildChartFromTable quantity units (R2.7)', () => {
  it('keeps surface numbers when every non-neutral cell has the same unit', () => {
    const result = expectBuilt(buildFromText(EXCEL_WAN, 'column'));
    expect(amounts(result.source)).toEqual([12.5, 8, 0]);
    expect(result.notices.displayUnit).toBe('万');
    expect(result.notices.conversions).toEqual([]);
  });

  it('treats K and k as the same display unit', () => {
    const result = expectBuilt(buildFromText(EXCEL_THOUSANDS_K, 'column'));
    expect(amounts(result.source)).toEqual([1250, 980]);
    expect(result.notices.displayUnit).toBe('K');
  });

  it('converts unit cells to base values when units are mixed with plain cells', () => {
    const text = tsv([
      ['项目', '收入'],
      ['A', '12.5万'],
      ['B', '8万元'],
      ['C', '5'],
      ['D', '0万'],
    ]);
    const result = expectBuilt(buildFromText(text, 'column'));
    expect(amounts(result.source)).toEqual([125000, 80000, 5, 0]);
    expect(result.notices.displayUnit).toBeNull();
    expect(result.notices.conversions).toEqual([
      {
        row: 2,
        column: 2,
        raw: '12.5万',
        unit: '万',
        exponent: 4,
        decimal: '125000',
        value: 125000,
      },
      { row: 3, column: 2, raw: '8万元', unit: '万', exponent: 4, decimal: '80000', value: 80000 },
    ]);
    expect(result.notices.convertedUnits).toEqual([{ unit: '万', exponent: 4, count: 2 }]);
  });

  it('converts when 万 and 亿 are mixed, and when 千 and K are mixed', () => {
    const wanYi = expectBuilt(
      buildFromText(
        tsv([
          ['A', '1万'],
          ['B', '2亿'],
        ]),
        'column',
        { hasHeader: false },
      ),
    );
    expect(amounts(wanYi.source)).toEqual([10000, 200000000]);
    expect(wanYi.notices.convertedUnits).toEqual([
      { unit: '万', exponent: 4, count: 1 },
      { unit: '亿', exponent: 8, count: 1 },
    ]);

    const qianK = expectBuilt(
      buildFromText(
        tsv([
          ['A', '3千'],
          ['B', '3K'],
        ]),
        'column',
        { hasHeader: false },
      ),
    );
    expect(amounts(qianK.source)).toEqual([3000, 3000]);
    expect(qianK.notices.displayUnit).toBeNull();
  });

  it('judges units across every non-percent series of the table', () => {
    const text = tsv([
      ['项目', '收入', '成本', '毛利率'],
      ['A', '10万', '6', '40%'],
      ['B', '8万', '5万', '37.5%'],
    ]);
    const result = expectBuilt(buildFromText(text, 'column'));
    expect(amounts(result.source)).toEqual([100000, 6, 40, 80000, 50000, 37.5]);
    expect(result.notices.conversions).toHaveLength(3);
  });

  it('converts exactly with decimal shifts', () => {
    const text = tsv([
      ['A', '1.1万'],
      ['B', '0.07万'],
      ['C', '12.345678亿'],
      ['D', '3.3K'],
      ['E', '1'],
    ]);
    const result = expectBuilt(buildFromText(text, 'column', { hasHeader: false }));
    expect(amounts(result.source)).toEqual([
      Number('11000'),
      Number('700'),
      Number('1234567800'),
      Number('3300'),
      1,
    ]);
  });

  it('rejects values that exceed the safe range after conversion', () => {
    const text = tsv([
      ['A', '1000000000000万'],
      ['B', '1'],
    ]);
    expect(expectIssues(buildFromText(text, 'column', { hasHeader: false })).issues).toEqual([
      {
        code: 'OUT_OF_RANGE',
        row: 1,
        column: 2,
        raw: '1000000000000万',
        details: { converted: '10000000000000000' },
      },
    ]);
  });

  it('projects converted waterfall data exactly like typed base values', () => {
    const converted = tsv([
      ['期初', '1.1万'],
      ['新增', '0.07万'],
      ['小计', '1.17万'],
      ['调整', '5'],
      ['期末', '11705'],
    ]);
    const typed = tsv([
      ['期初', '11000'],
      ['新增', '700'],
      ['小计', '11700'],
      ['调整', '5'],
      ['期末', '11705'],
    ]);
    const options = { hasHeader: false, subtotalRows: [2] } as const;
    const left = expectBuilt(buildFromText(converted, 'waterfall', options));
    const right = expectBuilt(buildFromText(typed, 'waterfall', options));
    expect(left.source).toEqual(right.source);
    expect(projectWaterfall(left.source, left.view)).toEqual(
      projectWaterfall(right.source, right.view),
    );
  });

  it('shows anchor computed values as surface numbers under a display unit', () => {
    const text = tsv([
      ['期初', '1.5万'],
      ['新增', '0.25万'],
      ['期末', '2万'],
    ]);
    expect(
      expectIssues(buildFromText(text, 'waterfall', { hasHeader: false })).issues[0],
    ).toMatchObject({ code: 'ANCHOR_MISMATCH', details: { expected: '1.75' } });
  });

  it('shows anchor computed values as base numbers after conversion', () => {
    const text = tsv([
      ['期初', '1.5万'],
      ['新增', '2500'],
      ['期末', '2万'],
    ]);
    expect(
      expectIssues(buildFromText(text, 'waterfall', { hasHeader: false })).issues[0],
    ).toMatchObject({ code: 'ANCHOR_MISMATCH', details: { expected: '17500' } });
  });
});

describe('buildChartFromTable source purity', () => {
  it('never writes currency, units or percent markers into SourceData', () => {
    for (const [text, type] of [
      [EXCEL_ACCOUNTING, 'column'],
      [EXCEL_PERCENT, 'bar'],
      [EXCEL_WAN, 'column'],
      [EXCEL_WATERFALL, 'waterfall'],
      [EXCEL_TWO_SERIES, 'column'],
    ] as const) {
      const result = expectBuilt(buildFromText(text, type));
      const serialized = JSON.stringify(result.source);
      expect(result.source).not.toHaveProperty('currency');
      expect(serialized).not.toMatch(/currency|unit|percent|metadata|¥|万|%/);
      expect(JSON.stringify(result.view)).not.toMatch(/unit|percent/);
      expect(result.config).not.toHaveProperty('appearance');
    }
  });

  it('strips accounting currency and reads accounting dashes as zero', () => {
    const result = expectBuilt(buildFromText(EXCEL_ACCOUNTING, 'column'));
    expect(amounts(result.source)).toEqual([1200, 0, -300, 0]);
    expect(result.notices.dashZeroCells).toEqual([
      { row: 3, column: 2, raw: ' ¥ -   ' },
      { row: 5, column: 2, raw: ' -   ' },
    ]);
  });

  it('accepts accounting text with spaces after the currency symbol', () => {
    const result = expectBuilt(buildFromText(EXCEL_ACCOUNTING_SPACED, 'column'));
    expect(amounts(result.source)).toEqual([1234, -1234, 1234, 0]);
    expect(result.source).not.toHaveProperty('currency');
    expect(result.notices.dashZeroCells).toEqual([{ row: 5, column: 2, raw: ' ¥ -   ' }]);
  });

  it('passes locale and appearance through the public validator', () => {
    const result = expectBuilt(
      buildFromText(EXCEL_PERCENT, 'column', {
        locale: 'zh-CN',
        appearance: { title: '毛利率' },
      }),
    );
    expect(result.config).toEqual({
      type: 'column',
      data: result.source,
      locale: 'zh-CN',
      appearance: { title: '毛利率' },
    });

    const invalid = expectIssues(
      buildFromText(EXCEL_PERCENT, 'column', { appearance: { title: '' } }),
    );
    expect(invalid.issues).toEqual([
      {
        code: 'CHART_VALIDATION_FAILED',
        details: { reason: 'INVALID_TYPE', path: '/appearance/title' },
      },
    ]);
  });
});

describe('appendUnitToTitle', () => {
  it('appends the display unit or percent marker only on request', () => {
    const wan = expectBuilt(buildFromText(EXCEL_WAN, 'column')).notices;
    expect(appendUnitToTitle('华东收入', wan)).toBe('华东收入（单位：万）');
    expect(appendUnitToTitle(undefined, wan)).toBe('单位：万');
    expect(appendUnitToTitle('  ', wan)).toBe('单位：万');

    const percent = expectBuilt(buildFromText(EXCEL_PERCENT, 'column')).notices;
    expect(appendUnitToTitle('毛利率', percent)).toBe('毛利率（%）');
    expect(appendUnitToTitle(undefined, percent)).toBe('单位：%');
  });

  it('offers nothing for converted, plain or partially percent tables', () => {
    const plain = expectBuilt(buildFromText(EXCEL_WATERFALL, 'waterfall')).notices;
    expect(appendUnitToTitle('标题', plain)).toBeNull();
    const mixed = expectBuilt(
      buildFromText(
        tsv([
          ['项目', '率', '额'],
          ['A', '1%', '2'],
        ]),
        'column',
      ),
    ).notices;
    expect(appendUnitToTitle('标题', mixed)).toBeNull();
  });
});
