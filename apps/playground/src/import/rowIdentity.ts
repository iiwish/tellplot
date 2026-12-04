import type { SourceData, ViewSpec } from 'tellplot';

/** Identifier families created by the import pipeline. */
export type IdKind = 'dataset' | 'item' | 'series';

/** Injected identifier generator; production uses {@link createRandomIdFactory}. */
export type IdFactory = (kind: IdKind) => string;

export interface LabeledId {
  readonly id: string;
  readonly label: string;
}

/** Identifiers of the chart being replaced by a re-paste (spec R5.1). */
export interface PreviousIdentity {
  readonly items: readonly LabeledId[];
  readonly series: readonly LabeledId[];
  /** Identifiers that a new row or series must never receive (old items, series and groups). */
  readonly reservedIds: readonly string[];
}

/**
 * Identity inputs for one import.
 * - `datasetId` stays constant for the lifetime of one chart.
 * - `rowIds` / `seriesIds` are panel-held identities for data rows / value columns (edit mode).
 * - `previous` enables one-to-one matching by normalized name (re-paste mode).
 */
export interface ImportIdentity {
  readonly datasetId?: string;
  readonly rowIds?: readonly (string | undefined)[];
  readonly seriesIds?: readonly (string | undefined)[];
  readonly previous?: PreviousIdentity;
}

const MAX_ALLOCATION_ATTEMPTS = 1000;

/** NFC normalization plus trimming of surrounding whitespace (spec R1). */
export function normalizeLabel(text: string): string {
  return text.normalize('NFC').trim();
}

/** Production identifier factory: `item-<uuid>`, `series-<uuid>`, `dataset-<uuid>`. */
export function createRandomIdFactory(): IdFactory {
  return kind => `${kind}-${globalThis.crypto.randomUUID()}`;
}

export interface IdAllocator {
  /** Returns a fresh identifier that is neither reserved nor already used. */
  allocate(kind: IdKind): string;
  /** Marks an existing identifier as used; false when it was already used in this import. */
  claim(id: string): boolean;
}

/** Creates an allocator that never hands out reserved identifiers or duplicates. */
export function createIdAllocator(createId: IdFactory, reserved: Iterable<string>): IdAllocator {
  const blocked = new Set(reserved);
  const used = new Set<string>();
  return {
    allocate(kind) {
      for (let attempt = 0; attempt < MAX_ALLOCATION_ATTEMPTS; attempt += 1) {
        const id = createId(kind);
        if (id.trim().length > 0 && !blocked.has(id) && !used.has(id)) {
          used.add(id);
          return id;
        }
      }
      throw new Error(`Could not allocate a unique ${kind} identifier.`);
    },
    claim(id) {
      if (id.trim().length === 0 || used.has(id)) {
        return false;
      }
      used.add(id);
      return true;
    },
  };
}

export interface AssignIdsOptions {
  /** Labels in table order; matched after {@link normalizeLabel}. */
  readonly labels: readonly string[];
  readonly explicitIds?: readonly (string | undefined)[];
  readonly previous?: readonly LabeledId[];
  readonly kind: IdKind;
  readonly allocator: IdAllocator;
}

/**
 * Assigns one identifier per label: explicit panel identifiers first, then one-to-one matches by
 * normalized name against the previous chart, then freshly allocated identifiers.
 */
export function assignIds(options: AssignIdsOptions): readonly string[] {
  const { labels, explicitIds = [], previous = [], kind, allocator } = options;
  const ids: (string | undefined)[] = labels.map((_, index) => {
    const explicit = explicitIds[index];
    return explicit !== undefined && allocator.claim(explicit) ? explicit : undefined;
  });

  const previousByLabel = new Map<string, string>();
  for (const entry of previous) {
    const key = normalizeLabel(entry.label);
    if (!previousByLabel.has(key)) {
      previousByLabel.set(key, entry.id);
    }
  }
  labels.forEach((label, index) => {
    if (ids[index] !== undefined) {
      return;
    }
    const key = normalizeLabel(label);
    const match = previousByLabel.get(key);
    if (match !== undefined) {
      previousByLabel.delete(key);
      if (allocator.claim(match)) {
        ids[index] = match;
      }
    }
  });

  return ids.map(id => id ?? allocator.allocate(kind));
}

/** Builds re-paste identity from the chart that is currently shown. */
export function identityFromChart(source: SourceData, view?: ViewSpec): ImportIdentity {
  const items = source.items.map(item => ({ id: item.id, label: item.label }));
  const series =
    source.schemaVersion === '3.0.0'
      ? source.series.map(entry => ({ id: entry.id, label: entry.label }))
      : [];
  const groupIds = view === undefined ? [] : Object.keys(view.groups);
  return {
    datasetId: source.datasetId,
    previous: {
      items,
      series,
      reservedIds: [...items.map(item => item.id), ...series.map(entry => entry.id), ...groupIds],
    },
  };
}

/**
 * Returns the data-row indexes (0-based) of middle rows whose normalized label was a subtotal in
 * the previous waterfall, so a re-paste can keep the user's subtotal marks. Names never create
 * subtotals on their own; only previous user choices are carried over.
 */
export function inheritSubtotalRows(
  labels: readonly string[],
  previous: SourceData,
): readonly number[] {
  const subtotalLabels = new Set(
    previous.items
      .filter(item => 'kind' in item && item.kind === 'subtotal')
      .map(item => normalizeLabel(item.label)),
  );
  const rows: number[] = [];
  labels.forEach((label, index) => {
    if (index > 0 && index < labels.length - 1 && subtotalLabels.has(normalizeLabel(label))) {
      rows.push(index);
    }
  });
  return rows;
}
