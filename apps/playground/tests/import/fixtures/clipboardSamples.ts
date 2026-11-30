/**
 * Clipboard `text/plain` samples modeled on Excel / WPS copy output.
 *
 * Excel writes CRLF row terminators, a trailing CRLF after the last row, tab cell separators and
 * quotes only cells that contain a tab, line break or quote. WPS is modeled with LF terminators.
 * These strings are synthesized from the documented clipboard format and the spec R1/R2 examples;
 * they are not byte-for-byte captures from a specific Excel/WPS build.
 */

/** Waterfall with a header, thousands separators and an accounting negative. */
export const EXCEL_WATERFALL =
  '项目\t金额（万元）\r\n' +
  '期初收入\t1,200.50\r\n' +
  '新客户\t320\r\n' +
  '流失\t(85.5)\r\n' +
  '期末收入\t1,435\r\n';

/** Accounting format: padded cells, currency prefix and the zero rendered as a dash. */
export const EXCEL_ACCOUNTING =
  '项目\t本期\r\n' +
  '收入\t ¥1,200.00 \r\n' +
  '补贴\t ¥ -   \r\n' +
  '成本\t -¥300.00 \r\n' +
  '其他\t -   \r\n';

/**
 * Accounting format whose fill renders as spaces between the currency symbol and the number
 * (synthesized, not a byte-for-byte capture).
 */
export const EXCEL_ACCOUNTING_SPACED =
  '项目\t本期\r\n' +
  '收入\t ¥ 1,234.00 \r\n' +
  '退款\t ¥ (1,234.00)\r\n' +
  '运费\t $   1,234.00 \r\n' +
  '补贴\t ¥ -   \r\n';

/** Percentage format column. */
export const EXCEL_PERCENT =
  '地区\t毛利率\r\n' + '华东\t12.5%\r\n' + '华北\t(3.2%)\r\n' + '华南\t0.0%\r\n';

/** Custom number format `0.0"万"`. */
export const EXCEL_WAN =
  '地区\t收入\r\n' + '华东\t12.5万\r\n' + '华北\t8.0万\r\n' + '华南\t0.0万\r\n';

/** Custom number format `#,##0,"K"`. */
export const EXCEL_THOUSANDS_K = 'Region\tRevenue\r\n' + 'East\t1,250K\r\n' + 'West\t980k\r\n';

/** Two series with a quoted multi-line label and an escaped quote. */
export const EXCEL_TWO_SERIES =
  '地区\t2025 年\t2026 年\r\n' +
  '"华东\n（含上海）"\t1,200\t1,350\r\n' +
  '"""重点""区域"\t800\t760\r\n' +
  '华南\t500\t620\r\n';

/** Four series copied from WPS (LF terminators, no trailing line break). */
export const WPS_FOUR_SERIES =
  '产品\tQ1\tQ2\tQ3\tQ4\n' + 'A\t10\t12\t9\t15\n' + 'B\t7\t8\t11\t6\n' + 'C\t3\t-\t4\t5';

/** A selection that included two blank trailing columns and blank trailing rows. */
export const EXCEL_TRAILING_BLANKS =
  '项目\t金额\t\t\r\n' + '收入\t100\t\t\r\n' + '\t\t\t\r\n\t\t\t\r\n';
