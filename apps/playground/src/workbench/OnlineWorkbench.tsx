import {
  createInitialViewSpec,
  parseViewSpec,
  serializeViewSpec,
  validateViewSpec,
  type ChartConfig,
  type CommandEvent,
  type ExportResult,
  type ViewSpec,
} from 'tellplot';
import { ChartEditor, type ChartEditorHandle, type ExportError } from 'tellplot/react';
import { ChartNoAxesCombined, Code2, FileUp, Table2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { EXAMPLE_CATALOG, exampleForWorkbenchSearch } from '../exampleCatalog';
import { getPlaygroundChartType, getPlaygroundFixture } from '../fixtures';
import type { ImportIssue } from '../import/importErrors';
import { createRandomIdFactory } from '../import/rowIdentity';
import type { ImportChartType, ImportNotices } from '../import/tableToChart';
import { parseTableText } from '../import/tableText';
import { UsageGuide } from '../UsageGuide';
import { appearanceFamily, exampleConfig, withChartTitle } from './composeConfig';
import { writePngToClipboard, type CopyImageOutcome } from './copyImage';
import { DataPanel, type DataPanelIssues } from './DataPanel';
import { prepareDataUpdate, type BuiltChart, type PreparedUpdate } from './dataUpdate';
import { CopyFallbackDialog, ExportMenu } from './ExportMenu';
import {
  copyImageExportOptions,
  DEFAULT_EXPORT_SETTINGS,
  imageExportOptions,
  type ExportSettings,
} from './exportSettings';
import {
  buildTable,
  deleteRow,
  insertRowAfter,
  setCell,
  setChartType,
  setHasHeader,
  tableFromBuild,
  tableFromPaste,
  tableFromSource,
  toggleSubtotal,
  type PanelTable,
} from './panelTable';
import { describeReconcileReport, unitExportReminder } from './reportText';
import type { WorkbenchEvents } from './workbenchEvents';

const COMPACT_LAYOUT_QUERY = '(max-width: 1179px)';
/** Verified by `e2e/online-paste.spec.ts`: new data starts a new chart editing session. */
const HISTORY_RESET_NOTE =
  '图上的“撤销”记录从这次更新重新开始；要回到更新前，请用“撤销本次数据更新”。';

function compactViewport(): boolean {
  return window.matchMedia(COMPACT_LAYOUT_QUERY).matches;
}

function useCompactLayout(): boolean {
  const [compact, setCompact] = useState(compactViewport);
  useEffect(() => {
    const media = window.matchMedia(COMPACT_LAYOUT_QUERY);
    const update = (): void => setCompact(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return compact;
}

type SidePanel = 'data' | 'usage' | null;
type DataOrigin = 'example' | 'user';
type UpdateMode = 'paste' | 'panel' | 'chartType';
type StatusTone = 'neutral' | 'success' | 'error';

/** `code` is a stable diagnostic kept in `data-status`; `message` is what the user reads. */
interface WorkbenchStatus {
  readonly code: string;
  readonly message: string;
  readonly tone: StatusTone;
}

interface ChartState {
  readonly config: ChartConfig;
  readonly view: ViewSpec | undefined;
}

interface DataState {
  /** Table shown in the panel; may be a draft that failed to build or awaits confirmation. */
  readonly table: PanelTable;
  /** Table of the chart currently drawn. */
  readonly committed: PanelTable;
  readonly issues: DataPanelIssues | null;
  readonly notices: ImportNotices | null;
  /** The shown draft came from a paste that has not built yet; fixing it still counts as a paste. */
  readonly draftFromPaste: boolean;
}

interface UndoSnapshot {
  readonly chart: ChartState;
  readonly data: DataState;
  readonly origin: DataOrigin;
}

interface PendingUpdate {
  readonly prepared: PreparedUpdate;
  readonly built: BuiltChart;
  readonly table: PanelTable;
  readonly mode: UpdateMode;
  readonly lines: readonly string[];
}

interface LastUpdate {
  readonly lines: readonly string[];
  readonly undo: UndoSnapshot | null;
}

interface CopyFallback {
  readonly result: ExportResult;
  readonly url: string;
}

function chartTypeOf(config: ChartConfig): ImportChartType {
  return config.type;
}

function initialViewOf(config: ChartConfig): ViewSpec | undefined {
  const initial = createInitialViewSpec(config.data, { chartType: config.type });
  return initial.ok ? initial.value : undefined;
}

function issueSummary(issues: readonly ImportIssue[], total: number): DataPanelIssues {
  return { list: issues, total };
}

export interface OnlineWorkbenchProps {
  readonly onNavigate: (href: string) => void;
  /** Optional exits for anonymous usage measurement; the workbench works without them. */
  readonly events?: WorkbenchEvents;
}

/** The online tool: paste, data panel, chart editor and export (G009 batch A). */
export function OnlineWorkbench({ onNavigate, events }: OnlineWorkbenchProps): React.JSX.Element {
  const fixtureSourceData = useMemo(() => getPlaygroundFixture(window.location.search), []);
  const initialChartType = useMemo(() => getPlaygroundChartType(window.location.search), []);
  const activeExample = useMemo(() => exampleForWorkbenchSearch(window.location.search), []);
  const [chart, setChart] = useState<ChartState>(() => {
    const config = exampleConfig(fixtureSourceData, initialChartType);
    return { config, view: initialViewOf(config) };
  });
  const { config, view: viewSpec } = chart;
  const [data, setData] = useState<DataState>(() => {
    const table = tableFromSource(chart.config.data, chartTypeOf(chart.config));
    return { table, committed: table, issues: null, notices: null, draftFromPaste: false };
  });
  const [origin, setOrigin] = useState<DataOrigin>('example');
  const [pending, setPending] = useState<PendingUpdate | null>(null);
  const [lastUpdate, setLastUpdate] = useState<LastUpdate | null>(null);
  const initialConfigSnapshot = useRef(JSON.stringify(chart.config));
  const initialViewSnapshot = useRef(chart.view === undefined ? '' : serializeViewSpec(chart.view));
  const compact = useCompactLayout();
  const [sidePanel, setSidePanel] = useState<SidePanel>(() => (compactViewport() ? null : 'data'));
  const [exportSettings, setExportSettings] = useState<ExportSettings>(DEFAULT_EXPORT_SETTINGS);
  const [busy, setBusy] = useState<'svg' | 'png' | 'copy' | 'json' | 'import' | null>(null);
  const [copyFallback, setCopyFallback] = useState<CopyFallback | null>(null);
  const [fileStatus, setFileStatus] = useState<WorkbenchStatus>({
    code: 'FILE_READY',
    message: '粘贴表格数据即可生成图表',
    tone: 'neutral',
  });
  const editorRef = useRef<ChartEditorHandle>(null);
  const usageButtonRef = useRef<HTMLButtonElement>(null);
  const dataButtonRef = useRef<HTMLButtonElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const copyUrlRef = useRef<string | null>(null);
  const createId = useMemo(() => createRandomIdFactory(), []);
  const eventsRef = useRef(events);
  useEffect(() => {
    eventsRef.current = events;
  });
  const title = config.appearance?.title;

  // ---- Measurement exits: every key action reports through exactly one of these. ----

  const reportImportFailed = useCallback(
    (source: 'paste' | 'panel', issues: readonly ImportIssue[], total: number): void => {
      const first = issues[0];
      if (first !== undefined) {
        eventsRef.current?.onImportFailed?.({ source, code: first.code, issueCount: total });
      }
    },
    [],
  );

  const reportDataApplied = useCallback(
    (mode: UpdateMode, replaced: boolean, update: PreparedUpdate, confirmed: boolean): void => {
      if (replaced) {
        const nextData = update.config.data;
        eventsRef.current?.onChartCreated?.({
          source: 'paste',
          family: appearanceFamily(nextData) === 'waterfall' ? 'waterfall' : 'categorical',
          seriesCount: nextData.schemaVersion === '3.0.0' ? nextData.series.length : 1,
          rowCount: nextData.items.length,
        });
        return;
      }
      eventsRef.current?.onDataUpdated?.({
        mode: mode === 'paste' ? 'repaste' : mode,
        reset: update.report?.reset ?? false,
        confirmed,
      });
    },
    [],
  );

  const reportViewEdited = (next: ViewSpec, event: CommandEvent): void => {
    setChart(current => ({ ...current, view: next }));
    eventsRef.current?.onViewEdited?.({ command: event.type });
  };

  const reportExported = (format: 'png' | 'svg' | 'copy' | 'viewspec'): void => {
    eventsRef.current?.onExported?.({
      format,
      scale: format === 'png' ? exportSettings.scale : format === 'copy' ? 2 : null,
      transparent: format === 'png' ? exportSettings.transparent : format === 'copy' ? false : null,
    });
  };

  const reportExportFailed = (format: 'png' | 'svg' | 'copy', error: unknown): void => {
    const structured = error as Partial<ExportError>;
    const code = typeof structured.code === 'string' ? structured.code : 'EXPORT_FAILED';
    setFileStatus({
      code,
      message:
        code === 'EXPORT_UNAVAILABLE' ? '图表尚未就绪，暂时无法导出' : '导出失败，请稍后重试',
      tone: 'error',
    });
    eventsRef.current?.onExportFailed?.({ format, code });
  };

  const reportCopyFallbackShown = (
    result: ExportResult,
    reason: 'unsupported' | 'rejected',
  ): void => {
    if (copyUrlRef.current !== null) {
      URL.revokeObjectURL(copyUrlRef.current);
    }
    const url = URL.createObjectURL(result.blob);
    copyUrlRef.current = url;
    setCopyFallback({ result, url });
    setFileStatus({
      code: 'COPY_FALLBACK',
      message: '浏览器未能直接复制，请在弹出的图片上右键复制或下载',
      tone: 'neutral',
    });
    eventsRef.current?.onCopyFallbackShown?.({ reason });
  };

  // ---- Data entry ----

  const applyPrepared = useCallback(
    (
      update: PendingUpdate,
      snapshot: UndoSnapshot,
      replaced: boolean,
      confirmed: boolean,
    ): void => {
      const { prepared, built, table, mode } = update;
      setChart({ config: prepared.config, view: prepared.view });
      setData({
        table,
        committed: table,
        issues: null,
        notices: built.notices,
        draftFromPaste: false,
      });
      setOrigin('user');
      setPending(null);
      const lines = [
        ...(replaced
          ? [`已生成图表：${prepared.config.data.items.length} 个项目。`]
          : prepared.report === null
            ? ['数据已更新。']
            : ['数据已更新。', ...update.lines]),
        HISTORY_RESET_NOTE,
      ];
      setLastUpdate({ lines, undo: snapshot });
      setFileStatus({
        code: replaced ? 'CHART_CREATED' : 'DATA_UPDATED',
        message: replaced ? '已根据粘贴的数据生成图表' : '数据已更新',
        tone: 'success',
      });
      reportDataApplied(mode, replaced, prepared, confirmed);
    },
    [reportDataApplied],
  );

  const commitTable = (table: PanelTable, mode: UpdateMode): void => {
    const replacing = origin === 'example' && mode === 'paste';
    const built = buildTable(table, {
      createId,
      ...(config.locale === undefined ? {} : { locale: config.locale }),
    });
    if (!built.ok) {
      setData(current => ({
        ...current,
        table,
        issues: issueSummary(built.issues, built.totalIssueCount),
        draftFromPaste: mode === 'paste',
      }));
      setFileStatus({
        code: 'IMPORT_FAILED',
        message: `数据有 ${built.totalIssueCount} 处问题，图表未更新`,
        tone: 'error',
      });
      reportImportFailed(mode === 'paste' ? 'paste' : 'panel', built.issues, built.totalIssueCount);
      return;
    }
    const prepared = prepareDataUpdate(chart, built, {
      mode: replacing ? 'replace' : 'update',
      title: replacing ? undefined : title,
    });
    const nextTable = tableFromBuild(table, built);
    const snapshot: UndoSnapshot = { chart, data, origin };
    const exampleEdited =
      replacing &&
      (JSON.stringify(config) !== initialConfigSnapshot.current ||
        (viewSpec === undefined ? '' : serializeViewSpec(viewSpec)) !==
          initialViewSnapshot.current);
    const lines =
      prepared.report === null
        ? exampleEdited
          ? ['将用粘贴的数据替换当前示例，你在示例上做的分组、注释等修改不会保留。']
          : []
        : describeReconcileReport(prepared.report, config.data, prepared.config.data);
    const update: PendingUpdate = { prepared, built, table: nextTable, mode, lines };
    if (prepared.requiresConfirmation || exampleEdited) {
      setPending(update);
      setData(current => ({ ...current, table, issues: null }));
      setFileStatus({ code: 'UPDATE_PENDING', message: '数据更新待确认', tone: 'neutral' });
      return;
    }
    applyPrepared(update, snapshot, replacing, false);
  };

  /** A re-paste matches the user's own chart by name; an example is replaced instead. */
  const currentForPaste = (): { source: ChartConfig['data']; view: ViewSpec | undefined } | null =>
    origin === 'example' ? null : { source: config.data, view: viewSpec };

  const pasteText = (text: string): void => {
    if (pending !== null) {
      return;
    }
    const parsed = parseTableText(text);
    const chartType = data.table.chartType;
    if (parsed.issues.length > 0) {
      const table =
        parsed.cells.length > 0
          ? tableFromPaste(parsed.cells, chartType, currentForPaste())
          : data.table;
      setData(current => ({
        ...current,
        table,
        issues: issueSummary(parsed.issues.slice(0, 50), parsed.issues.length),
        draftFromPaste: parsed.cells.length > 0,
      }));
      setFileStatus({
        code: 'IMPORT_FAILED',
        message: '粘贴的内容无法识别为表格，图表未更新',
        tone: 'error',
      });
      reportImportFailed('paste', parsed.issues, parsed.issues.length);
      return;
    }
    commitTable(tableFromPaste(parsed.cells, chartType, currentForPaste()), 'paste');
  };

  const editTable = (next: PanelTable, mode: UpdateMode = 'panel'): void => {
    if (pending !== null) {
      return;
    }
    commitTable(next, data.draftFromPaste ? 'paste' : mode);
  };

  /** With an example shown, the type only applies to the next paste (spec R3: type first). */
  const changeChartType = (chartType: ImportChartType): void => {
    if (origin === 'example' && !data.draftFromPaste) {
      setData(current => ({ ...current, table: setChartType(current.table, chartType) }));
      return;
    }
    editTable(setChartType(data.table, chartType), 'chartType');
  };

  const applyPending = (): void => {
    if (pending === null) {
      return;
    }
    const replacing = origin === 'example' && pending.mode === 'paste';
    applyPrepared(
      pending,
      { chart, data: { ...data, table: data.committed, issues: null }, origin },
      replacing,
      true,
    );
  };

  const discardPending = (): void => {
    setPending(null);
    setData(current => ({
      ...current,
      table: current.committed,
      issues: null,
      draftFromPaste: false,
    }));
    setFileStatus({
      code: 'UPDATE_DISCARDED',
      message: '已放弃本次数据更新，图表未变',
      tone: 'neutral',
    });
  };

  const undoUpdate = (): void => {
    const undo = lastUpdate?.undo;
    if (undo === undefined || undo === null) {
      return;
    }
    setChart(undo.chart);
    setData({ ...undo.data, table: undo.data.committed, issues: null, draftFromPaste: false });
    setOrigin(undo.origin);
    setPending(null);
    setLastUpdate(null);
    setFileStatus({ code: 'UPDATE_UNDONE', message: '已撤销本次数据更新', tone: 'success' });
    eventsRef.current?.onDataUpdateUndone?.();
  };

  const commitTitle = (nextTitle: string): void => {
    const next = withChartTitle(config, nextTitle);
    if (next === config) {
      return;
    }
    setChart(current => ({ ...current, config: next }));
    setFileStatus({ code: 'TITLE_CHANGED', message: '图表标题已更新', tone: 'success' });
  };

  // ---- Developer tools (secondary) ----

  const applyChartConfig = (next: ChartConfig): void => {
    const retained =
      viewSpec !== undefined &&
      viewSpec.chartType === next.type &&
      validateViewSpec(viewSpec, next.data).ok
        ? viewSpec
        : initialViewOf(next);
    setChart({ config: next, view: retained });
    if (next.data !== config.data || next.type !== config.type) {
      const table = tableFromSource(next.data, chartTypeOf(next));
      setData({ table, committed: table, issues: null, notices: null, draftFromPaste: false });
      setPending(null);
      setLastUpdate(null);
    }
    setFileStatus({ code: 'CONFIG_APPLIED', message: '已应用图表配置', tone: 'success' });
  };

  const applyView = (next: ViewSpec): void => {
    setChart(current => ({ ...current, view: next }));
    setFileStatus({ code: 'VIEW_APPLIED', message: '已应用视图', tone: 'success' });
  };

  const downloadBlob = (blob: Blob, filename: string): void => {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const exportImage = async (format: 'svg' | 'png'): Promise<void> => {
    setBusy(format);
    setFileStatus({
      code: 'EXPORTING',
      message: `正在生成 ${format.toUpperCase()}`,
      tone: 'neutral',
    });
    try {
      const handle = editorRef.current;
      if (handle === null) {
        throw Object.assign(new Error('EXPORT_UNAVAILABLE'), { code: 'EXPORT_UNAVAILABLE' });
      }
      const result = await handle.exportImage(imageExportOptions(format, exportSettings, title));
      downloadBlob(result.blob, result.suggestedFilename);
      setFileStatus({
        code: `${format.toUpperCase()}_EXPORTED`,
        message: `已导出 ${format.toUpperCase()}（${result.width} × ${result.height}）`,
        tone: 'success',
      });
      reportExported(format);
    } catch (error) {
      reportExportFailed(format, error);
    } finally {
      setBusy(null);
    }
  };

  /** Runs synchronously inside the menu click (TDR-027-E). */
  const copyImage = (): void => {
    const handle = editorRef.current;
    if (handle === null) {
      reportExportFailed('copy', { code: 'EXPORT_UNAVAILABLE' });
      return;
    }
    setBusy('copy');
    setFileStatus({ code: 'COPYING', message: '正在复制图片', tone: 'neutral' });
    const exported = handle.exportImage(copyImageExportOptions(title));
    const copied: Promise<CopyImageOutcome> = writePngToClipboard(
      exported.then(result => result.blob),
    );
    void Promise.allSettled([exported, copied]).then(([exportOutcome, copyOutcome]) => {
      setBusy(null);
      if (exportOutcome.status === 'rejected') {
        reportExportFailed('copy', exportOutcome.reason);
        return;
      }
      const outcome = copyOutcome.status === 'fulfilled' ? copyOutcome.value : null;
      if (outcome !== null && outcome.ok) {
        setFileStatus({
          code: 'IMAGE_COPIED',
          message: '图片已复制，可直接粘贴到文档或聊天中',
          tone: 'success',
        });
        reportExported('copy');
        return;
      }
      reportCopyFallbackShown(exportOutcome.value, outcome?.reason ?? 'rejected');
    });
  };

  const closeCopyFallback = useCallback(() => {
    if (copyUrlRef.current !== null) {
      URL.revokeObjectURL(copyUrlRef.current);
      copyUrlRef.current = null;
    }
    setCopyFallback(null);
  }, []);

  const exportJson = (): void => {
    if (viewSpec === undefined) {
      setFileStatus({ code: 'EXPORT_UNAVAILABLE', message: '当前没有可导出的视图', tone: 'error' });
      return;
    }
    const blob = new Blob([serializeViewSpec(viewSpec)], { type: 'application/json' });
    downloadBlob(blob, `${config.data.datasetId}-view.json`);
    setFileStatus({
      code: 'JSON_EXPORTED',
      message: `已导出视图 JSON（revision ${viewSpec.revision}）`,
      tone: 'success',
    });
    reportExported('viewspec');
  };

  const importJson = async (event: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file === undefined) {
      return;
    }
    setBusy('import');
    setFileStatus({ code: 'IMPORTING', message: '正在校验视图文件', tone: 'neutral' });
    try {
      const parsed = parseViewSpec(await file.text(), config.data);
      if (!parsed.ok) {
        const issue = parsed.errors[0];
        setFileStatus({
          code: issue?.code ?? 'INVALID_VIEW_SPEC',
          message: `视图文件无法导入（${issue?.code ?? 'INVALID_VIEW_SPEC'}，${issue?.path ?? '/'}）`,
          tone: 'error',
        });
        return;
      }
      setChart(current => ({ ...current, view: parsed.value }));
      setFileStatus({
        code: 'VIEW_IMPORTED',
        message: `已导入视图（revision ${parsed.value.revision}）`,
        tone: 'success',
      });
    } catch {
      setFileStatus({
        code: 'INVALID_VIEW_SPEC',
        message: '视图文件无法读取（INVALID_VIEW_SPEC，/）',
        tone: 'error',
      });
    } finally {
      setBusy(null);
    }
  };

  const switchExample = (event: React.ChangeEvent<HTMLSelectElement>): void => {
    const nextExample = EXAMPLE_CATALOG.find(example => example.id === event.currentTarget.value);
    if (nextExample === undefined || nextExample.id === activeExample?.id) {
      return;
    }
    const currentViewSnapshot = viewSpec === undefined ? '' : serializeViewSpec(viewSpec);
    const hasEdits =
      origin === 'user' ||
      JSON.stringify(config) !== initialConfigSnapshot.current ||
      currentViewSnapshot !== initialViewSnapshot.current;
    if (hasEdits && !window.confirm('切换示例会替换当前图表的数据和视图，是否继续？')) {
      event.currentTarget.value = activeExample?.id ?? 'custom';
      return;
    }
    onNavigate(nextExample.workbenchHref);
  };

  // ---- Layout ----

  const toggleSide = (panel: 'data' | 'usage'): void => {
    if (sidePanel === panel) {
      setSidePanel(panel === 'usage' && !compact ? 'data' : null);
      const button = panel === 'usage' ? usageButtonRef : dataButtonRef;
      window.requestAnimationFrame(() => button.current?.focus());
    } else {
      setSidePanel(panel);
    }
  };

  const closeUsageGuide = (): void => toggleSide('usage');
  const closeDataPanel = (): void => {
    setSidePanel(null);
    window.requestAnimationFrame(() => dataButtonRef.current?.focus());
  };

  const reminder = unitExportReminder(title, data.notices);
  const dataOpen = sidePanel === 'data';
  const usageOpen = sidePanel === 'usage';
  const dataPanel = (variant: 'panel' | 'dialog'): React.JSX.Element => (
    <DataPanel
      variant={variant}
      table={data.table}
      isExample={origin === 'example'}
      issues={data.issues}
      notices={data.notices}
      pending={pending === null ? null : { lines: pending.lines }}
      lastUpdate={
        lastUpdate === null ? null : { lines: lastUpdate.lines, canUndo: lastUpdate.undo !== null }
      }
      title={title}
      onPasteText={pasteText}
      onCellCommit={(row, column, text) => editTable(setCell(data.table, row, column, text))}
      onInsertRow={index => editTable(insertRowAfter(data.table, index))}
      onDeleteRow={index => editTable(deleteRow(data.table, index))}
      onToggleSubtotal={index => editTable(toggleSubtotal(data.table, index))}
      onToggleHeader={value => editTable(setHasHeader(data.table, value))}
      onChartTypeChange={changeChartType}
      onApplyPending={applyPending}
      onDiscardPending={discardPending}
      onUndoUpdate={undoUpdate}
      onTitleCommit={commitTitle}
      onClose={closeDataPanel}
    />
  );

  return (
    <main className="playground" aria-label="TellPlot 在线工具">
      <header className="playground-filebar" aria-label="数据、导出与开发者工具">
        <div className="playground-filebar__actions">
          <button
            ref={dataButtonRef}
            className="playground-tool-button"
            type="button"
            aria-label={dataOpen ? '隐藏数据面板' : '显示数据面板'}
            aria-controls="playground-data-panel"
            aria-expanded={dataOpen}
            title={dataOpen ? '隐藏数据面板' : '显示数据面板'}
            onClick={() => toggleSide('data')}
          >
            <Table2 size={17} aria-hidden="true" />
            <span>数据</span>
          </button>
          <ExportMenu
            disabled={viewSpec === undefined}
            busy={busy !== null}
            settings={exportSettings}
            reminder={reminder}
            onSettingsChange={setExportSettings}
            onExportImage={format => void exportImage(format)}
            onCopyImage={copyImage}
            onExportViewSpec={exportJson}
          />
          <div
            className="playground-file-status"
            data-tone={fileStatus.tone}
            data-status={fileStatus.code}
            role="status"
            aria-label="文件状态"
            aria-live="polite"
            aria-atomic="true"
          >
            <span>{fileStatus.message}</span>
          </div>
        </div>
        <div
          className="playground-filebar__actions playground-filebar__developer"
          aria-label="开发者工具"
        >
          <label className="playground-example-switcher">
            <ChartNoAxesCombined size={17} aria-hidden="true" />
            <span>示例</span>
            <select
              aria-label="切换工作台示例"
              value={activeExample?.id ?? 'custom'}
              onChange={switchExample}
            >
              {activeExample === undefined ? <option value="custom">当前测试数据</option> : null}
              {EXAMPLE_CATALOG.map(example => (
                <option key={example.id} value={example.id}>
                  {example.ordinal} {example.shortTitle}
                </option>
              ))}
            </select>
          </label>
          <button
            ref={usageButtonRef}
            className="playground-tool-button"
            type="button"
            aria-label={usageOpen ? '隐藏使用代码' : '显示使用代码'}
            aria-controls="playground-usage-guide"
            aria-expanded={usageOpen}
            title={usageOpen ? '隐藏使用代码' : '显示使用代码'}
            onClick={() => toggleSide('usage')}
          >
            <Code2 size={17} aria-hidden="true" />
            <span>代码</span>
          </button>
          <button
            className="playground-tool-button"
            type="button"
            aria-label="导入 ViewSpec"
            title="导入 ViewSpec"
            disabled={busy !== null}
            onClick={() => importInputRef.current?.click()}
          >
            <FileUp size={17} aria-hidden="true" />
            <span>导入视图</span>
          </button>
          <input
            ref={importInputRef}
            className="playground-visually-hidden"
            type="file"
            accept="application/json,.json"
            aria-label="导入 ViewSpec 文件"
            onChange={event => void importJson(event)}
          />
        </div>
      </header>
      <div className="playground-workspace" data-usage-open={sidePanel !== null && !compact}>
        {usageOpen && !compact ? (
          <UsageGuide
            id="playground-usage-guide"
            variant="panel"
            config={config}
            view={viewSpec ?? null}
            onApplyConfig={applyChartConfig}
            onApplyView={applyView}
            onClose={closeUsageGuide}
          />
        ) : null}
        {dataOpen && !compact ? (
          <div className="playground-usage-sidebar playground-data-sidebar">
            {dataPanel('panel')}
          </div>
        ) : null}
        <div className="playground-editor-surface">
          <ChartEditor
            ref={editorRef}
            config={config}
            {...(viewSpec === undefined ? {} : { view: viewSpec })}
            onViewChange={reportViewEdited}
          />
        </div>
      </div>
      {usageOpen && compact ? (
        <UsageGuide
          id="playground-usage-guide"
          variant="dialog"
          config={config}
          view={viewSpec ?? null}
          onApplyConfig={applyChartConfig}
          onApplyView={applyView}
          onClose={closeUsageGuide}
        />
      ) : null}
      {dataOpen && compact ? (
        <div
          className="playground-usage-dialog playground-data-dialog"
          role="dialog"
          aria-label="数据"
        >
          {dataPanel('dialog')}
        </div>
      ) : null}
      {copyFallback !== null ? (
        <CopyFallbackDialog
          url={copyFallback.url}
          width={copyFallback.result.width}
          height={copyFallback.result.height}
          onDownload={() =>
            downloadBlob(copyFallback.result.blob, copyFallback.result.suggestedFilename)
          }
          onClose={closeCopyFallback}
        />
      ) : null}
    </main>
  );
}
