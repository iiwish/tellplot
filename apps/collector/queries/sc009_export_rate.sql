-- SC-009：自带数据成图者中完成导出或复制图片的比例（目标 ≥ 40%）。
-- 分母：发生过 chart_created(source=paste) 的匿名标识数。
-- 分子：其中发生过 exported(format=png|svg|copy) 的匿名标识数；图表文件导出（format=file）不计入。
-- 范围：表中现存的全部事件（保留期 180 天）。不要求导出发生在成图之后，也不要求是同一张图。
-- 执行：npx wrangler@<固定版本> d1 execute tellplot-collector --remote --file queries/sc009_export_rate.sql
WITH paste_creators AS (
  SELECT DISTINCT anon_id
  FROM events
  WHERE event = 'chart_created' AND json_extract(props, '$.source') = 'paste'
),
image_exporters AS (
  SELECT DISTINCT anon_id
  FROM events
  WHERE event = 'exported' AND json_extract(props, '$.format') IN ('png', 'svg', 'copy')
),
counts AS (
  SELECT
    (SELECT count(*) FROM paste_creators) AS denominator,
    (
      SELECT count(*)
      FROM paste_creators
      WHERE anon_id IN (SELECT anon_id FROM image_exporters)
    ) AS numerator
)
SELECT
  denominator,
  numerator,
  CASE WHEN denominator = 0 THEN NULL ELSE round(100.0 * numerator / denominator, 1) END AS percent
FROM counts;
