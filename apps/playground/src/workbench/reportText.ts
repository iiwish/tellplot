import type { SourceData } from 'tellplot';

import type { NumberUnit } from '../import/numberText';
import type { DissolveReason, ReconcileReport, ResetReason } from '../import/reconcileView';
import type { ImportNotices } from '../import/tableToChart';

const MAX_LISTED_NAMES = 8;

function names(ids: readonly string[], source: SourceData): string {
  const labels = new Map(source.items.map(item => [item.id, item.label]));
  const listed = ids.slice(0, MAX_LISTED_NAMES).map(id => `“${labels.get(id) ?? id}”`);
  const rest = ids.length > MAX_LISTED_NAMES ? ` 等 ${ids.length} 项` : '';
  return `${listed.join('、')}${rest}`;
}

const DISSOLVE_REASONS: Readonly<Record<DissolveReason, string>> = {
  empty: '成员已全部删除',
  singleMember: '只剩 1 个成员',
  crossesAnchor: '跨越了小计',
  reset: '视图已重置',
};

const RESET_REASONS: Readonly<Record<ResetReason, string>> = {
  chartFamilyChanged: '瀑布图与柱状图/条形图之间切换不保留视图',
  datasetChanged: '数据集已更换',
  invalidResult: '无法把原视图对应到新数据',
};

/** Chinese lines describing what a data update does to the view (spec R5.9). */
export function describeReconcileReport(
  report: ReconcileReport,
  previousSource: SourceData,
  nextSource: SourceData,
): readonly string[] {
  if (report.reset) {
    const reason = report.resetReason === null ? '' : `：${RESET_REASONS[report.resetReason]}`;
    return [`视图已重置${reason}，图上的排序、分组、注释和强调不会保留。`];
  }
  const lines: string[] = [];
  const added = report.addedItemIds.filter(id => !report.roleChangedItemIds.includes(id));
  const removed = report.removedItemIds.filter(id => !report.roleChangedItemIds.includes(id));
  if (added.length > 0) {
    lines.push(`新增 ${added.length} 项：${names(added, nextSource)}`);
  }
  if (removed.length > 0) {
    lines.push(`删除 ${removed.length} 项：${names(removed, previousSource)}`);
  }
  if (report.roleChangedItemIds.length > 0) {
    lines.push(
      `角色变化 ${report.roleChangedItemIds.length} 项（按删除后新增处理）：${names(report.roleChangedItemIds, nextSource)}`,
    );
  }
  if (report.changedItemIds.length > 0) {
    lines.push(`数值或名称变化 ${report.changedItemIds.length} 项`);
  }
  for (const group of report.dissolvedGroups) {
    lines.push(`分组“${group.label}”已解散（${DISSOLVE_REASONS[group.reason]}）`);
  }
  if (report.lostAnnotationCount > 0) {
    lines.push(`丢失 ${report.lostAnnotationCount} 条注释`);
  }
  if (report.lostEmphasisCount > 0) {
    lines.push(`丢失 ${report.lostEmphasisCount} 处强调`);
  }
  if (report.lostPinnedCount > 0) {
    lines.push(`取消固定 ${report.lostPinnedCount} 项`);
  }
  if (report.movedAcrossSegmentItemIds.length > 0) {
    lines.push(
      `跨小计移动 ${report.movedAcrossSegmentItemIds.length} 项：${names(report.movedAcrossSegmentItemIds, nextSource)}`,
    );
  }
  if (lines.length === 0) {
    lines.push('数据没有变化。');
  }
  return lines;
}

/** Unit text the title would need to mention, or null when there is nothing to mention. */
function titleUnit(notices: ImportNotices): NumberUnit | '%' | null {
  return notices.displayUnit ?? (notices.percentColumns.length > 0 ? '%' : null);
}

/** True when the title already names the display unit or a percent sign. */
export function titleMentionsUnit(title: string | undefined, notices: ImportNotices): boolean {
  const unit = titleUnit(notices);
  if (unit === null) {
    return true;
  }
  const text = title ?? '';
  return unit === '%' ? /[%％]/u.test(text) : text.includes(unit);
}

/** One-line export reminder when the picture would not show the unit (plan 退路 item 4). */
export function unitExportReminder(
  title: string | undefined,
  notices: ImportNotices | null,
): string | null {
  if (notices === null || titleMentionsUnit(title, notices)) {
    return null;
  }
  if (notices.displayUnit !== null) {
    return `提醒：数值单位为“${notices.displayUnit}”，图上数字不带单位，标题中也尚未注明。`;
  }
  return '提醒：数据含百分数列，图上数字不带 %，标题中也尚未注明。';
}

export function displayUnitText(unit: NumberUnit): string {
  return `数值单位：${unit}（表面数字，未换算）`;
}

export function exponentText(exponent: number): string {
  return `10^${exponent}`;
}
