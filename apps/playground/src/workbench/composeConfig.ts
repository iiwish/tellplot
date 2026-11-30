import {
  validateChartConfig,
  type CategoricalChartAppearance,
  type CategoricalComparisonChartAppearance,
  type CategoricalComparisonSourceData,
  type ChartConfig,
  type ChartEditorOptions,
  type SourceData,
  type WaterfallChartAppearance,
} from 'tellplot';

import {
  DEMO_CATEGORICAL_COLORS,
  DEMO_COMPARISON_PALETTE,
  DEMO_WATERFALL_COLORS,
} from '../demoPresentation';

/** Workbench-only editor layout; never part of an imported or exported chart. */
export const WORKBENCH_EDITOR = {
  panels: { outline: true, inspector: true, toolbar: true },
  outline: { placement: 'right' },
  inspector: { mode: 'tabs' },
} as const satisfies ChartEditorOptions;

export type AppearanceFamily = 'waterfall' | 'categorical' | 'comparison';

export function appearanceFamily(data: SourceData): AppearanceFamily {
  if (data.schemaVersion === '3.0.0') {
    return 'comparison';
  }
  return data.schemaVersion === '2.0.0' && data.dataKind === 'categorical'
    ? 'categorical'
    : 'waterfall';
}

const VALUE_LABELS = { display: 'auto', placement: 'outside', offset: 6 } as const;

function waterfallAppearance(): WaterfallChartAppearance {
  return {
    colors: DEMO_WATERFALL_COLORS,
    labels: { value: VALUE_LABELS, group: 'never' },
    tooltip: true,
  };
}

function categoricalAppearance(): CategoricalChartAppearance {
  return {
    colors: DEMO_CATEGORICAL_COLORS,
    labels: { value: VALUE_LABELS, group: 'never' },
    tooltip: true,
  };
}

/**
 * Series colors for a comparison chart: a surviving series keeps its color, a new series takes
 * the first palette color that is not in use. References to deleted series are dropped.
 */
export function comparisonSeriesColors(
  data: CategoricalComparisonSourceData,
  previous: CategoricalComparisonChartAppearance | undefined,
): readonly { readonly seriesId: string; readonly color: string }[] {
  const previousColors = new Map(
    (previous?.colors?.series ?? []).map(entry => [entry.seriesId, entry.color]),
  );
  const kept = new Set(
    data.series.flatMap(series => {
      const color = previousColors.get(series.id);
      return color === undefined ? [] : [color.toUpperCase()];
    }),
  );
  const free = DEMO_COMPARISON_PALETTE.filter(color => !kept.has(color.toUpperCase()));
  let next = 0;
  return data.series.map((series, index) => {
    const color =
      previousColors.get(series.id) ??
      free[next++] ??
      DEMO_COMPARISON_PALETTE[index % DEMO_COMPARISON_PALETTE.length] ??
      DEMO_COMPARISON_PALETTE[0];
    return { seriesId: series.id, color };
  });
}

function comparisonAppearance(
  data: CategoricalComparisonSourceData,
  previous: CategoricalComparisonChartAppearance | undefined,
): CategoricalComparisonChartAppearance {
  const base: CategoricalComparisonChartAppearance = previous ?? {
    legend: true,
    labels: { value: VALUE_LABELS, group: 'auto' },
    tooltip: true,
    animation: { enabled: true, duration: 180 },
  };
  return {
    ...base,
    colors: {
      ...base.colors,
      group: base.colors?.group ?? '#7C5CFC',
      series: comparisonSeriesColors(data, previous),
    },
  };
}

function withTitle<T extends { readonly title?: string }>(
  appearance: T,
  title: string | undefined,
): T {
  const rest = Object.fromEntries(Object.entries(appearance).filter(([name]) => name !== 'title'));
  const trimmed = title?.trim() ?? '';
  return (trimmed.length === 0 ? rest : { ...rest, title: trimmed }) as T;
}

/** Example and fixture charts shown before the user brings their own data. */
export function exampleConfig(source: SourceData, requestedType: 'bar' | undefined): ChartConfig {
  if (source.schemaVersion === '2.0.0' && source.dataKind === 'categorical') {
    const type = requestedType ?? 'column';
    return {
      type,
      appearance: {
        title: type === 'bar' ? '分类条形图' : '分类柱状图',
        ...categoricalAppearance(),
      },
      data: source,
      editor: WORKBENCH_EDITOR,
      locale: 'zh-CN',
      height: '100%',
    };
  }
  if (source.schemaVersion === '3.0.0') {
    const type = requestedType ?? 'column';
    return {
      type,
      appearance: {
        title: source.series.length === 2 ? '实际与预算' : '业务线情景比较',
        ...comparisonAppearance(source, undefined),
      },
      data: source,
      editor: WORKBENCH_EDITOR,
      locale: 'zh-CN',
      height: '100%',
    };
  }
  return {
    type: 'waterfall',
    appearance: { title: '经营变动瀑布图', ...waterfallAppearance() },
    data: source,
    editor: WORKBENCH_EDITOR,
    locale: 'zh-CN',
    height: '100%',
  };
}

export interface ComposeOptions {
  /** Title to show; `undefined` leaves the chart untitled. */
  readonly title: string | undefined;
}

function unchecked(
  built: ChartConfig,
  previous: ChartConfig | undefined,
  options: ComposeOptions,
): ChartConfig {
  const data = built.data;
  const family = appearanceFamily(data);
  const sameFamily = previous !== undefined && appearanceFamily(previous.data) === family;
  const shell = {
    locale: previous?.locale ?? built.locale ?? 'zh-CN',
    editor: WORKBENCH_EDITOR,
    height: '100%',
  } as const;
  if (data.schemaVersion === '3.0.0') {
    const previousAppearance =
      sameFamily && previous.data.schemaVersion === '3.0.0' ? previous.appearance : undefined;
    return {
      ...shell,
      type: built.type === 'bar' ? 'bar' : 'column',
      data,
      appearance: withTitle(comparisonAppearance(data, previousAppearance), options.title),
    };
  }
  if (data.schemaVersion === '2.0.0' && data.dataKind === 'categorical') {
    const previousAppearance =
      sameFamily && previous.type !== 'waterfall' && previous.data.schemaVersion !== '3.0.0'
        ? (previous.appearance as CategoricalChartAppearance | undefined)
        : undefined;
    return {
      ...shell,
      type: built.type === 'bar' ? 'bar' : 'column',
      data,
      appearance: withTitle(previousAppearance ?? categoricalAppearance(), options.title),
    };
  }
  const previousAppearance =
    sameFamily && previous.type === 'waterfall' ? previous.appearance : undefined;
  return {
    ...shell,
    type: 'waterfall',
    data,
    appearance: withTitle(previousAppearance ?? waterfallAppearance(), options.title),
  };
}

/**
 * Adds workbench presentation to an imported chart. Appearance is kept when the chart family is
 * unchanged (series colors are remapped by identifier), otherwise the family defaults are used.
 * The result is checked with the public validator; on failure the plain imported config is used.
 */
export function composeChartConfig(
  built: ChartConfig,
  previous: ChartConfig | undefined,
  options: ComposeOptions,
): ChartConfig {
  const composed = unchecked(built, previous, options);
  const checked = validateChartConfig(composed);
  if (checked.ok) {
    return composed;
  }
  return { ...built, editor: WORKBENCH_EDITOR, height: '100%' };
}

/** Changes only the chart title (an appearance field, not data). */
export function withChartTitle(config: ChartConfig, title: string): ChartConfig {
  const appearance = withTitle(config.appearance ?? {}, title);
  const next = { ...config, appearance } as ChartConfig;
  return validateChartConfig(next).ok ? next : config;
}
