import { describe, expect, it } from 'vitest';

import { validateChartConfig, type SourceData } from 'tellplot';

import { parseTableText } from '../../src/import/tableText';
import {
  amountText,
  buildTable,
  deleteRow,
  insertRowAfter,
  setCell,
  setHasHeader,
  tableFromBuild,
  tableFromPaste,
  tableFromSource,
  toggleSubtotal,
} from '../../src/workbench/panelTable';
import { expectBuilt, expectIssues, sequentialIds, tsv } from '../import/importTestUtils';

const waterfallText = tsv([
  ['项目', '金额'],
  ['期初', '100'],
  ['销量', '30'],
  ['成本', '-10'],
  ['期末', '120'],
]);

function pasted(text: string, chartType: 'waterfall' | 'bar' | 'column' = 'waterfall') {
  return tableFromPaste(parseTableText(text).cells, chartType, null);
}

describe('panel table', () => {
  it('builds a new chart from a paste and then holds the built identities', () => {
    const table = pasted(waterfallText);
    expect(table.hasHeader).toBe(true);
    const built = expectBuilt(buildTable(table, { createId: sequentialIds() }));
    const held = tableFromBuild(table, built);
    expect(held.rowIds).toEqual(built.rows.map(row => row.id));
    expect(held.datasetId).toBe(built.source.datasetId);
    expect(held.previous).toBeUndefined();
  });

  it('keeps row identity when a cell is edited, including a rename (spec R5.1)', () => {
    const table = pasted(waterfallText);
    const first = expectBuilt(buildTable(table, { createId: sequentialIds() }));
    const held = tableFromBuild(table, first);
    const renamed = setCell(setCell(held, 2, 0, '销量增长'), 2, 1, '40');
    const fixedEnd = setCell(renamed, 4, 1, '130');
    const second = expectBuilt(buildTable(fixedEnd, { createId: sequentialIds('x-') }));
    expect(second.source.datasetId).toBe(first.source.datasetId);
    expect(second.rows.map(row => row.id)).toEqual(first.rows.map(row => row.id));
    expect(second.source.items[1]).toMatchObject({ label: '销量增长', amount: 40 });
  });

  it('produces new SourceData only: the previous source object is not mutated', () => {
    const table = pasted(waterfallText);
    const first = expectBuilt(buildTable(table, { createId: sequentialIds() }));
    const before = JSON.stringify(first.source);
    const edited = setCell(tableFromBuild(table, first), 1, 1, '90');
    buildTable(setCell(edited, 4, 1, '110'), { createId: sequentialIds() });
    expect(JSON.stringify(first.source)).toBe(before);
  });

  it('inserts and deletes rows while keeping other identities and subtotal marks aligned', () => {
    const table = pasted(
      tsv([
        ['项目', '金额'],
        ['期初', '100'],
        ['销量', '30'],
        ['小计', '130'],
        ['成本', '-10'],
        ['期末', '120'],
      ]),
    );
    const marked = toggleSubtotal(table, 2);
    const built = expectBuilt(buildTable(marked, { createId: sequentialIds() }));
    expect(built.rows[2]?.role).toBe('subtotal');
    const held = tableFromBuild(marked, built);

    const inserted = insertRowAfter(held, 0);
    expect(inserted.cells).toHaveLength(7);
    expect(inserted.rowIds[1]).toBeUndefined();
    expect(inserted.subtotalRows).toEqual([3]);
    const blocked = expectIssues(buildTable(inserted, { createId: sequentialIds() }));
    expect(blocked.issues.map(issue => issue.code)).toContain('EMPTY_LABEL');

    const deleted = deleteRow(held, 1);
    expect(deleted.rowIds).toEqual([
      held.rowIds[0],
      held.rowIds[2],
      held.rowIds[3],
      held.rowIds[4],
    ]);
    expect(deleted.subtotalRows).toEqual([1]);
  });

  it('reports anchor mismatches instead of rewriting values', () => {
    const table = setCell(pasted(waterfallText), 4, 1, '999');
    const failed = expectIssues(buildTable(table, { createId: sequentialIds() }));
    expect(failed.issues[0]).toMatchObject({ code: 'ANCHOR_MISMATCH', row: 5 });
  });

  it('switching the header row shifts row identities with the rows', () => {
    const table = pasted(
      tsv([
        ['A', '1'],
        ['B', '2'],
      ]),
      'column',
    );
    expect(table.hasHeader).toBe(false);
    const withHeader = setHasHeader({ ...table, rowIds: ['a', 'b'] }, true);
    expect(withHeader.rowIds).toEqual(['b']);
    expect(setHasHeader(withHeader, false).rowIds).toEqual([undefined, 'b']);
  });

  it('shows an existing chart and rebuilds it with identical identifiers', () => {
    const source: SourceData = {
      schemaVersion: '3.0.0',
      dataKind: 'categorical',
      datasetId: 'ds',
      series: [
        { id: 's1', label: '实际' },
        { id: 's2', label: '预算' },
      ],
      items: [
        {
          id: 'a',
          label: '华东',
          values: [
            { seriesId: 's1', amount: 1.5 },
            { seriesId: 's2', amount: -2 },
          ],
        },
        {
          id: 'b',
          label: '华南',
          values: [
            { seriesId: 's1', amount: 3 },
            { seriesId: 's2', amount: 4 },
          ],
        },
      ],
    };
    const table = tableFromSource(source, 'column');
    expect(table.cells[0]).toEqual(['项目', '实际', '预算']);
    const built = expectBuilt(buildTable(table, { createId: sequentialIds() }));
    expect(built.source).toEqual(source);
    expect(validateChartConfig(built.config).ok).toBe(true);
  });

  it('writes amounts without exponent notation', () => {
    expect(amountText(1e21)).toBe('1000000000000000000000');
    expect(amountText(-0.5)).toBe('-0.5');
  });
});
