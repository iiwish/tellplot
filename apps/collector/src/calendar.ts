/**
 * 服务端日期口径：`Asia/Shanghai` 自然日与 ISO 周。
 *
 * 上海自 1991 年起不实行夏令时，固定为 UTC+8，因此用固定偏移计算，不依赖运行时时区数据。
 */

const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0');
}

function formatUtcDay(date: Date): string {
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1, 2)}-${pad(date.getUTCDate(), 2)}`;
}

function parseDay(day: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (match === null) {
    throw new RangeError('day must be YYYY-MM-DD');
  }
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

/** 某一时刻在 `Asia/Shanghai` 的自然日，格式 `YYYY-MM-DD`。 */
export function shanghaiDay(instant: Date): string {
  return formatUtcDay(new Date(instant.getTime() + SHANGHAI_OFFSET_MS));
}

/** 自然日加减天数。 */
export function addDays(day: string, days: number): string {
  return formatUtcDay(new Date(parseDay(day).getTime() + days * DAY_MS));
}

/** 自然日所在的 ISO 8601 周，格式 `YYYY-Www`（周一为一周第一天，年份为 ISO 周年）。 */
export function isoWeekOfDay(day: string): string {
  const date = parseDay(day);
  const weekday = date.getUTCDay() === 0 ? 7 : date.getUTCDay();
  // 同一 ISO 周的周四决定 ISO 周年。
  const thursday = new Date(date.getTime() + (4 - weekday) * DAY_MS);
  const isoYear = thursday.getUTCFullYear();
  const firstDay = Date.UTC(isoYear, 0, 1);
  const week = Math.floor((thursday.getTime() - firstDay) / DAY_MS / 7) + 1;
  return `${pad(isoYear, 4)}-W${pad(week, 2)}`;
}
