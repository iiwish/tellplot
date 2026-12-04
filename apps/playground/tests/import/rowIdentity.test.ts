import { describe, expect, it } from 'vitest';

import type { SourceData, ViewSpec } from 'tellplot';

import {
  assignIds,
  createIdAllocator,
  createRandomIdFactory,
  identityFromChart,
  inheritSubtotalRows,
  normalizeLabel,
} from '../../src/import/rowIdentity';
import { buildFromText, expectBuilt, sequentialIds, tsv } from './importTestUtils';

const comparisonSource: SourceData = {
  schemaVersion: '3.0.0',
  dataKind: 'categorical',
  datasetId: 'dataset-a',
  series: [
    { id: 'series-x', label: '2025' },
    { id: 'series-y', label: '2026' },
  ],
  items: [
    {
      id: 'item-east',
      label: '华东',
      values: [
        { seriesId: 'series-x', amount: 1 },
        { seriesId: 'series-y', amount: 2 },
      ],
    },
    {
      id: 'item-west',
      label: '华西',
      values: [
        { seriesId: 'series-x', amount: 3 },
        { seriesId: 'series-y', amount: 4 },
      ],
    },
  ],
};

const comparisonView: ViewSpec = {
  schemaVersion: '3.0.0',
  chartType: 'column',
  datasetId: 'dataset-a',
  revision: 3,
  rootOrder: ['group-1'],
  groups: { 'group-1': { id: 'group-1', label: '西部', childIds: ['item-east', 'item-west'] } },
  collapsedGroupIds: [],
  pinnedItemIds: [],
  annotations: {},
  emphasis: {},
};

describe('normalizeLabel', () => {
  it('applies NFC and trims every kind of surrounding space', () => {
    expect(normalizeLabel(' Café　')).toBe('Café');
    expect(normalizeLabel(' 华东\t')).toBe('华东');
  });
});

describe('createIdAllocator', () => {
  it('skips reserved and already used identifiers', () => {
    const allocator = createIdAllocator(sequentialIds(), ['item-1', 'item-3']);
    expect(allocator.allocate('item')).toBe('item-2');
    expect(allocator.allocate('item')).toBe('item-4');
    expect(allocator.claim('item-4')).toBe(false);
    expect(allocator.claim('custom')).toBe(true);
    expect(allocator.claim('custom')).toBe(false);
  });

  it('fails loudly when the factory keeps colliding', () => {
    const allocator = createIdAllocator(() => 'same', ['same']);
    expect(() => allocator.allocate('item')).toThrow(Error);
  });

  it('creates prefixed random identifiers', () => {
    const factory = createRandomIdFactory();
    expect(factory('item')).toMatch(/^item-[0-9a-f-]{36}$/);
    expect(factory('series')).toMatch(/^series-/);
    expect(factory('dataset')).not.toBe(factory('dataset'));
  });
});

describe('assignIds (R5.1)', () => {
  it('prefers explicit panel identifiers, then name matches, then new identifiers', () => {
    const allocator = createIdAllocator(sequentialIds(), ['item-old', 'item-gone']);
    expect(
      assignIds({
        labels: ['保留', '改名', '新增', '华东'],
        explicitIds: [undefined, 'item-old', undefined, undefined],
        previous: [
          { id: 'item-keep', label: '保留' },
          { id: 'item-east', label: ' 华东 ' },
          { id: 'item-gone', label: '新增X' },
        ],
        kind: 'item',
        allocator,
      }),
    ).toEqual(['item-keep', 'item-old', 'item-1', 'item-east']);
  });

  it('never reuses a removed row identifier for a new row', () => {
    const allocator = createIdAllocator(() => 'item-gone', ['item-gone']);
    expect(() =>
      assignIds({
        labels: ['全新'],
        previous: [{ id: 'item-gone', label: '旧' }],
        kind: 'item',
        allocator,
      }),
    ).toThrow(Error);
  });

  it('matches each previous identifier at most once', () => {
    const allocator = createIdAllocator(sequentialIds(), []);
    expect(
      assignIds({
        labels: ['A', 'B'],
        explicitIds: ['item-a', 'item-a'],
        previous: [],
        kind: 'item',
        allocator,
      }),
    ).toEqual(['item-a', 'item-1']);
  });
});

describe('identityFromChart', () => {
  it('collects items, series, dataset and reserved group identifiers', () => {
    expect(identityFromChart(comparisonSource, comparisonView)).toEqual({
      datasetId: 'dataset-a',
      previous: {
        items: [
          { id: 'item-east', label: '华东' },
          { id: 'item-west', label: '华西' },
        ],
        series: [
          { id: 'series-x', label: '2025' },
          { id: 'series-y', label: '2026' },
        ],
        reservedIds: ['item-east', 'item-west', 'series-x', 'series-y', 'group-1'],
      },
    });
  });
});

describe('buildChartFromTable identity', () => {
  it('keeps item, series and dataset identifiers on re-paste by normalized name', () => {
    const text = tsv([
      ['地区', ' 2026', '2025', '2027'],
      ['华西', '1', '2', '3'],
      ['华南', '4', '5', '6'],
      ['华东 ', '7', '8', '9'],
    ]);
    const result = expectBuilt(
      buildFromText(text, 'column', {
        // Year headers parse as numbers, so the user switches the header toggle on.
        hasHeader: true,
        identity: identityFromChart(comparisonSource, comparisonView),
        createId: sequentialIds('n'),
      }),
    );
    expect(result.source.datasetId).toBe('dataset-a');
    expect(result.rows.map(row => row.id)).toEqual(['item-west', 'nitem-1', 'item-east']);
    expect(result.series.map(series => series.id)).toEqual(['series-y', 'series-x', 'nseries-1']);
  });

  it('never allocates a new identifier equal to an existing group identifier', () => {
    const factory = (): (() => string) => {
      const queue = ['group-1', 'item-east', 'fresh'];
      return () => queue.shift() ?? 'exhausted';
    };
    const result = expectBuilt(
      buildFromText(tsv([['新地区', '1']]), 'column', {
        hasHeader: false,
        identity: identityFromChart(comparisonSource, comparisonView),
        createId: factory(),
      }),
    );
    expect(result.rows.map(row => row.id)).toEqual(['fresh']);
  });

  it('keeps panel-held row identifiers through renames', () => {
    const result = expectBuilt(
      buildFromText(
        tsv([
          ['新名字', '1'],
          ['B', '2'],
        ]),
        'column',
        {
          hasHeader: false,
          identity: { datasetId: 'dataset-a', rowIds: ['item-east', undefined] },
        },
      ),
    );
    expect(result.rows.map(row => row.id)).toEqual(['item-east', 'item-1']);
    expect(result.source.datasetId).toBe('dataset-a');
  });
});

describe('inheritSubtotalRows', () => {
  it('maps previous subtotal names onto middle rows of the new table', () => {
    const previous = expectBuilt(
      buildFromText(
        tsv([
          ['期初', '100'],
          ['增长', '20'],
          ['小计', '120'],
          ['期末', '120'],
        ]),
        'waterfall',
        { subtotalRows: [2] },
      ),
    ).source;
    expect(inheritSubtotalRows(['期初', '新增', '增长', ' 小计', '期末'], previous)).toEqual([3]);
    expect(inheritSubtotalRows(['小计', '期末'], previous)).toEqual([]);
    expect(inheritSubtotalRows(['期初', '小计'], previous)).toEqual([]);
    expect(inheritSubtotalRows(['A', '小计', 'B'], comparisonSource)).toEqual([]);
  });
});
