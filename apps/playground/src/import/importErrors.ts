/**
 * Import error codes and their Chinese explanations (spec R4).
 *
 * The codes are also the closed enum reported by the `import_failed.code` telemetry property, so a
 * code must never carry user content. Cell text, row and column live on {@link ImportIssue}.
 */
export const IMPORT_ERROR_CODES = [
  // R1 clipboard table structure
  'EMPTY_TABLE',
  'UNCLOSED_QUOTE',
  'MALFORMED_QUOTE',
  'BLANK_ROW',
  'TOO_MANY_ROWS',
  'EMPTY_LABEL',
  // R2 cell numbers
  'EMPTY_CELL',
  'UNRECOGNIZED_NUMBER',
  'SCIENTIFIC_NOTATION',
  'INVALID_GROUPING',
  'COMMA_DECIMAL',
  'MULTIPLE_SIGNS',
  'SPREADSHEET_ERROR',
  'AMBIGUOUS_UNIT',
  'UNKNOWN_SUFFIX',
  'FORMAT_CONFLICT',
  'OUT_OF_RANGE',
  // R2 table consistency
  'MIXED_PERCENT',
  // R3 table to chart
  'NO_DATA_ROWS',
  'NO_VALUE_COLUMN',
  'WATERFALL_COLUMN_COUNT',
  'TOO_MANY_SERIES',
  'WATERFALL_TOO_FEW_ROWS',
  'INVALID_ROLE',
  'DUPLICATE_LABEL',
  'EMPTY_SERIES_LABEL',
  'DUPLICATE_SERIES_LABEL',
  'ANCHOR_MISMATCH',
  'CHART_VALIDATION_FAILED',
] as const;

export type ImportErrorCode = (typeof IMPORT_ERROR_CODES)[number];

/** Chinese reason for each import error code. */
export const IMPORT_ERROR_MESSAGES: Readonly<Record<ImportErrorCode, string>> = {
  EMPTY_TABLE: '没有可导入的内容，请从表格中复制数据后粘贴。',
  UNCLOSED_QUOTE: '单元格以引号开头但引号没有闭合。',
  MALFORMED_QUOTE: '引号闭合后还有多余的字符。',
  BLANK_ROW: '数据中间有整行空白，请删除空行或补全数据。',
  TOO_MANY_ROWS: '超过 200 行数据上限，请减少行数后再粘贴。',
  EMPTY_LABEL: '项目名称为空。',
  EMPTY_CELL: '数值为空。空单元格不会当作 0，请填写数值。',
  UNRECOGNIZED_NUMBER: '无法识别为数值。',
  SCIENTIFIC_NOTATION: '不支持科学计数法，请在表格中改为常规数字格式后复制。',
  INVALID_GROUPING: '千分位分组不规整，逗号之间应恰好为 3 位数字。',
  COMMA_DECIMAL: '不支持用逗号作小数点，请改用“.”。',
  MULTIPLE_SIGNS: '正负号重复，或正负号与括号负数同时使用。',
  SPREADSHEET_ERROR: '这是表格公式的错误值，请先在表格中修正。',
  AMBIGUOUS_UNIT:
    '单位有歧义（M、B、bn 等在不同场合表示不同倍率）。请去掉单位后粘贴并把单位写进图表标题，或先换算为基础数值。',
  UNKNOWN_SUFFIX: '无法识别的单位或后缀。支持的单位：千、万、百万、千万、亿、K。',
  FORMAT_CONFLICT: '格式冲突：百分号不能与货币符号或单位同时使用，“元”不能与货币符号同时使用。',
  OUT_OF_RANGE: '数值超出可支持的范围。',
  MIXED_PERCENT: '同一列中有的数值带百分号、有的不带，请统一。',
  NO_DATA_ROWS: '没有数据行。',
  NO_VALUE_COLUMN: '至少需要两列：第一列为项目名称，其余列为数值。',
  WATERFALL_COLUMN_COUNT: '瀑布图只能有 1 个数值列。',
  TOO_MANY_SERIES: '柱状图和条形图最多支持 4 个数值列。',
  WATERFALL_TOO_FEW_ROWS: '瀑布图至少需要起点和终点两行。',
  INVALID_ROLE: '只有首行和末行之间的行可以标为小计。',
  DUPLICATE_LABEL: '项目名称重复。',
  EMPTY_SERIES_LABEL: '序列名称（表头）为空。',
  DUPLICATE_SERIES_LABEL: '序列名称（表头）重复。',
  ANCHOR_MISMATCH: '小计或终点不等于前面的累计值。',
  CHART_VALIDATION_FAILED: '数据未通过图表校验。',
};

/** One locatable import problem. Rows and columns are 1-based positions in the pasted table. */
export interface ImportIssue {
  readonly code: ImportErrorCode;
  readonly row?: number;
  readonly column?: number;
  readonly columnLabel?: string;
  readonly raw?: string;
  readonly details?: Readonly<Record<string, string | number>>;
}

/** Maximum number of issues returned to the data panel at once (spec R4). */
export const IMPORT_ISSUE_LIMIT = 50;

/** Formats an issue as one Chinese sentence: position, original text and reason. */
export function describeImportIssue(issue: ImportIssue): string {
  const position: string[] = [];
  if (issue.row !== undefined) {
    position.push(`第 ${issue.row} 行`);
  }
  if (issue.column !== undefined) {
    position.push(
      issue.columnLabel === undefined
        ? `第 ${issue.column} 列`
        : `第 ${issue.column} 列（${issue.columnLabel}）`,
    );
  } else if (issue.columnLabel !== undefined) {
    position.push(`“${issue.columnLabel}”列`);
  }
  const prefix = position.length === 0 ? '' : `${position.join('')}：`;
  const raw = issue.raw === undefined ? '' : `“${issue.raw}”`;
  const separator = raw.length > 0 ? '，' : '';
  let reason = IMPORT_ERROR_MESSAGES[issue.code];
  const expected = issue.details?.['expected'];
  if (issue.code === 'ANCHOR_MISMATCH' && typeof expected === 'string') {
    reason = `${reason}按前面数值计算应为 ${expected}。`;
  }
  return `${prefix}${raw}${separator}${reason}`;
}
