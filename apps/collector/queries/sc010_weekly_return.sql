-- SC-010：8 周内在 2 个或以上不同 ISO 自然周使用的匿名标识数（目标 ≥ 30）。
-- 窗口：批次 A 上线日（Asia/Shanghai 自然日）起连续 8 周，即上线日至上线日 + 55 天（含两端，共 56 天）。
--   上线日不是周一时，窗口会跨 9 个 ISO 周的一部分；按 ISO 周计数，口径不变。
-- 使用事件：chart_created、data_updated、view_edited、chart_reopened、exported；只打开页面不算使用。
-- 执行前：把下面的 __LAUNCH_DAY__ 替换为带引号的上线日，例如 '2026-12-08'。
--   未替换时查询会报错（no such column），不会静默返回 0。launch_day_valid = 0 表示日期写法不对。
-- 执行：npx wrangler@<固定版本> d1 execute tellplot-collector --remote --file queries/sc010_weekly_return.sql
WITH params AS (
  SELECT __LAUNCH_DAY__ AS launch_day
),
win AS (
  SELECT
    launch_day AS start_day,
    date(launch_day, '+55 days') AS end_day,
    date(launch_day) IS launch_day AS launch_day_valid
  FROM params
),
usage_weeks AS (
  SELECT DISTINCT e.anon_id, e.iso_week
  FROM events AS e, win AS w
  WHERE e.event IN ('chart_created', 'data_updated', 'view_edited', 'chart_reopened', 'exported')
    AND e.day BETWEEN w.start_day AND w.end_day
),
per_user AS (
  SELECT anon_id, count(*) AS weeks
  FROM usage_weeks
  GROUP BY anon_id
)
SELECT
  w.start_day AS window_start,
  w.end_day AS window_end,
  w.launch_day_valid,
  (SELECT count(*) FROM per_user WHERE weeks >= 2) AS returning_users,
  (SELECT count(*) FROM per_user) AS active_users
FROM win AS w;
