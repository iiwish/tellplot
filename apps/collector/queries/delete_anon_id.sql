-- 删除某个匿名标识的全部事件：用于上线冒烟后删除冒烟数据（T158），或处理用户提供匿名标识的删除请求。
-- 执行前：把下面的 __ANON_ID__ 替换为带引号的匿名标识，例如 '3b241101-e2bb-4255-8caf-4136c566a962'。
--   未替换时语句会报错（no such column），不会误删。
-- 执行：npx wrangler@<固定版本> d1 execute tellplot-collector --remote --file queries/delete_anon_id.sql
DELETE FROM events
WHERE anon_id = __ANON_ID__;
