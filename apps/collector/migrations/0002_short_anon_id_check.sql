-- 0001 的 anon_id 校验用了一个 251 字节的 GLOB 模式。D1 把 LIKE 与 GLOB 的模式限制在 50 字节以内，
-- 超过时语句在运行期失败，所以 0001 建出的表无法写入任何事件。
-- SQLite 不能修改已有的 CHECK，这里重建事件表：列、其余约束与索引不变，只把 anon_id 的校验拆成
-- 等价的短条件（小写 UUID v4：长度 36；只含 0-9a-f 与连字符；连字符恰好在第 9、14、19、24 位；
-- 版本位为 4；变体位为 8、9、a、b）。已有数据原样迁入。

CREATE TABLE events_new (
  id INTEGER PRIMARY KEY,
  anon_id TEXT NOT NULL CHECK (
    length(anon_id) = 36
    AND anon_id NOT GLOB '*[^0-9a-f-]*'
    AND length(replace(anon_id, '-', '')) = 32
    AND substr(anon_id, 9, 1) = '-'
    AND substr(anon_id, 14, 1) = '-'
    AND substr(anon_id, 19, 1) = '-'
    AND substr(anon_id, 24, 1) = '-'
    AND substr(anon_id, 15, 1) = '4'
    AND substr(anon_id, 20, 1) IN ('8', '9', 'a', 'b')
  ),
  event TEXT NOT NULL CHECK (length(event) BETWEEN 1 AND 40 AND event NOT GLOB '*[^a-z_]*'),
  props TEXT NOT NULL CHECK (json_valid(props) AND json_type(props) = 'object' AND length(props) <= 512),
  app_version TEXT NOT NULL CHECK (
    length(app_version) BETWEEN 7 AND 40 AND app_version NOT GLOB '*[^0-9a-f]*'
  ),
  day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  iso_week TEXT NOT NULL CHECK (iso_week GLOB '[0-9][0-9][0-9][0-9]-W[0-5][0-9]')
);

INSERT INTO events_new (id, anon_id, event, props, app_version, day, iso_week)
SELECT id, anon_id, event, props, app_version, day, iso_week FROM events;

DROP TABLE events;

ALTER TABLE events_new RENAME TO events;

CREATE INDEX events_day ON events (day);
CREATE INDEX events_event_anon ON events (event, anon_id);
CREATE INDEX events_anon_week ON events (anon_id, iso_week);
