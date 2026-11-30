import {
  createInitialViewSpec,
  sourceDataKind,
  validateViewSpec,
  type ChartType,
  type Emphasis,
  type SourceData,
  type SourceDataItem,
  type ViewGroup,
  type ViewSpec,
} from 'tellplot';

export interface ReconcileInput {
  readonly previousSource: SourceData;
  readonly previousView: ViewSpec;
  /** New data after a data-panel edit or a re-paste; must pass `validateSourceData`. */
  readonly nextSource: SourceData;
  /** Bar/column choice for categorical data; ignored when incompatible with the data family. */
  readonly nextChartType?: ChartType;
}

export type DissolveReason = 'empty' | 'singleMember' | 'crossesAnchor' | 'reset';

export interface DissolvedGroup {
  readonly id: string;
  readonly label: string;
  readonly reason: DissolveReason;
}

export type ResetReason = 'chartFamilyChanged' | 'datasetChanged' | 'invalidResult';

/** What a data update does to the narrative view (spec R5.9). */
export interface ReconcileReport {
  /** New in the data, in new data order (role swaps included). */
  readonly addedItemIds: readonly string[];
  /** Gone from the data, in previous data order (role swaps included). */
  readonly removedItemIds: readonly string[];
  /** Same identifier switched between contribution and anchor; treated as delete plus add. */
  readonly roleChangedItemIds: readonly string[];
  /** Same identifier with a changed name, amount, series values or anchor kind. */
  readonly changedItemIds: readonly string[];
  readonly dissolvedGroups: readonly DissolvedGroup[];
  readonly lostAnnotationCount: number;
  readonly lostEmphasisCount: number;
  readonly lostPinnedCount: number;
  /** Kept contributions now on the other side of a subtotal that exists in both versions. */
  readonly movedAcrossSegmentItemIds: readonly string[];
  /** Kept items whose view order had to change to respect the new segments. */
  readonly reorderedItemIds: readonly string[];
  readonly reset: boolean;
  readonly resetReason: ResetReason | null;
  /** True unless the update only adds items or changes values and names. */
  readonly requiresConfirmation: boolean;
}

export interface ReconcileResult {
  readonly view: ViewSpec;
  readonly report: ReconcileReport;
}

interface SourceIndex {
  readonly ids: readonly string[];
  readonly itemById: ReadonlyMap<string, SourceDataItem>;
  readonly indexById: ReadonlyMap<string, number>;
  /** Narrative items (all categorical items, waterfall contributions) and their segment. */
  readonly segmentById: ReadonlyMap<string, number>;
  readonly narrativeIds: readonly string[];
  readonly subtotalIds: ReadonlySet<string>;
}

function indexSource(source: SourceData): SourceIndex {
  const itemById = new Map<string, SourceDataItem>();
  const indexById = new Map<string, number>();
  const segmentById = new Map<string, number>();
  const narrativeIds: string[] = [];
  const subtotalIds = new Set<string>();
  let segment = 0;
  source.items.forEach((item, index) => {
    itemById.set(item.id, item);
    indexById.set(item.id, index);
    if (!('kind' in item) || item.kind === 'contribution') {
      segmentById.set(item.id, segment);
      narrativeIds.push(item.id);
    } else if (item.kind === 'subtotal') {
      subtotalIds.add(item.id);
      segment += 1;
    }
  });
  return {
    ids: source.items.map(item => item.id),
    itemById,
    indexById,
    segmentById,
    narrativeIds,
    subtotalIds,
  };
}

function itemSignature(item: SourceDataItem): string {
  const kind = 'kind' in item ? item.kind : null;
  const amount = 'amount' in item ? item.amount : null;
  const values = 'values' in item ? item.values.map(value => [value.seriesId, value.amount]) : null;
  return JSON.stringify([item.label, kind, amount, values]);
}

function ownGroup(view: ViewSpec, id: string): ViewGroup | undefined {
  return Object.hasOwn(view.groups, id) ? view.groups[id] : undefined;
}

function resolveChartType(next: SourceData, input: ReconcileInput): ChartType {
  if (sourceDataKind(next) === 'waterfall') {
    return 'waterfall';
  }
  const requested = input.nextChartType;
  if (requested === 'bar' || requested === 'column') {
    return requested;
  }
  const previous = input.previousView.chartType;
  return previous === 'bar' || previous === 'column' ? previous : 'column';
}

function initialView(source: SourceData, chartType: ChartType): ViewSpec {
  const result = createInitialViewSpec(source, { chartType });
  if (!result.ok) {
    throw new TypeError('reconcileView requires a valid nextSource.');
  }
  return result.value;
}

function assembleView(
  next: SourceData,
  chartType: ChartType,
  fields: Omit<ViewSpec, 'schemaVersion' | 'chartType' | 'datasetId'>,
): ViewSpec {
  const narrative = { ...fields, datasetId: next.datasetId };
  if (next.schemaVersion === '1.0.0') {
    return { ...narrative, schemaVersion: '1.0.0', chartType: 'waterfall' };
  }
  if (next.schemaVersion === '3.0.0') {
    return {
      ...narrative,
      schemaVersion: '3.0.0',
      chartType: chartType === 'bar' ? 'bar' : 'column',
    };
  }
  return { ...narrative, schemaVersion: '2.0.0', chartType };
}

/**
 * Reconciles an existing narrative view onto new source data (spec R5.2 to R5.9). Identity is the
 * item identifier; inputs are never mutated; the result always passes `validateViewSpec`, falling
 * back to `createInitialViewSpec` with `reset: true` when reconciliation cannot produce a valid view.
 */
export function reconcileView(input: ReconcileInput): ReconcileResult {
  const { previousSource, previousView, nextSource } = input;
  const previous = indexSource(previousSource);
  const next = indexSource(nextSource);
  const chartType = resolveChartType(nextSource, input);

  const inBoth = previous.ids.filter(id => next.itemById.has(id));
  const roleChanged = new Set(
    inBoth.filter(id => previous.segmentById.has(id) !== next.segmentById.has(id)),
  );
  const removedItemIds = previous.ids.filter(id => !next.itemById.has(id) || roleChanged.has(id));
  const addedItemIds = next.ids.filter(id => !previous.itemById.has(id) || roleChanged.has(id));
  const changedItemIds = inBoth.filter(
    id =>
      !roleChanged.has(id) &&
      itemSignature(previous.itemById.get(id) as SourceDataItem) !==
        itemSignature(next.itemById.get(id) as SourceDataItem),
  );
  const dataDiff = {
    addedItemIds,
    removedItemIds,
    roleChangedItemIds: previous.ids.filter(id => roleChanged.has(id)),
    changedItemIds,
  };

  const resetResult = (reason: ResetReason): ReconcileResult => ({
    view: initialView(nextSource, chartType),
    report: {
      ...dataDiff,
      dissolvedGroups: Object.values(previousView.groups).map(entry => ({
        id: entry.id,
        label: entry.label,
        reason: 'reset' as const,
      })),
      lostAnnotationCount: Object.keys(previousView.annotations).length,
      lostEmphasisCount: Object.keys(previousView.emphasis).length,
      lostPinnedCount: previousView.pinnedItemIds.length,
      movedAcrossSegmentItemIds: [],
      reorderedItemIds: [],
      reset: true,
      resetReason: reason,
      requiresConfirmation: true,
    },
  });

  if (sourceDataKind(previousSource) !== sourceDataKind(nextSource)) {
    return resetResult('chartFamilyChanged');
  }
  if (previousSource.datasetId !== nextSource.datasetId) {
    return resetResult('datasetChanged');
  }

  const isKept = (id: string): boolean => previous.segmentById.has(id) && next.segmentById.has(id);
  const segmentOf = (id: string): number => next.segmentById.get(id) as number;

  // 1. Rebuild the group tree bottom-up: prune removed leaves, then dissolve groups that are
  //    empty, cross an anchor or keep a single direct member.
  const groups: Record<string, ViewGroup> = {};
  const leavesByNode = new Map<string, readonly string[]>();
  const dissolvedGroups: DissolvedGroup[] = [];
  const visiting = new Set<string>();
  const processNode = (nodeId: string): readonly string[] => {
    const previousGroup = ownGroup(previousView, nodeId);
    if (previousGroup === undefined) {
      if (!isKept(nodeId)) {
        return [];
      }
      leavesByNode.set(nodeId, [nodeId]);
      return [nodeId];
    }
    if (visiting.has(nodeId)) {
      return [];
    }
    visiting.add(nodeId);
    const children = previousGroup.childIds.flatMap(processNode);
    visiting.delete(nodeId);
    const leaves = children.flatMap(child => leavesByNode.get(child) ?? []);
    const dissolve = (reason: DissolveReason): readonly string[] => {
      dissolvedGroups.push({ id: previousGroup.id, label: previousGroup.label, reason });
      return children;
    };
    if (children.length === 0) {
      return dissolve('empty');
    }
    if (new Set(leaves.map(segmentOf)).size > 1) {
      return dissolve('crossesAnchor');
    }
    if (children.length === 1) {
      return dissolve('singleMember');
    }
    groups[nodeId] = { id: previousGroup.id, label: previousGroup.label, childIds: children };
    leavesByNode.set(nodeId, leaves);
    return [nodeId];
  };
  const baseRoot = previousView.rootOrder.flatMap(processNode);

  // 2. Stable re-sort of root nodes by their new segment.
  const rootSegment = (nodeId: string): number =>
    segmentOf((leavesByNode.get(nodeId) as readonly string[])[0] as string);
  const segments = baseRoot.map(rootSegment);
  const reordered = new Set<number>();
  let prefixMax = -Infinity;
  segments.forEach((segment, index) => {
    if (prefixMax > segment) {
      reordered.add(index);
    }
    prefixMax = Math.max(prefixMax, segment);
  });
  let suffixMin = Infinity;
  for (let index = segments.length - 1; index >= 0; index -= 1) {
    const segment = segments[index] as number;
    if (suffixMin < segment) {
      reordered.add(index);
    }
    suffixMin = Math.min(suffixMin, segment);
  }
  const reorderedItemIds = baseRoot
    .filter((_, index) => reordered.has(index))
    .flatMap(nodeId => leavesByNode.get(nodeId) ?? []);
  const sortedRoot = baseRoot
    .map((nodeId, index) => ({ nodeId, index, segment: segments[index] as number }))
    .sort((left, right) => left.segment - right.segment || left.index - right.index)
    .map(entry => entry.nodeId);

  // 3. Insert new items after the root node holding the nearest preceding kept item of the same
  //    segment, or at the front of their segment.
  const rootOfLeaf = new Map<string, string>();
  for (const nodeId of sortedRoot) {
    for (const leaf of leavesByNode.get(nodeId) ?? []) {
      rootOfLeaf.set(leaf, nodeId);
    }
  }
  const lastKeptBySegment = new Map<number, string>();
  const frontBySegment = new Map<number, string[]>();
  const attachedByRoot = new Map<string, string[]>();
  for (const id of next.narrativeIds) {
    const segment = segmentOf(id);
    if (isKept(id) && rootOfLeaf.has(id)) {
      lastKeptBySegment.set(segment, id);
      continue;
    }
    const anchor = lastKeptBySegment.get(segment);
    const root = anchor === undefined ? undefined : rootOfLeaf.get(anchor);
    if (root === undefined) {
      frontBySegment.set(segment, [...(frontBySegment.get(segment) ?? []), id]);
    } else {
      attachedByRoot.set(root, [...(attachedByRoot.get(root) ?? []), id]);
    }
  }
  const allSegments = [...new Set([...segments, ...frontBySegment.keys()])].sort(
    (left, right) => left - right,
  );
  const rootOrder: string[] = [];
  for (const segment of allSegments) {
    rootOrder.push(...(frontBySegment.get(segment) ?? []));
    for (const nodeId of sortedRoot) {
      if (rootSegment(nodeId) === segment) {
        rootOrder.push(nodeId, ...(attachedByRoot.get(nodeId) ?? []));
      }
    }
  }

  // 4. Carry narrative decorations for surviving nodes only.
  const keepsNode = (nodeId: string): boolean =>
    Object.hasOwn(groups, nodeId) ||
    (previous.itemById.has(nodeId) && next.itemById.has(nodeId) && !roleChanged.has(nodeId));
  const annotations: Record<string, string> = {};
  for (const [nodeId, annotation] of Object.entries(previousView.annotations)) {
    if (keepsNode(nodeId)) {
      annotations[nodeId] = annotation;
    }
  }
  const emphasis: Record<string, Emphasis> = {};
  for (const [nodeId, value] of Object.entries(previousView.emphasis)) {
    if (keepsNode(nodeId)) {
      emphasis[nodeId] = value;
    }
  }
  const pinnedItemIds = previousView.pinnedItemIds.filter(isKept);
  const collapsedGroupIds = previousView.collapsedGroupIds.filter(id => Object.hasOwn(groups, id));

  const persistingSubtotals = [...previous.subtotalIds].filter(id => next.subtotalIds.has(id));
  const movedAcrossSegmentItemIds = previous.narrativeIds.filter(
    id =>
      isKept(id) &&
      persistingSubtotals.some(
        subtotal =>
          (previous.indexById.get(id) as number) < (previous.indexById.get(subtotal) as number) !==
          (next.indexById.get(id) as number) < (next.indexById.get(subtotal) as number),
      ),
  );

  const revision = previousView.revision + 1;
  const view = assembleView(nextSource, chartType, {
    revision: Number.isSafeInteger(revision) ? revision : previousView.revision,
    rootOrder,
    groups,
    collapsedGroupIds,
    pinnedItemIds,
    annotations,
    emphasis,
  });
  if (!validateViewSpec(view, nextSource).ok) {
    return resetResult('invalidResult');
  }

  const lostAnnotationCount =
    Object.keys(previousView.annotations).length - Object.keys(annotations).length;
  const lostEmphasisCount =
    Object.keys(previousView.emphasis).length - Object.keys(emphasis).length;
  const lostPinnedCount = previousView.pinnedItemIds.length - pinnedItemIds.length;
  return {
    view,
    report: {
      ...dataDiff,
      dissolvedGroups,
      lostAnnotationCount,
      lostEmphasisCount,
      lostPinnedCount,
      movedAcrossSegmentItemIds,
      reorderedItemIds,
      reset: false,
      resetReason: null,
      requiresConfirmation:
        removedItemIds.length > 0 ||
        dissolvedGroups.length > 0 ||
        lostAnnotationCount > 0 ||
        lostEmphasisCount > 0 ||
        lostPinnedCount > 0 ||
        movedAcrossSegmentItemIds.length > 0 ||
        reorderedItemIds.length > 0,
    },
  };
}
