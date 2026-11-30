import { describe, expect, it } from 'vitest';

import {
  collectLeafSourceIds,
  createInitialViewSpec,
  validateViewSpec,
  type CategoricalComparisonSourceData,
  type CategoricalSourceData,
  type ChartType,
  type SourceData,
  type ViewGroup,
  type ViewSpec,
  type WaterfallSourceData,
  type WaterfallSourceItemKind,
} from 'tellplot';

import { reconcileView, type ReconcileResult } from '../../src/import/reconcileView';

type WaterfallRow = readonly [id: string, kind: WaterfallSourceItemKind, amount?: number];

function waterfall(rows: readonly WaterfallRow[], datasetId = 'ds'): WaterfallSourceData {
  return {
    schemaVersion: '2.0.0',
    dataKind: 'waterfall',
    datasetId,
    items: rows.map(([id, kind, amount = 1]) => ({ id, label: id.toUpperCase(), amount, kind })),
  };
}

function categorical(
  ids: readonly string[],
  amounts: Readonly<Record<string, number>> = {},
): CategoricalSourceData {
  return {
    schemaVersion: '2.0.0',
    dataKind: 'categorical',
    datasetId: 'ds',
    items: ids.map(id => ({ id, label: id.toUpperCase(), amount: amounts[id] ?? 1 })),
  };
}

function comparison(ids: readonly string[]): CategoricalComparisonSourceData {
  return {
    schemaVersion: '3.0.0',
    dataKind: 'categorical',
    datasetId: 'ds',
    series: [
      { id: 's1', label: '2025' },
      { id: 's2', label: '2026' },
    ],
    items: ids.map(id => ({
      id,
      label: id.toUpperCase(),
      values: [
        { seriesId: 's1', amount: 1 },
        { seriesId: 's2', amount: 2 },
      ],
    })),
  };
}

function group(id: string, childIds: readonly string[]): ViewGroup {
  return { id, label: `组${id}`, childIds };
}

function viewOf(
  source: SourceData,
  fields: Partial<Omit<ViewSpec, 'schemaVersion' | 'datasetId'>> & { chartType?: ChartType },
): ViewSpec {
  const initial = createInitialViewSpec(
    source,
    fields.chartType === undefined ? undefined : { chartType: fields.chartType },
  );
  if (!initial.ok) {
    throw new Error(JSON.stringify(initial.errors));
  }
  const view = { ...initial.value, ...fields } as ViewSpec;
  const validation = validateViewSpec(view, source);
  if (!validation.ok) {
    throw new Error(`Invalid test view: ${JSON.stringify(validation.errors)}`);
  }
  return view;
}

function deepFreeze<TValue>(value: TValue): TValue {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const entry of Object.values(value)) {
      deepFreeze(entry);
    }
  }
  return value;
}

function reconcile(
  previousSource: SourceData,
  previousView: ViewSpec,
  nextSource: SourceData,
  nextChartType?: ChartType,
): ReconcileResult {
  deepFreeze(previousSource);
  deepFreeze(previousView);
  deepFreeze(nextSource);
  const result = reconcileView({
    previousSource,
    previousView,
    nextSource,
    ...(nextChartType === undefined ? {} : { nextChartType }),
  });
  expect(validateViewSpec(result.view, nextSource).ok).toBe(true);
  return result;
}

function leafOrder(view: ViewSpec): readonly string[] {
  return view.rootOrder.flatMap(nodeId => collectLeafSourceIds(view, nodeId));
}

describe('reconcileView unchanged and value-only updates', () => {
  it('keeps the whole narrative when nothing changed', () => {
    const source = categorical(['a', 'b', 'c']);
    const view = viewOf(source, {
      rootOrder: ['c', 'g1'],
      groups: { g1: group('g1', ['a', 'b']) },
      collapsedGroupIds: ['g1'],
      pinnedItemIds: ['c'],
      annotations: { g1: '重点', c: '说明' },
      emphasis: { c: 'highlight' },
      revision: 4,
    });
    const result = reconcile(source, view, categorical(['a', 'b', 'c']));
    expect(result.view).toEqual({ ...view, revision: 5 });
    expect(result.report).toEqual({
      addedItemIds: [],
      removedItemIds: [],
      roleChangedItemIds: [],
      changedItemIds: [],
      dissolvedGroups: [],
      lostAnnotationCount: 0,
      lostEmphasisCount: 0,
      lostPinnedCount: 0,
      movedAcrossSegmentItemIds: [],
      reorderedItemIds: [],
      reset: false,
      resetReason: null,
      requiresConfirmation: false,
    });
  });

  it('keeps positions, groups, annotations and emphasis when values or names change', () => {
    const source = categorical(['a', 'b', 'c']);
    const view = viewOf(source, {
      rootOrder: ['g1', 'c'],
      groups: { g1: group('g1', ['b', 'a']) },
      annotations: { a: '注' },
      emphasis: { g1: 'muted' },
    });
    const next: CategoricalSourceData = {
      ...categorical(['a', 'b', 'c'], { a: 9 }),
      items: [
        { id: 'a', label: 'A', amount: 9 },
        { id: 'b', label: '新名字', amount: 1 },
        { id: 'c', label: 'C', amount: 1 },
      ],
    };
    const result = reconcile(source, view, next);
    expect(result.view).toEqual({ ...view, revision: 1 });
    expect(result.report.changedItemIds).toEqual(['a', 'b']);
    expect(result.report.requiresConfirmation).toBe(false);
  });
});

describe('reconcileView deletions and groups (R5.2, R5.3)', () => {
  it('removes deleted items from order, groups, pins, annotations and emphasis', () => {
    const source = categorical(['a', 'b', 'c', 'd']);
    const view = viewOf(source, {
      rootOrder: ['d', 'g1'],
      groups: { g1: group('g1', ['a', 'b', 'c']) },
      pinnedItemIds: ['b', 'd'],
      annotations: { b: '删', d: '留' },
      emphasis: { b: 'highlight' },
    });
    const result = reconcile(source, view, categorical(['a', 'c', 'd']));
    expect(result.view).toMatchObject({
      rootOrder: ['d', 'g1'],
      groups: { g1: group('g1', ['a', 'c']) },
      pinnedItemIds: ['d'],
      annotations: { d: '留' },
      emphasis: {},
    });
    expect(result.report).toMatchObject({
      removedItemIds: ['b'],
      lostAnnotationCount: 1,
      lostEmphasisCount: 1,
      lostPinnedCount: 1,
      requiresConfirmation: true,
    });
  });

  it('deletes empty groups with their annotations, emphasis and collapsed state', () => {
    const source = categorical(['a', 'b', 'c']);
    const view = viewOf(source, {
      rootOrder: ['c', 'g1'],
      groups: { g1: group('g1', ['a', 'b']) },
      collapsedGroupIds: ['g1'],
      annotations: { g1: '组注释' },
      emphasis: { g1: 'highlight' },
    });
    const result = reconcile(source, view, categorical(['c']));
    expect(result.view).toMatchObject({
      rootOrder: ['c'],
      groups: {},
      collapsedGroupIds: [],
      annotations: {},
      emphasis: {},
    });
    expect(result.report.dissolvedGroups).toEqual([{ id: 'g1', label: '组g1', reason: 'empty' }]);
    expect(result.report.lostAnnotationCount).toBe(1);
  });

  it('dissolves single-member groups into the group position', () => {
    const source = categorical(['a', 'b', 'c', 'd']);
    const view = viewOf(source, {
      rootOrder: ['d', 'g1', 'c'],
      groups: { g1: group('g1', ['b', 'a']) },
      collapsedGroupIds: ['g1'],
      annotations: { g1: '组', a: '项' },
    });
    const result = reconcile(source, view, categorical(['a', 'c', 'd']));
    expect(result.view).toMatchObject({
      rootOrder: ['d', 'a', 'c'],
      groups: {},
      collapsedGroupIds: [],
      annotations: { a: '项' },
    });
    expect(result.report.dissolvedGroups).toEqual([
      { id: 'g1', label: '组g1', reason: 'singleMember' },
    ]);
  });

  it('cascades dissolution through nested groups', () => {
    const source = categorical(['a', 'b', 'c', 'd']);
    const view = viewOf(source, {
      rootOrder: ['outer', 'd'],
      groups: { outer: group('outer', ['a', 'inner']), inner: group('inner', ['b', 'c']) },
      annotations: { inner: '内' },
    });
    const result = reconcile(source, view, categorical(['a', 'b', 'd']));
    expect(result.view).toMatchObject({
      rootOrder: ['outer', 'd'],
      groups: { outer: group('outer', ['a', 'b']) },
      annotations: {},
    });
    expect(result.report.dissolvedGroups).toEqual([
      { id: 'inner', label: '组inner', reason: 'singleMember' },
    ]);
  });
});

describe('reconcileView additions (R5.4)', () => {
  it('places new items after the root node of the nearest preceding kept item', () => {
    const source = categorical(['a', 'b', 'c']);
    const view = viewOf(source, {
      rootOrder: ['c', 'g1'],
      groups: { g1: group('g1', ['a', 'b']) },
    });
    const result = reconcile(source, view, categorical(['n0', 'a', 'n1', 'n2', 'b', 'c', 'n3']));
    expect(result.view.rootOrder).toEqual(['n0', 'c', 'n3', 'g1', 'n1', 'n2']);
    expect(result.view.groups).toEqual({ g1: group('g1', ['a', 'b']) });
    expect(result.report.addedItemIds).toEqual(['n0', 'n1', 'n2', 'n3']);
    expect(result.report.requiresConfirmation).toBe(false);
  });

  it('places new waterfall items at the front of their segment without a preceding kept item', () => {
    const source = waterfall([
      ['s', 'start'],
      ['a', 'contribution'],
      ['t', 'subtotal'],
      ['b', 'contribution'],
      ['e', 'end'],
    ]);
    const view = viewOf(source, { rootOrder: ['a', 'b'] });
    const next = waterfall([
      ['s', 'start'],
      ['a', 'contribution'],
      ['t', 'subtotal'],
      ['n1', 'contribution'],
      ['b', 'contribution'],
      ['n2', 'contribution'],
      ['e', 'end'],
    ]);
    const result = reconcile(source, view, next);
    expect(result.view.rootOrder).toEqual(['a', 'n1', 'b', 'n2']);
  });
});

describe('reconcileView waterfall segments (R5.5)', () => {
  const source = waterfall([
    ['s', 'start'],
    ['a', 'contribution'],
    ['b', 'contribution'],
    ['t', 'subtotal'],
    ['c', 'contribution'],
    ['d', 'contribution'],
    ['e', 'end'],
  ]);

  it('re-sorts contributions into their new segment and keeps user order within a segment', () => {
    const view = viewOf(source, {
      rootOrder: ['b', 'a', 'g1'],
      groups: { g1: group('g1', ['d', 'c']) },
      annotations: { t: '小计说明', s: '起点' },
    });
    const next = waterfall([
      ['s', 'start'],
      ['a', 'contribution'],
      ['t', 'subtotal'],
      ['b', 'contribution'],
      ['c', 'contribution'],
      ['d', 'contribution'],
      ['e', 'end'],
    ]);
    const result = reconcile(source, view, next);
    expect(result.view.rootOrder).toEqual(['a', 'b', 'g1']);
    expect(result.view.annotations).toEqual({ t: '小计说明', s: '起点' });
    expect(result.report.movedAcrossSegmentItemIds).toEqual(['b']);
    expect(result.report.reorderedItemIds).toEqual(['b', 'a']);
    expect(result.report.requiresConfirmation).toBe(true);
  });

  it('dissolves groups that would cross an anchor', () => {
    const view = viewOf(source, {
      rootOrder: ['g1', 'c', 'd'],
      groups: { g1: group('g1', ['b', 'a']) },
      annotations: { g1: '组' },
      emphasis: { g1: 'highlight' },
    });
    const next = waterfall([
      ['s', 'start'],
      ['a', 'contribution'],
      ['t2', 'subtotal'],
      ['b', 'contribution'],
      ['t', 'subtotal'],
      ['c', 'contribution'],
      ['d', 'contribution'],
      ['e', 'end'],
    ]);
    const result = reconcile(source, view, next);
    expect(result.view.rootOrder).toEqual(['a', 'b', 'c', 'd']);
    expect(result.view.groups).toEqual({});
    expect(result.report.dissolvedGroups).toEqual([
      { id: 'g1', label: '组g1', reason: 'crossesAnchor' },
    ]);
    expect(result.report).toMatchObject({ lostAnnotationCount: 1, lostEmphasisCount: 1 });
    expect(result.report.movedAcrossSegmentItemIds).toEqual([]);
  });

  it('treats contribution and anchor role swaps as delete plus add', () => {
    const view = viewOf(source, {
      rootOrder: ['b', 'a', 'c', 'd'],
      annotations: { b: '贡献注释', t: '小计注释' },
      emphasis: { t: 'highlight' },
      pinnedItemIds: ['b'],
    });
    const next = waterfall([
      ['s', 'start'],
      ['a', 'contribution'],
      ['b', 'subtotal'],
      ['t', 'contribution'],
      ['c', 'contribution'],
      ['d', 'contribution'],
      ['e', 'end'],
    ]);
    const result = reconcile(source, view, next);
    expect(result.view.rootOrder).toEqual(['a', 't', 'c', 'd']);
    expect(result.view.annotations).toEqual({});
    expect(result.view.emphasis).toEqual({});
    expect(result.view.pinnedItemIds).toEqual([]);
    expect(result.report).toMatchObject({
      roleChangedItemIds: ['b', 't'],
      removedItemIds: ['b', 't'],
      addedItemIds: ['b', 't'],
      lostAnnotationCount: 2,
      lostEmphasisCount: 1,
      lostPinnedCount: 1,
    });
  });

  it('keeps annotations on anchors that stay anchors', () => {
    const view = viewOf(source, { annotations: { s: '起', e: '终' } });
    const next = waterfall([
      ['s', 'start'],
      ['a', 'contribution'],
      ['b', 'contribution'],
      ['c', 'contribution'],
      ['d', 'contribution'],
      ['e', 'end'],
    ]);
    const result = reconcile(source, view, next);
    expect(result.view.annotations).toEqual({ s: '起', e: '终' });
    expect(result.report.removedItemIds).toEqual(['t']);
  });
});

describe('reconcileView schema and family switches (R5.7)', () => {
  it('migrates the narrative from single-series to multi-series', () => {
    const source = categorical(['a', 'b', 'c']);
    const view = viewOf(source, {
      chartType: 'bar',
      rootOrder: ['c', 'g1'],
      groups: { g1: group('g1', ['a', 'b']) },
      annotations: { g1: '组' },
    });
    const result = reconcile(source, view, comparison(['a', 'b', 'c']));
    expect(result.view).toEqual({ ...view, schemaVersion: '3.0.0', revision: 1 });
    expect(result.report.reset).toBe(false);
  });

  it('migrates the narrative from multi-series to single-series', () => {
    const source = comparison(['a', 'b', 'c']);
    const view = viewOf(source, {
      rootOrder: ['g1', 'c'],
      groups: { g1: group('g1', ['b', 'a']) },
      emphasis: { c: 'muted' },
    });
    const result = reconcile(source, view, categorical(['a', 'b', 'c']));
    expect(result.view).toEqual({ ...view, schemaVersion: '2.0.0', revision: 1 });
  });

  it('keeps the categorical chart type unless a new one is requested', () => {
    const source = categorical(['a', 'b']);
    const view = viewOf(source, { chartType: 'bar' });
    expect(reconcile(source, view, categorical(['a', 'b'])).view.chartType).toBe('bar');
    expect(reconcile(source, view, categorical(['a', 'b']), 'column').view.chartType).toBe(
      'column',
    );
    expect(reconcile(source, view, categorical(['a', 'b']), 'waterfall').view.chartType).toBe(
      'bar',
    );
  });

  it('resets the view when switching between waterfall and categorical', () => {
    const source = waterfall([
      ['s', 'start'],
      ['a', 'contribution'],
      ['b', 'contribution'],
      ['e', 'end'],
    ]);
    const view = viewOf(source, {
      rootOrder: ['g1'],
      groups: { g1: group('g1', ['a', 'b']) },
      annotations: { g1: '组', s: '起' },
      emphasis: { a: 'highlight' },
      pinnedItemIds: ['b'],
    });
    const next = categorical(['s', 'a', 'b', 'e']);
    const result = reconcile(source, view, next, 'bar');
    expect(result.view).toEqual(
      (createInitialViewSpec(next, { chartType: 'bar' }) as { value: ViewSpec }).value,
    );
    expect(result.report).toMatchObject({
      reset: true,
      resetReason: 'chartFamilyChanged',
      dissolvedGroups: [{ id: 'g1', label: '组g1', reason: 'reset' }],
      lostAnnotationCount: 2,
      lostEmphasisCount: 1,
      lostPinnedCount: 1,
      requiresConfirmation: true,
    });
  });

  it('resets the view when the dataset changes', () => {
    const source = categorical(['a']);
    const next = { ...categorical(['a']), datasetId: 'other' };
    const result = reconcile(source, viewOf(source, {}), next);
    expect(result.report).toMatchObject({ reset: true, resetReason: 'datasetChanged' });
    expect(result.view.datasetId).toBe('other');
  });
});

describe('reconcileView validation fallback (R5.8)', () => {
  it('resets to the initial view when the reconciled view does not validate', () => {
    const source = categorical(['a', 'b']);
    const view = viewOf(source, {
      rootOrder: ['g1'],
      groups: { g1: group('g1', ['a', 'b']) },
    });
    const next = categorical(['a', 'b', 'g1']);
    const result = reconcile(source, view, next);
    expect(result.view).toEqual((createInitialViewSpec(next) as { value: ViewSpec }).value);
    expect(result.report).toMatchObject({
      reset: true,
      resetReason: 'invalidResult',
      requiresConfirmation: true,
    });
  });
});

describe('reconcileView invariants', () => {
  function random(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle<TValue>(values: readonly TValue[], next: () => number): TValue[] {
    const copy = [...values];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const target = Math.floor(next() * (index + 1));
      [copy[index], copy[target]] = [copy[target] as TValue, copy[index] as TValue];
    }
    return copy;
  }

  interface Scenario {
    readonly previousSource: SourceData;
    readonly previousView: ViewSpec;
    readonly nextSource: SourceData;
  }

  function segmentsOf(source: SourceData): Map<string, number> {
    const segments = new Map<string, number>();
    let segment = 0;
    for (const item of source.items) {
      if (!('kind' in item)) {
        segments.set(item.id, 0);
      } else if (item.kind === 'contribution') {
        segments.set(item.id, segment);
      } else if (item.kind === 'subtotal') {
        segment += 1;
      }
    }
    return segments;
  }

  function randomSource(
    ids: readonly string[],
    isWaterfall: boolean,
    next: () => number,
  ): SourceData {
    if (!isWaterfall) {
      return categorical(ids);
    }
    return waterfall(
      ids.map((id, index): WaterfallRow => {
        if (index === 0) {
          return [id, 'start'];
        }
        if (index === ids.length - 1) {
          return [id, 'end'];
        }
        return [id, next() < 0.2 ? 'subtotal' : 'contribution'];
      }),
    );
  }

  function randomView(source: SourceData, next: () => number): ViewSpec {
    const segments = segmentsOf(source);
    const bySegment = new Map<number, string[]>();
    for (const [id, segment] of segments) {
      bySegment.set(segment, [...(bySegment.get(segment) ?? []), id]);
    }
    const groups: Record<string, ViewGroup> = {};
    const rootOrder: string[] = [];
    let groupCount = 0;
    for (const segment of [...bySegment.keys()].sort((left, right) => left - right)) {
      const nodes: string[] = [];
      const members = shuffle(bySegment.get(segment) ?? [], next);
      for (let index = 0; index < members.length;) {
        const size = next() < 0.35 ? 2 + Math.floor(next() * 2) : 1;
        const chunk = members.slice(index, index + size);
        index += chunk.length;
        if (chunk.length >= 2) {
          groupCount += 1;
          const id = `g${groupCount}`;
          groups[id] = group(id, chunk);
          nodes.push(id);
        } else {
          nodes.push(...chunk);
        }
      }
      if (nodes.length >= 3 && next() < 0.3) {
        groupCount += 1;
        const id = `g${groupCount}`;
        groups[id] = group(id, nodes.splice(0, 2));
        nodes.unshift(id);
      }
      rootOrder.push(...nodes);
    }
    const nodeIds = [...source.items.map(item => item.id), ...Object.keys(groups)];
    const annotations: Record<string, string> = {};
    const emphasis: Record<string, 'highlight' | 'muted'> = {};
    for (const id of nodeIds) {
      if (next() < 0.3) {
        annotations[id] = `注${id}`;
      }
      if (next() < 0.2) {
        emphasis[id] = next() < 0.5 ? 'highlight' : 'muted';
      }
    }
    return viewOf(source, {
      rootOrder,
      groups,
      collapsedGroupIds: Object.keys(groups).filter(() => next() < 0.3),
      pinnedItemIds: [...segments.keys()].filter(() => next() < 0.2),
      annotations,
      emphasis,
    });
  }

  function scenario(seed: number): Scenario {
    const next = random(seed);
    const isWaterfall = next() < 0.6;
    const count = 3 + Math.floor(next() * 10);
    const ids = Array.from({ length: count }, (_, index) => `i${index}`);
    const previousSource = randomSource(ids, isWaterfall, next);
    const previousView = randomView(previousSource, next);
    const survivors = ids.filter(() => next() < 0.75);
    const additions = Array.from({ length: Math.floor(next() * 4) }, (_, index) => `n${index}`);
    const nextIds =
      next() < 0.5 ? shuffle([...survivors, ...additions], next) : [...survivors, ...additions];
    const nextSource = randomSource(
      nextIds.length >= 2 ? nextIds : [...nextIds, 'x0', 'x1'],
      isWaterfall,
      next,
    );
    return { previousSource, previousView, nextSource };
  }

  it('holds on 400 random re-imports', () => {
    for (let seed = 1; seed <= 400; seed += 1) {
      const { previousSource, previousView, nextSource } = scenario(seed);
      const before = JSON.stringify([previousSource, previousView, nextSource]);
      const result = reconcile(previousSource, previousView, nextSource);
      expect(JSON.stringify([previousSource, previousView, nextSource])).toBe(before);
      // Same family and dataset: reconciliation itself must always yield a valid view.
      expect(result.report.reset).toBe(false);

      const view = result.view;
      const nextSegments = segmentsOf(nextSource);
      const leaves = leafOrder(view);
      expect([...leaves].sort()).toEqual([...nextSegments.keys()].sort());
      expect(new Set(leaves).size).toBe(leaves.length);
      for (const groupValue of Object.values(view.groups)) {
        expect(groupValue.childIds.length).toBeGreaterThanOrEqual(2);
      }

      const previousIds = new Set(previousSource.items.map(item => item.id));
      const nextIds = new Set(nextSource.items.map(item => item.id));
      const roleChanged = new Set(result.report.roleChangedItemIds);
      const previousNarrative = segmentsOf(previousSource);
      expect([...roleChanged].sort()).toEqual(
        [...previousIds]
          .filter(id => nextIds.has(id) && previousNarrative.has(id) !== nextSegments.has(id))
          .sort(),
      );
      expect([...result.report.removedItemIds].sort()).toEqual(
        [...previousIds].filter(id => !nextIds.has(id) || roleChanged.has(id)).sort(),
      );
      expect([...result.report.addedItemIds].sort()).toEqual(
        [...nextIds].filter(id => !previousIds.has(id) || roleChanged.has(id)).sort(),
      );

      if (!result.report.reset) {
        const previousSegments = segmentsOf(previousSource);
        const kept = leafOrder(previousView).filter(
          id => nextSegments.has(id) && previousSegments.has(id),
        );
        for (const segment of new Set(nextSegments.values())) {
          const expected = kept.filter(id => nextSegments.get(id) === segment);
          const actual = leaves.filter(id => expected.includes(id));
          expect(actual).toEqual(expected);
        }
      }
    }
  });
});
