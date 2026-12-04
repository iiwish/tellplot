# @tellplot/collector

TellPlot 在线工具（`https://tellplot.com`）的匿名度量接收端：一个 Cloudflare Worker + D1，
绑定在 `https://api.tellplot.com`。它不属于引擎，也不接收任何图表内容。决策见
`.ai-platform/docs/technology-decision-record.md` 的 TDR-027-A、D、I，行为规则见
`.ai-platform/specs/017-online-tool-phase-1/spec.md` 的 R9。

本包是 private workspace 包，不发布，没有运行时依赖。

## 目录

```text
apps/collector/
  src/contract.ts     # 事件白名单、属性枚举与分桶、校验函数；客户端与接收端共享的唯一事实源
  src/handler.ts      # 请求处理：Request → Response 纯函数，D1 与时钟以依赖注入
  src/storage.ts      # 写入语句、属性规范化、180 天保留期
  src/calendar.ts     # Asia/Shanghai 自然日与 ISO 周
  src/d1.ts           # D1 的最小本地接口声明（不引入 @cloudflare/workers-types）
  src/worker.ts       # Worker 入口：fetch 与每日 Cron 清理
  migrations/         # D1 建表 SQL
  queries/            # SC-009、SC-010、SC-012 统计查询，保留期清理与按匿名标识删除
  tests/              # Vitest（node 环境）
  wrangler.toml       # 部署配置占位
```

## 端点

只有 `POST /v1/events`（专业版邮箱端点 `POST /v1/interest` 属于批次 C 的 T164，尚未实现）。

| 条件 | 结果 |
| --- | --- |
| 路径不是 `/v1/events` | `404 NOT_FOUND` |
| `OPTIONS` 且 `Origin: https://tellplot.com` | `204`，CORS 预检通过 |
| `OPTIONS` 来自其他来源 | `403 ORIGIN_NOT_ALLOWED` |
| 其他方法（`GET`、`PUT` 等） | `405 METHOD_NOT_ALLOWED`，`Allow: POST, OPTIONS` |
| `Origin` 不是 `https://tellplot.com`（含缺失、`www`、`http`、Preview、本地） | `403 ORIGIN_NOT_ALLOWED` |
| `Content-Type` 不是 `text/plain`（允许 `;charset=...` 参数） | `415 UNSUPPORTED_CONTENT_TYPE` |
| 请求体超过 4096 字节（按 `Content-Length` 或流式计数） | `413 PAYLOAD_TOO_LARGE` |
| 非 UTF-8、非 JSON 或不符合闭合 schema | `400 INVALID_BODY`，整批不写入 |
| D1 写入失败 | `503 STORAGE_UNAVAILABLE` |
| 成功 | `204`，每个事件写一行 |

错误响应体只有固定错误码 `{"error":"..."}`，从不回显请求内容。接收端不写任何日志。

请求体格式（由 `serializeTelemetryBatch` 生成）：

```json
{
  "anonymousId": "3b241101-e2bb-4255-8caf-4136c566a962",
  "appVersion": "d6bd35a",
  "events": [
    { "event": "chart_created", "props": { "source": "paste", "family": "waterfall", "series": 1, "rows": "11-30", "first": true, "elapsed": "<30s" } }
  ]
}
```

- `anonymousId`：小写 v4 UUID（`crypto.randomUUID()`）。
- `appVersion`：构建提交短哈希，小写十六进制 7 至 40 位。
- `events`：1 至 20 个事件；每个事件只有 `event` 与 `props`，`props` 的键必须恰好是该事件定义的全部键。

## 数据口径

收集：白名单事件、枚举/布尔/分桶属性、匿名标识、构建版本，以及服务端按 `Asia/Shanghai` 写入的日期
（`day`，`YYYY-MM-DD`）与 ISO 周（`iso_week`，`YYYY-Www`）。

不收集：金额、项目名称、标签、序列名称、注释、图表与文件名称、任何自由文本、URL、referrer、IP、
User-Agent、cookie、屏幕尺寸、语言、时区与精确时间。接收端只读取 `Origin`、`Content-Type`、
`Content-Length` 三个请求头和请求体。Cloudflare 作为基础设施仍能看到连接 IP，但 Worker 不读取、不写入。

事件白名单（`src/contract.ts` 的 `EVENT_PROPERTY_SCHEMAS`）：

| 事件 | 属性 |
| --- | --- |
| `workbench_opened` | 无 |
| `chart_created` | `source`: `paste`/`sample`/`file`；`family`: `waterfall`/`categorical`；`series`: 1-4；`rows`: `1-10`/`11-30`/`31-100`/`101-200`；`first`: 布尔；`elapsed`: `<30s`/`30-60s`/`60-120s`/`>120s`/`none` |
| `import_failed` | `source`；`code`: `IMPORT_ERROR_CODES` 之一 |
| `data_updated` | `mode`: `panel`/`repaste`；`reset`: 布尔 |
| `view_edited` | 无（客户端每张图每次会话最多发送一次） |
| `chart_reopened` | 无 |
| `exported` | `format`: `png`/`svg`/`copy`/`file`；`scale`: 1/2/3/`none`；`transparent`: 布尔/`none` |
| `export_failed` | `format`；`code`: `EXPORT_FAILURE_CODES` 之一 |
| `copy_fallback_shown` | 无 |
| `pro_opened` | `placement`: `workbench`/`home` |
| `pro_email_submitted` | 无（不含邮箱） |

保存期限：事件保存 180 天后删除。Worker 每日 Cron（上海时间 03:00）删除 `day` 早于或等于“上海今天 − 180 天”
的事件；也可手动执行 `queries/retention_cleanup.sql`。

统计口径（`queries/`，日期与自然周按 `Asia/Shanghai` 与 ISO 周）：

- `sc009_export_rate.sql`：发生过 `chart_created(source=paste)` 的匿名标识中，发生过
  `exported(format=png|svg|copy)` 的比例；图表文件导出不计入。
- `sc010_weekly_return.sql`：批次 A 上线日起 56 天（含两端）内，在不少于 2 个 ISO 周有使用事件
  （`chart_created`、`data_updated`、`view_edited`、`chart_reopened`、`exported`）的匿名标识数。执行前把
  `__LAUNCH_DAY__` 替换为带引号的上线日，例如 `'2026-12-08'`；未替换会直接报错。
- `sc012_first_chart_time.sql`：`first = true` 的粘贴成图事件中，耗时分桶为 `<30s` 或 `30-60s` 的占比与各分桶计数。

已知偏差：广告拦截、网络不可达、用户关闭统计、`globalPrivacyControl`、Safari 清除本地存储都会让数值偏低；
同一人换浏览器会被计为多人。

## 修改 contract 的规则

`src/contract.ts` 是客户端（`apps/playground`）与接收端共享的唯一事实源。新增或修改事件、属性、枚举值时：

1. 同时更新本包测试与 playground 测试。
2. 先部署接收端，再上线使用新事件的在线工具；否则接收端会以 `400` 拒绝整批事件（客户端不重试）。
3. 不允许为任何属性加入自由文本、金额、标签或图表内容。

## 本地测试

在仓库根目录执行：

```sh
pnpm exec vitest run --project collector-unit   # 只跑本包
pnpm --filter @tellplot/collector typecheck      # contract 单独以 ES2022（无 DOM/Worker）校验
pnpm lint && pnpm typecheck && pnpm test:unit    # 全仓门禁
```

测试不联网，也不需要 wrangler：请求处理函数直接在 Node 中调用，D1 以内存假实现（记录每个绑定参数）
或 Node 内置 SQLite（`node:sqlite`，Node 22.13 起无需参数）注入。迁移与 `queries/` 中的 SQL 都在
`node:sqlite` 上用经由请求处理函数写入的样本数据真实执行。

## 所有者部署步骤

以下均为远程基础设施操作，由所有者亲自执行（plan.md External Operations 第 1 项）。`<版本>` 为所有者选定并
固定的 wrangler 版本。在 `apps/collector/` 目录中执行：

1. 登录：`npx wrangler@<版本> login`。
2. 创建数据库：`npx wrangler@<版本> d1 create tellplot-collector`，把输出的 `database_id` 填入
   `wrangler.toml` 的 `REPLACE_WITH_D1_DATABASE_ID`。
3. 执行迁移：`npx wrangler@<版本> d1 migrations apply tellplot-collector --remote`。
4. 确认 Cloudflare DNS 中没有已有的 `api` 记录，且不影响指向 Vercel 的 apex 与 `www` 记录。
5. 部署：`npx wrangler@<版本> deploy`。`wrangler.toml` 已声明自定义域名 `api.tellplot.com`、关闭
   `workers.dev` 与 Preview URL、关闭 observability 与 Logpush，并配置每日清理 Cron。
6. 在 Cloudflare 控制台确认该 Worker 的 Workers Logs、Logpush、Tail 均未开启。可选：为
   `api.tellplot.com/v1/events` 配置速率限制规则。
7. 冒烟（不经过浏览器，替换匿名标识为一个专用于冒烟的随机 v4 UUID）：

   ```sh
   curl -i https://api.tellplot.com/v1/events \
     -H 'Origin: https://tellplot.com' -H 'Content-Type: text/plain' \
     --data '{"anonymousId":"<冒烟 UUID>","appVersion":"0000000","events":[{"event":"workbench_opened","props":{}}]}'
   ```

   期望 `HTTP/2 204`；去掉 `Origin` 头时期望 `403`。
8. 在 Vercel 只为 Production 环境设置 `VITE_TELLPLOT_COLLECTOR_URL=https://api.tellplot.com`（只填源：`https`、
   无路径、无查询，末尾 `/` 可省略；客户端自行拼接 `/v1/events`，取值不合法时不发送）。`appVersion` 由构建
   自动取 Vercel 提供的 `VERCEL_GIT_COMMIT_SHA` 前 7 位，无需设置；Preview 与本地构建不设置该变量。
9. 批次 A 上线冒烟后，删除冒烟数据：复制 `queries/delete_anon_id.sql`，把 `__ANON_ID__` 替换为带引号的冒烟
   UUID，再执行 `npx wrangler@<版本> d1 execute tellplot-collector --remote --file <该文件>`。
10. 记录批次 A 上线日（`Asia/Shanghai`），作为 SC-010 窗口起点。

查询统计：`npx wrangler@<版本> d1 execute tellplot-collector --remote --file queries/<查询文件>`。
