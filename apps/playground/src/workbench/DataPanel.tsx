import { ClipboardPaste, Plus, Trash2, Undo2, X } from 'lucide-react';
import { memo, useId, useMemo, useState } from 'react';

import { describeImportIssue, type ImportIssue } from '../import/importErrors';
import {
  appendUnitToTitle,
  type ImportChartType,
  type ImportNotices,
} from '../import/tableToChart';
import { dataRowCount, headerOffset, tableWidth, type PanelTable } from './panelTable';
import { displayUnitText, exponentText, titleMentionsUnit } from './reportText';

export interface DataPanelIssues {
  readonly list: readonly ImportIssue[];
  readonly total: number;
}

export interface DataPanelPending {
  readonly lines: readonly string[];
}

export interface DataPanelUpdate {
  readonly lines: readonly string[];
  readonly canUndo: boolean;
}

export interface DataPanelProps {
  readonly variant: 'panel' | 'dialog';
  readonly table: PanelTable;
  readonly isExample: boolean;
  readonly issues: DataPanelIssues | null;
  readonly notices: ImportNotices | null;
  readonly pending: DataPanelPending | null;
  readonly lastUpdate: DataPanelUpdate | null;
  readonly title: string | undefined;
  readonly onPasteText: (text: string) => void;
  readonly onCellCommit: (row: number, column: number, text: string) => void;
  readonly onInsertRow: (dataIndex: number) => void;
  readonly onDeleteRow: (dataIndex: number) => void;
  readonly onToggleSubtotal: (dataIndex: number) => void;
  readonly onToggleHeader: (hasHeader: boolean) => void;
  readonly onChartTypeChange: (chartType: ImportChartType) => void;
  readonly onApplyPending: () => void;
  readonly onDiscardPending: () => void;
  readonly onUndoUpdate: () => void;
  readonly onTitleCommit: (title: string) => void;
  readonly onClose: () => void;
}

const CHART_TYPES: readonly { readonly value: ImportChartType; readonly label: string }[] = [
  { value: 'waterfall', label: '瀑布图' },
  { value: 'column', label: '柱状图' },
  { value: 'bar', label: '条形图' },
];

const key = (row: number, column: number): string => `${row}:${column}`;

interface CellMarks {
  readonly invalidCells: ReadonlySet<string>;
  readonly invalidRows: ReadonlySet<number>;
  readonly invalidColumns: ReadonlySet<number>;
  readonly dashZero: ReadonlySet<string>;
  readonly converted: ReadonlyMap<string, string>;
}

function cellMarks(issues: DataPanelIssues | null, notices: ImportNotices | null): CellMarks {
  const invalidCells = new Set<string>();
  const invalidRows = new Set<number>();
  const invalidColumns = new Set<number>();
  for (const issue of issues?.list ?? []) {
    if (issue.row !== undefined && issue.column !== undefined) {
      invalidCells.add(key(issue.row, issue.column));
    } else if (issue.row !== undefined) {
      invalidRows.add(issue.row);
    } else if (issue.column !== undefined) {
      invalidColumns.add(issue.column);
    }
  }
  return {
    invalidCells,
    invalidRows,
    invalidColumns,
    dashZero: new Set((notices?.dashZeroCells ?? []).map(cell => key(cell.row, cell.column))),
    converted: new Map(
      (notices?.conversions ?? []).map(cell => [key(cell.row, cell.column), cell.decimal]),
    ),
  };
}

interface CellInputProps {
  readonly value: string;
  readonly label: string;
  readonly invalid: boolean;
  readonly onCommit: (text: string) => void;
}

/** Keeps a local draft and commits on blur or Enter, so each keystroke is not a data update. */
function CellInput({ value, label, invalid, onCommit }: CellInputProps): React.JSX.Element {
  const [draft, setDraft] = useState(value);
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setDraft(value);
  }
  const commit = (): void => {
    if (draft !== value) {
      onCommit(draft);
    }
  };
  return (
    <input
      className="playground-data-cell"
      type="text"
      value={draft}
      aria-label={label}
      aria-invalid={invalid}
      spellCheck={false}
      onChange={event => setDraft(event.currentTarget.value)}
      onBlur={commit}
      onKeyDown={event => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commit();
        } else if (event.key === 'Escape') {
          setDraft(value);
        }
      }}
    />
  );
}

function columnName(table: PanelTable, column: number): string {
  if (column === 0) {
    return '项目名称';
  }
  const header = table.hasHeader ? (table.cells[0]?.[column] ?? '').trim() : '';
  return header.length > 0 ? header : `第 ${column + 1} 列`;
}

function NoticeList({
  notices,
  title,
  onTitleCommit,
}: {
  readonly notices: ImportNotices;
  readonly title: string | undefined;
  readonly onTitleCommit: (title: string) => void;
}): React.JSX.Element | null {
  const items: React.JSX.Element[] = [];
  const unitTitle = appendUnitToTitle(title, notices);
  const showUnitAction = unitTitle !== null && !titleMentionsUnit(title, notices);
  const unitButton = showUnitAction ? (
    <button
      type="button"
      className="playground-link-button"
      onClick={() => onTitleCommit(unitTitle)}
    >
      在标题中注明单位
    </button>
  ) : null;
  if (notices.displayUnit !== null) {
    items.push(
      <li key="unit">
        <span>{displayUnitText(notices.displayUnit)}</span>
        {unitButton}
      </li>,
    );
  }
  if (notices.percentColumns.length > 0) {
    items.push(
      <li key="percent">
        <span>
          百分数列：{notices.percentColumns.map(column => column.label).join('、')}
          （图上数字不带 %）
        </span>
        {notices.displayUnit === null ? unitButton : null}
      </li>,
    );
  }
  if (notices.mixedPercentSeries) {
    items.push(
      <li key="mixed" data-tone="warning">
        百分数与非百分数序列共用同一数值轴，比较可能误导。建议在对应表头中注明 %。
      </li>,
    );
  }
  if (notices.dashZeroCells.length > 0) {
    items.push(
      <li key="dash">{notices.dashZeroCells.length} 个显示为横线的单元格已按 0 处理。</li>,
    );
  }
  if (notices.conversions.length > 0) {
    const units = notices.convertedUnits
      .map(unit => `${unit.unit} = ${exponentText(unit.exponent)}`)
      .join('，');
    items.push(
      <li key="converted">
        已换算：单位不一致，{notices.conversions.length} 个单元格已换算为基础数值（{units}）。
      </li>,
    );
  }
  if (items.length === 0) {
    return null;
  }
  return (
    <ul className="playground-data-notices" aria-label="数据提示">
      {items}
    </ul>
  );
}

function DataPanelView(props: DataPanelProps): React.JSX.Element {
  const { table, issues, notices, pending, lastUpdate } = props;
  const headingId = useId();
  const [pasteDraft, setPasteDraft] = useState('');
  const [titleDraft, setTitleDraft] = useState(props.title ?? '');
  const [shownTitle, setShownTitle] = useState(props.title ?? '');
  if (shownTitle !== (props.title ?? '')) {
    setShownTitle(props.title ?? '');
    setTitleDraft(props.title ?? '');
  }
  const marks = useMemo(() => cellMarks(issues, notices), [issues, notices]);
  const width = tableWidth(table);
  const offset = headerOffset(table);
  const rows = dataRowCount(table);
  const locked = pending !== null;

  const commitTitle = (): void => {
    if (titleDraft.trim() !== (props.title ?? '')) {
      props.onTitleCommit(titleDraft);
    }
  };

  return (
    <section
      id="playground-data-panel"
      className="playground-data-panel"
      data-variant={props.variant}
      aria-labelledby={headingId}
    >
      <header className="playground-data-header">
        <h2 id={headingId}>数据</h2>
        <button
          type="button"
          className="playground-icon-button"
          aria-label="关闭数据面板"
          title="关闭数据面板"
          onClick={props.onClose}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </header>
      <div className="playground-data-body">
        <fieldset className="playground-data-types" disabled={locked}>
          <legend>图表类型</legend>
          {CHART_TYPES.map(option => (
            <label key={option.value}>
              <input
                type="radio"
                name={`${headingId}-chart-type`}
                value={option.value}
                checked={table.chartType === option.value}
                onChange={() => props.onChartTypeChange(option.value)}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </fieldset>

        <div className="playground-data-paste">
          <label htmlFor={`${headingId}-paste`}>粘贴表格数据</label>
          <textarea
            id={`${headingId}-paste`}
            value={pasteDraft}
            rows={3}
            disabled={locked}
            placeholder="在 Excel 或 WPS 中选中表格（首列为项目名称，其余列为数值），复制后在这里粘贴"
            onChange={event => setPasteDraft(event.currentTarget.value)}
            onPaste={event => {
              const text = event.clipboardData.getData('text/plain');
              if (text.length === 0) {
                return;
              }
              event.preventDefault();
              setPasteDraft('');
              props.onPasteText(text);
            }}
          />
          {pasteDraft.trim().length > 0 ? (
            <button
              type="button"
              className="playground-tool-button"
              disabled={locked}
              onClick={() => {
                props.onPasteText(pasteDraft);
                setPasteDraft('');
              }}
            >
              <ClipboardPaste size={15} aria-hidden="true" />
              <span>生成图表</span>
            </button>
          ) : null}
          {props.isExample ? (
            <p className="playground-data-hint">
              当前为示例数据。先选择图表类型，再粘贴你的表格，即可替换为自己的图表。
            </p>
          ) : null}
        </div>

        <label className="playground-data-title">
          <span>图表标题</span>
          <input
            type="text"
            value={titleDraft}
            placeholder="未命名图表（也用作导出文件名）"
            onChange={event => setTitleDraft(event.currentTarget.value)}
            onBlur={commitTitle}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault();
                commitTitle();
              }
            }}
          />
        </label>

        {pending !== null ? (
          <div className="playground-data-report" role="alert" aria-label="数据更新报告">
            <strong>这次数据更新会影响图上的编辑，请确认：</strong>
            <ul>
              {pending.lines.map(line => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <div className="playground-data-actions">
              <button
                type="button"
                className="playground-tool-button playground-tool-button--primary"
                onClick={props.onApplyPending}
              >
                应用更新
              </button>
              <button
                type="button"
                className="playground-tool-button"
                onClick={props.onDiscardPending}
              >
                放弃
              </button>
            </div>
          </div>
        ) : null}

        {issues !== null ? (
          <div className="playground-data-issues" role="alert" aria-label="数据问题">
            <strong>
              无法生成图表，共 {issues.total} 处问题
              {issues.total > issues.list.length ? `（显示前 ${issues.list.length} 处）` : ''}
              。图表保持上一次的状态。
            </strong>
            <ul>
              {issues.list.map((issue, index) => (
                <li key={`${issue.code}-${issue.row ?? ''}-${issue.column ?? ''}-${index}`}>
                  {describeImportIssue(issue)}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {lastUpdate !== null && pending === null && issues === null ? (
          <div className="playground-data-summary" role="status" aria-label="数据更新摘要">
            <ul>
              {lastUpdate.lines.map(line => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            {lastUpdate.canUndo ? (
              <button
                type="button"
                className="playground-tool-button"
                title="恢复更新前的数据与视图；更新后在图上的修改也会一并撤回"
                onClick={props.onUndoUpdate}
              >
                <Undo2 size={15} aria-hidden="true" />
                <span>撤销本次数据更新</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {notices !== null && pending === null ? (
          <NoticeList notices={notices} title={props.title} onTitleCommit={props.onTitleCommit} />
        ) : null}

        {width > 0 ? (
          <>
            <label className="playground-data-header-toggle">
              <input
                type="checkbox"
                checked={table.hasHeader}
                disabled={locked}
                onChange={event => props.onToggleHeader(event.currentTarget.checked)}
              />
              <span>首行是表头</span>
            </label>
            <div className="playground-data-table-wrap">
              <table className="playground-data-table" aria-label="图表数据">
                <thead>
                  <tr>
                    <th scope="col">行</th>
                    {Array.from({ length: width }, (_, column) => (
                      <th
                        key={column}
                        scope="col"
                        aria-invalid={marks.invalidColumns.has(column + 1) || undefined}
                      >
                        {table.hasHeader ? (
                          column === 0 ? (
                            <span className="playground-data-header-label">
                              {table.cells[0]?.[0] || '项目名称'}
                            </span>
                          ) : (
                            <CellInput
                              value={table.cells[0]?.[column] ?? ''}
                              label={`表头，第 ${column + 1} 列`}
                              invalid={marks.invalidCells.has(key(1, column + 1))}
                              onCommit={text => props.onCellCommit(0, column, text)}
                            />
                          )
                        ) : (
                          <span className="playground-data-header-label">
                            {column === 0 ? '项目名称' : `第 ${column + 1} 列`}
                          </span>
                        )}
                      </th>
                    ))}
                    {table.chartType === 'waterfall' ? <th scope="col">角色</th> : null}
                    <th scope="col">
                      <span className="playground-visually-hidden">操作</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: rows }, (_, dataIndex) => {
                    const matrixRow = dataIndex + offset;
                    const tableRow = matrixRow + 1;
                    const cells = table.cells[matrixRow] ?? [];
                    const rowInvalid = marks.invalidRows.has(tableRow);
                    return (
                      <tr
                        key={`${table.rowIds[dataIndex] ?? 'new'}-${dataIndex}`}
                        data-invalid={rowInvalid || undefined}
                      >
                        <th scope="row">{tableRow}</th>
                        {Array.from({ length: width }, (_, column) => {
                          const cellKey = key(tableRow, column + 1);
                          const invalid =
                            rowInvalid ||
                            marks.invalidCells.has(cellKey) ||
                            marks.invalidColumns.has(column + 1);
                          const converted = marks.converted.get(cellKey);
                          return (
                            <td key={column} data-invalid={invalid || undefined}>
                              <CellInput
                                value={cells[column] ?? ''}
                                label={`第 ${tableRow} 行，${columnName(table, column)}`}
                                invalid={invalid}
                                onCommit={text => props.onCellCommit(matrixRow, column, text)}
                              />
                              {marks.dashZero.has(cellKey) ? (
                                <span className="playground-data-mark">按 0 处理</span>
                              ) : null}
                              {converted !== undefined ? (
                                <span className="playground-data-mark">
                                  已换算 {cells[column]} → {converted}
                                </span>
                              ) : null}
                            </td>
                          );
                        })}
                        {table.chartType === 'waterfall' ? (
                          <td className="playground-data-role">
                            {dataIndex === 0 ? (
                              '起点'
                            ) : dataIndex === rows - 1 ? (
                              '终点'
                            ) : (
                              <label>
                                <input
                                  type="checkbox"
                                  checked={table.subtotalRows.includes(dataIndex)}
                                  disabled={locked}
                                  onChange={() => props.onToggleSubtotal(dataIndex)}
                                />
                                <span>小计</span>
                              </label>
                            )}
                          </td>
                        ) : null}
                        <td className="playground-data-row-actions">
                          <button
                            type="button"
                            className="playground-icon-button"
                            aria-label={`在第 ${tableRow} 行下方插入行`}
                            title="在下方插入行"
                            disabled={locked}
                            onClick={() => props.onInsertRow(dataIndex)}
                          >
                            <Plus size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="playground-icon-button"
                            aria-label={`删除第 ${tableRow} 行`}
                            title="删除此行"
                            disabled={locked || rows <= 1}
                            onClick={() => props.onDeleteRow(dataIndex)}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}

/** Data entry for the current chart (spec R4, R5): edits here are data, never chart commands. */
export const DataPanel = memo(DataPanelView);
