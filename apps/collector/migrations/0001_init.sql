-- TellPlot 匿名度量：事件表（TDR-027-A）。
-- 只保存匿名标识、白名单事件、枚举/分桶属性、构建版本，以及服务端按 Asia/Shanghai 写入的日期与 ISO 周。
-- 不保存精确时间、IP、User-Agent、referrer、URL 或任何自由文本。事件保存 180 天后删除。
-- 邮箱表 `interest` 属于批次 C（T164），由后续迁移创建。

CREATE TABLE events (
  id INTEGER PRIMARY KEY,
  anon_id TEXT NOT NULL CHECK (
    length(anon_id) = 36
    AND anon_id GLOB '[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]-[0-9a-f][0-9a-f][0-9a-f][0-9a-f]-4[0-9a-f][0-9a-f][0-9a-f]-[89ab][0-9a-f][0-9a-f][0-9a-f]-[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]'
  ),
  event TEXT NOT NULL CHECK (length(event) BETWEEN 1 AND 40 AND event NOT GLOB '*[^a-z_]*'),
  props TEXT NOT NULL CHECK (json_valid(props) AND json_type(props) = 'object' AND length(props) <= 512),
  app_version TEXT NOT NULL CHECK (
    length(app_version) BETWEEN 7 AND 40 AND app_version NOT GLOB '*[^0-9a-f]*'
  ),
  day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  iso_week TEXT NOT NULL CHECK (iso_week GLOB '[0-9][0-9][0-9][0-9]-W[0-5][0-9]')
);

CREATE INDEX events_day ON events (day);
CREATE INDEX events_event_anon ON events (event, anon_id);
CREATE INDEX events_anon_week ON events (anon_id, iso_week);
