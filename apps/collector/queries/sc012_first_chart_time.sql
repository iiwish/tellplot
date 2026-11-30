-- SC-012（近似指标）：首次 chart_created(source=paste) 事件中耗时分桶为 <30s 或 30-60s 的占比。
-- 只统计 first = true 的粘贴成图事件；不包含“是否阅读文档”的判断。
-- 范围：表中现存的全部事件（保留期 180 天）。
-- 执行：npx wrangler@<固定版本> d1 execute tellplot-collector --remote --file queries/sc012_first_chart_time.sql
WITH first_paste AS (
  SELECT json_extract(props, '$.elapsed') AS elapsed
  FROM events
  WHERE event = 'chart_created'
    AND json_extract(props, '$.source') = 'paste'
    AND json_extract(props, '$.first') IS 1
)
SELECT
  count(*) AS first_paste_charts,
  coalesce(sum(elapsed IN ('<30s', '30-60s')), 0) AS within_60s,
  CASE
    WHEN count(*) = 0 THEN NULL
    ELSE round(100.0 * sum(elapsed IN ('<30s', '30-60s')) / count(*), 1)
  END AS percent_within_60s,
  coalesce(sum(elapsed = '<30s'), 0) AS bucket_under_30s,
  coalesce(sum(elapsed = '30-60s'), 0) AS bucket_30_60s,
  coalesce(sum(elapsed = '60-120s'), 0) AS bucket_60_120s,
  coalesce(sum(elapsed = '>120s'), 0) AS bucket_over_120s,
  coalesce(sum(elapsed = 'none'), 0) AS bucket_none
FROM first_paste;
