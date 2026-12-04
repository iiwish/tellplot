-- 保留期清理：删除已满 180 天的事件，保留最近 180 个 Asia/Shanghai 自然日（含今天）。
-- Worker 的每日 Cron 会执行同一规则（src/storage.ts 的 DELETE_EXPIRED_EVENTS_SQL）；本文件用于手动执行。
-- date('now', '+8 hours') 为上海今天（上海固定 UTC+8，无夏令时）。
-- 执行：npx wrangler@<固定版本> d1 execute tellplot-collector --remote --file queries/retention_cleanup.sql
DELETE FROM events
WHERE day <= date('now', '+8 hours', '-180 days');
