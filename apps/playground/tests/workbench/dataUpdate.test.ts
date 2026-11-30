import { describe, expect, it } from 'vitest';

import { validateChartConfig, validateViewSpec, type ViewSpec } from 'tellplot';

import { parseTableText } from '../../src/import/tableText';
import { appendUnitToTitle } from '../../src/import/tableToChart';
import { composeChartConfig, exampleConfig } from '../../src/workbench/composeConfig';
import { prepareDataUpdate } from '../../src/workbench/dataUpdate';
import { buildTable, tableFromPaste } from '../../src/workbench/panelTable';
import {
  describeReconcileReport,
  titleMentionsUnit,
  unitExportReminder,
} from '../../src/workbench/reportText';
import { expectBuilt, sequentialIds, tsv } from '../import/importTestUtils';

function build(
  text: string,
  chartType: 'waterfall' | 'column',
  current: Parameters<typeof tableFromPaste>[2] = null,
) {
  return expectBuilt(
    buildTable(tableFromPaste(parseTableText(text).cells, chartType, current), {
      createId: sequentialIds(current === null ? '' : 'next-'),
    }),
  );
}

function reportOf(update: ReturnType<typeof prepareDataUpdate>) {
  if (update.report === null) {
    throw new Error('Expected a reconcile report');
  }
  return update.report;
}

const twoSeries = tsv([
  ['地区', '实际', '预算'],
  ['华东', '10', '12'],
  ['华南', '8', '9'],
  ['华北', '5', '4'],
]);

describe('data update', () => {
  it('replaces an example with a new untitled chart without reconciling', () => {
    const example = exampleConfig(
      {
        schemaVersion: '2.0.0',
        dataKind: 'categorical',
        datasetId: 'example',
        items: [{ id: 'x', label: 'X', amount: 1 }],
      },
      undefined,
    );
    const built = build(twoSeries, 'column');
    const update = prepareDataUpdate({ config: example, view: undefined }, built, {
      mode: 'replace',
      title: undefined,
    });
    expect(update.report).toBeNull();
    expect(update.config.appearance?.title).toBeUndefined();
    expect(update.config.editor).toBeDefined();
    expect(validateChartConfig(update.config).ok).toBe(true);
  });

  it('re-paste keeps groups and annotations and lists removed items', () => {
    const first = build(twoSeries, 'column');
    const config = composeChartConfig(first.config, undefined, { title: '区域对比' });
    const [east, south, north] = first.source.items.map(item => item.id) as [
      string,
      string,
      string,
    ];
    const view: ViewSpec = {
      ...first.view,
      rootOrder: ['g1', north],
      groups: { g1: { id: 'g1', label: '南方与东部', childIds: [east, south] } },
      annotations: { [east]: '重点' },
    };
    expect(validateViewSpec(view, first.source).ok).toBe(true);

    const removedNorth = tsv([
      ['地区', '实际', '预算'],
      ['华东', '11', '12'],
      ['华南', '8', '9'],
    ]);
    const next = build(removedNorth, 'column', { source: first.source, view });
    const update = prepareDataUpdate({ config, view }, next, { mode: 'update', title: '区域对比' });
    expect(update.view.groups['g1']?.childIds).toEqual([east, south]);
    expect(update.view.annotations[east]).toBe('重点');
    expect(update.requiresConfirmation).toBe(true);
    const lines = describeReconcileReport(reportOf(update), first.source, update.config.data);
    expect(lines.join('\n')).toContain('删除 1 项：“华北”');
    expect(update.config.appearance?.title).toBe('区域对比');
  });

  it('keeps series colors by identifier and drops colors of deleted series', () => {
    const first = build(twoSeries, 'column');
    const config = composeChartConfig(first.config, undefined, { title: undefined });
    const appearance = config.appearance as {
      colors: { series: { seriesId: string; color: string }[] };
    };
    const budgetColor = appearance.colors.series[1]?.color;
    const onlyBudget = tsv([
      ['地区', '预算', '预测'],
      ['华东', '12', '13'],
      ['华南', '9', '9'],
    ]);
    const next = build(onlyBudget, 'column', { source: first.source, view: first.view });
    const composed = composeChartConfig(next.config, config, { title: undefined });
    const series = (composed.appearance as typeof appearance).colors.series;
    expect(series.map(entry => entry.seriesId)).toEqual(next.series.map(entry => entry.id));
    expect(series[0]?.color).toBe(budgetColor);
    expect(new Set(series.map(entry => entry.color)).size).toBe(2);
    expect(validateChartConfig(composed).ok).toBe(true);
  });

  it('switching waterfall and categorical resets the view and asks for confirmation', () => {
    const wf = build(
      tsv([
        ['项目', '金额'],
        ['期初', '100'],
        ['销量', '20'],
        ['期末', '120'],
      ]),
      'waterfall',
    );
    const config = composeChartConfig(wf.config, undefined, { title: undefined });
    const cat = build(
      tsv([
        ['项目', '金额'],
        ['期初', '100'],
        ['销量', '20'],
        ['期末', '120'],
      ]),
      'column',
      { source: wf.source, view: wf.view },
    );
    const update = prepareDataUpdate({ config, view: wf.view }, cat, {
      mode: 'update',
      title: undefined,
    });
    expect(update.report?.reset).toBe(true);
    expect(update.requiresConfirmation).toBe(true);
    expect(describeReconcileReport(reportOf(update), wf.source, cat.source)[0]).toContain(
      '视图已重置',
    );
  });

  it('offers unit hints and export reminders that follow the title', () => {
    const built = build(
      tsv([
        ['项目', '收入'],
        ['A', '12.5万'],
        ['B', '3万'],
      ]),
      'column',
    );
    expect(built.notices.displayUnit).toBe('万');
    expect(titleMentionsUnit('收入', built.notices)).toBe(false);
    expect(unitExportReminder('收入', built.notices)).toContain('万');
    const title = appendUnitToTitle('收入', built.notices);
    expect(title).toBe('收入（单位：万）');
    expect(unitExportReminder(title ?? '', built.notices)).toBeNull();
    expect(unitExportReminder(undefined, null)).toBeNull();
  });
});
