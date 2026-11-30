# G009 在线工具第一阶段 Technical Plan

## Metadata

- Feature ID: `017-online-tool-phase-1`
- Goal ID: `G009`
- Version: 1.0.0
- Status: Confirmed
- Last updated: 2026-11-30
- Inputs: `spec.md`（Confirmed）、TDR-027（Confirmed）、`product-design.md` 2.0.0、`constitution.md` 0.6.0
- Approval: 用户于 2026-11-30 明确批准本计划及 TDR-027 的决定（接收端 Cloudflare Worker + D1 与 TDR-024 CSP
  修订、“告知 + 可关闭”、T154 引擎修正、SC-010 自批次 A 上线日起算、隐私与保留期取值、R2 数值解析放宽）。
  可按本计划与 `tasks.md` 执行；`@antv/g` 直接依赖、`apps/collector` 门禁的章程修订、合入 `main` 与远程
  基础设施操作仍需单独授权

## Code Facts Verified

以下事实来自当前 `main`（`cf03e95`）源码，计划以此为基础。

### 工作台已具备

- 路由：`apps/playground/src/siteRouting.ts` 手写解析 `/`、`/examples`、`/docs`、`/playground`，无路由依赖；
  `vite.config.ts` 按 `SITE_METADATA` 为每个路由生成 HTML shell；`vercel.json` 为三个子路由配置 rewrite，
  `public/sitemap.xml` 手写。新增路由需要同时改这四处和 `apps/playground/tests/deploymentConfig.test.ts`。
- `ExampleWorkbench.tsx`：数据只来自 `fixtures.ts`（`?fixture=` 查询参数）和示例目录切换；配置与视图保存在
  React state 中，刷新即丢失。已有导出菜单（SVG、PNG、ViewSpec JSON）、ViewSpec JSON 导入、使用代码面板
  （`UsageGuide` / `LiveChartEditor`，面向开发者的 config/view JSON 实时编辑）。文件状态栏显示英文错误码
  （如 `PNG_EXPORTED`），对分析师不友好。
- 工作台当前 PNG 导出固定调用 `exportImage({ format, filename: datasetId, background: '#ffffff', pixelRatio: 2 })`。
- `chartDocument.ts`：用公共 `validateChartConfig`、`parseViewSpec` 解析 config/view JSON，返回首个错误的
  code 与 path。这套模式可直接复用于图表文件校验。
- `clipboard.ts`：只支持写文本（`navigator.clipboard.writeText`，失败时回退 `execCommand('copy')`），没有图片写入。
- 首页 `HomePage.tsx` 面向开发者：安装命令 `pnpm add tellplot`、`SourceData → Command → ViewSpec → G2` 数据流、
  代码示例；`siteMetadata.ts` 首页描述为“轻量、可嵌入、可编辑基础图表库”。
- 工作台不存在任何网络请求、本地存储或度量代码。`vercel.json` CSP 为 `connect-src 'self'`，向其他源发请求
  必须修改 CSP。
- `apps/playground/tests` 在 Vitest `node` 环境运行（没有 DOM、IndexedDB）；E2E 位于根目录 `e2e/`，Playwright
  `chromium` 项目会先执行 `pnpm build` 再用 `vite preview` 提供站点。

### 引擎公共入口可直接支撑的部分

- `validateSourceData`、`validateChartConfig`、`createInitialViewSpec`、`validateViewSpec`、`parseViewSpec`、
  `serializeViewSpec`、`projectWaterfall`、`projectCategorical`、`projectCategoricalComparison` 与 `viewTree`
  工具（如 `collectLeafSourceIds`）均从 `tellplot` 根入口导出。表格导入、视图对账、图表文件与本地库校验都只
  需要这些公共函数，不需要修改引擎。
- 数据模型：瀑布图 `start` 必须在首位、`end` 必须在末位（`INVALID_ANCHOR`）；瀑布 `ViewSpec.rootOrder` 只包含
  `contribution`，锚点不是视图节点；视图节点必须保持 segment 顺序（`ANCHOR_SEGMENT_ORDER`），分组不得跨锚点
  （`GROUP_CROSSES_ANCHOR`），视图必须覆盖全部叙事项目（`MISSING_SOURCE_REFERENCE`）。
- 小计与终点金额必须等于累计值，这一检查在 `projectWaterfall` 中（`anchorFailure`），不在
  `validateChartConfig` 中，所以导入管线必须显式调用投影。
- 多序列：2 至 4 个 series，`DUPLICATE_SERIES_LABEL` 等校验在 `validateSourceData` 中。
- `ViewSpec.datasetId` 必须与数据一致（`DATASET_ID_MISMATCH`），因此同一张图的 `datasetId` 必须稳定。
- 瀑布锚点比较（`packages/core/src/charts/waterfall/projection.ts`）使用补偿求和，并以 `equalsWithinUlps`
  （`MAX_ULP_DISTANCE = 8n`）判定相等；R2.7 的十进制换算不改变这一判定。

### 数字格式与单位展示能力（2026-11-30 核实）

- 公共 `ChartConfig.appearance.numberFormat`（`packages/core/src/config/chartConfig.ts` 的 `ChartNumberFormat`，
  `docs/configuration.md`）只有 `minimumFractionDigits`、`maximumFractionDigits`（0 至 6）与 `currencyDisplay`
  （`symbol`、`narrowSymbol`、`code`、`name`）三个字段，闭合校验拒绝其他字段。没有前缀、后缀、单位、百分数
  样式或缩放字段，也没有逐序列格式。
- 数值文本由 `packages/editor/src/editor/formatAmount.ts` 生成：有 `SourceData.currency` 时用
  `Intl.NumberFormat` 的 `style: 'currency'`，否则为 decimal；`currency` 只能是 ISO 币种代码，无法承载“万”
  或 `%`。任意 formatter 与 callback 明确不属于公共配置。
- `appearance.axes` 只有 `category` / `value` 两个布尔开关，没有轴标题；`appearance.title` 是任意非空字符串，
  显示在屏幕与 SVG/PNG 导出中。
- 结论：引擎当前不能在数值标签、Tooltip 或轴上显示 `%` 或数量单位后缀。按决定不为此新增引擎公共 API，
  采用下文“数值单位与百分数展示”的退路。

### 导出 API 现状（`packages/editor/src/export/**`）

- 公共 `ExportOptions` 为 `{ format: 'svg' | 'png'; pixelRatio?: number; background?: string; filename?: string }`。
  `normalizeExportOptions` 接受 `pixelRatio` 1 至 4（PNG 默认 2，SVG 固定 1），`background` 可省略。
- 透明背景：省略 `background` 时 `exportPngCanvas` 不填充底色；G2 5.4.8 light 主题 `colorBackground` 为
  `transparent`；SVG 导出只在提供 `background` 时插入底色矩形。因此透明背景不需要改引擎，只需工作台不传
  `background`。仍需用像素测试确认，并注意数值标签使用白色描边（`rgba(255,255,255,0.92)`），在深色幻灯片上
  会显出白边，这是已知限制，第一阶段不改。
- 倍率清晰度问题（代码推断，T154 先以 RED 测试复现）：PNG 导出在离屏容器中新建 G2 `Chart` 时没有传入设备
  像素比，G2 `_createCanvas` 也只向 G `Canvas` 传 `container`、`width`、`height`、`renderer`，因此离屏 canvas
  的 backing store 使用 `window.devicePixelRatio`。`exportPngCanvas` 随后把这张 canvas 用 `drawImage` 拉伸到
  `逻辑尺寸 × pixelRatio`。结果是：当 `pixelRatio` 大于当前屏幕的 `devicePixelRatio`（例如 Windows 100% 缩放
  下导出 2x 或 3x），输出尺寸正确但内容是放大后的低分辨率位图。现有测试只断言输出尺寸，没有断言细节。
- 导出尺寸取自屏幕上绘图区的 `getBoundingClientRect`，没有独立的导出宽高参数。第一阶段不增加该参数。

### 结论：需要修改引擎的需求

| 需求 | 是否改 `packages/*` | 说明 |
| --- | --- | --- |
| PNG 2x/3x 真实清晰度 | 是（T154） | 修正离屏渲染的像素比；`ExportOptions` 签名不变，不构成公共 API 变更 |
| PNG 透明背景 | 否 | 现有 API 已支持；工作台省略 `background` |
| SVG 导出 | 否 | 保持现状 |
| 复制图片 | 否 | 工作台用 `exportImage` 结果的 `Blob` 写剪贴板 |
| 粘贴导入、数据面板、对账、本地库、图表文件、度量、首页 | 否 | 全部在 `apps/playground` 与接收端实现 |

T154 适用引擎完整门禁，已于 2026-11-30 获批（TDR-027-G 选 G1）。工作台内栅格化 SVG（TDR-027-G 的 G2 选项）不采用，
只在 T154 证明 G1 无法在不新增依赖、不改变布局的前提下实现时，回到所有者决定。

数值解析放宽（R2）与单位/百分数展示全部在 `apps/playground` 内实现，不改 `packages/*`。

## Delivery Strategy

1. 批次 A 先写无 DOM 纯函数（T150-T152）并先写测试，再接入工作台 UI（T153）；引擎修正（T154）与度量
   （T156、T157）可以与之并行；T155 依赖 T154；T158 在所有者完成外部操作后上线。
2. 批次 B 先写文件与记录 schema 纯函数（T159），再做 IndexedDB 适配与自动保存（T160）和库 UI（T161）。
3. 批次 C 做首页、示例与专业版入口（T163、T164）。
4. T166 SVG 探索不阻塞任何批次。T165 汇总目标并进入 `Needs_Review`。

## Code Layout

所有新增在线工具代码位于 `apps/playground/src`，按功能分目录；纯逻辑文件不得引用 `window`、`document`、
React 或 IndexedDB。

```text
apps/playground/src/
  import/
    tableText.ts          # R1 剪贴板文本 → 单元格矩阵（纯函数）
    numberText.ts         # R2 数值解析（纯函数）
    tableToChart.ts       # R3 矩阵 + 用户选择 → SourceData / ChartConfig，调用公共校验与投影（纯函数）
    rowIdentity.ts        # R5 行身份与名称对应、ID 分配（纯函数，ID 生成器由调用方注入）
    reconcileView.ts      # R5 ViewSpec 对账与报告（纯函数）
    importErrors.ts       # 错误码 → 中文说明（纯函数）
  workbench/
    DataPanel.tsx         # 粘贴区、可编辑表格、角色列、错误高亮、对账报告
    ExportMenu.tsx        # 倍率、透明背景、SVG、复制图片、图表文件
    copyImage.ts          # 剪贴板图片写入与能力检测（浏览器）
  library/
    chartFile.ts          # R7 文件外壳与校验（纯函数）
    libraryRecord.ts      # R6 记录 schema 与版本校验（纯函数）
    libraryStore.ts       # IndexedDB 适配（浏览器）
    LibraryPanel.tsx
  telemetry/
    events.ts             # 事件白名单与属性类型（纯函数，与接收端共享）
    telemetry.ts          # 匿名标识、开关、发送（浏览器）
    PrivacyPage.tsx
  pro/
    ProDialog.tsx
apps/playground/tests/    # 新增 import、library、telemetry 纯函数测试（node 环境）
e2e/
  online-paste.spec.ts
  online-export.spec.ts
  online-library.spec.ts
  online-telemetry.spec.ts
  online-home.spec.ts
```

`ExampleWorkbench.tsx` 保留为工作台容器，示例切换与开发者使用代码面板保留但移到次要位置。接收端代码位于
`apps/collector/`（TDR-027-A）。

## Module Design

### 导入管线（T150-T153）

- `parseTableText(text) → { cells, issues }`：只做 R1，不理解业务。
- `parseNumberText(raw)`：只做 R2.1 至 R2.5 的单元格层。成功返回 `{ ok: true, value, decimal, form, unit }`：
  `decimal` 为规范化后的十进制文本（无分隔符、无前缀、带符号），`form` 为 `plain | dashZero | percent`，
  `unit` 为 `null | '千' | '万' | '百万' | '千万' | '亿' | 'K'`（`k` 归一为 `K`）；失败返回
  `{ ok: false, code }`，`code` 为 `importErrors.ts` 的错误码。表驱动测试覆盖每条接受与拒绝格式。
- `resolveTableNumbers(columns)`：表格层 R2.6、R2.7，输入为各数值列的单元格解析结果，输出每个单元格的最终
  `number`、各列是否为百分数列、整表展示单位或换算记录，以及非错误提示（横线零位置、已换算单元格、混合百分数
  序列）。十进制换算用 `shiftDecimal(decimal, exponent)` 纯字符串实现，再 `Number()`；不做浮点乘法。
- 锚点计算值：`exactDecimalSum(decimals)` 把十进制文本按最大小数位数对齐为 `BigInt` 后相加，返回十进制文本，
  供 R3 的“计算值”提示；它只用于显示建议值，是否通过仍以 `projectWaterfall` 为准。
- `buildChartFromTable(input) → { ok, config, view, rows } | { ok:false, issues }`：输入为单元格矩阵、图表类型、
  表头开关、瀑布行角色、既有行身份与 ID 生成器；依次执行 R3 的结构检查、`validateChartConfig`、
  `createInitialViewSpec`、瀑布 `projectWaterfall`，并把公共校验的 JSON path 映射回行列位置。
- ID：首次导入用注入的生成器（生产为 `crypto.randomUUID()` 前缀 `item-` / `series-`；测试为确定序列）。
- 数据面板编辑在 UI 内维护 `rows: { id, label, values, role }[]`（`values` 保存单元格原文），每次编辑整体
  重新走 `parseNumberText`、`resolveTableNumbers` 与 `buildChartFromTable`，成功后才替换当前 `SourceData`。

### 数值单位与百分数展示（退路，T151、T153）

引擎数字格式不支持后缀（见“数字格式与单位展示能力”），且不得为此新增引擎公共 API。第一阶段做法：

1. 数值标签、Tooltip 与轴按引擎现有格式显示表面数字，不带 `%` 或单位。
2. 数据面板常驻显示“数值单位：万（表面数字，未换算）”或“百分数列：毛利率”等说明，直到数据再次更新。
3. 数据面板提供“在标题中注明单位”操作：用户点击后才修改 `appearance.title`，在标题末尾追加“（单位：万）”
   或“（%）”；标题为空时设为“单位：万”或“单位：%”。只有整表存在展示单位、或全部数值列均为百分数列时提供该操作；
   部分序列为百分数列时只显示提示，建议用户在对应表头中自行注明 `%`。不自动修改标题、序列名称或项目名称。
4. 导出菜单在存在展示单位或百分数列、且标题中尚未包含该单位文本时，显示一行非阻断提醒。
5. 展示单位与百分数列标记只存在于工作台当前会话的导入结果中，不写入 `SourceData`、`ChartConfig`、`ViewSpec`、
   图表文件或本地库记录；需要随图保留时由用户写进标题（标题属于 `appearance`，会随图表文件与本地库保存）。
6. 不设置 `SourceData.currency`：货币前缀只被剥离，避免出现 `¥12.5` 实为 12.5 万的误读。

若以后要在数值标签上显示后缀，需要另立目标并单独批准引擎公共 API 变更，不在 G009 内进行。

### 视图对账（T152）

- `reconcileView({ previousSource, previousView, nextSource }) → { view, report }`，严格实现 spec R5。
- 不变量测试（必须）：对账结果通过 `validateViewSpec`；每个叙事项目恰好出现一次；保留项目的相对顺序在同一
  segment 内不变；不存在单成员或空分组；报告中的删除、新增数量与数据差异一致；`previousView` 与
  `previousSource` 不被修改。
- 工作台持有更新前的 `{ source, view }` 快照，实现一次“撤销本次数据更新”。数据更新后编辑器撤销历史是否
  清空以 T153 的测试确认，并在界面中如实提示。

### 高清导出与复制图片（T154、T155）

- T154 在引擎内让离屏 PNG 渲染使用请求的 `pixelRatio` 作为渲染像素比，使 `drawImage` 不再放大低分辨率位图。
  候选手段（实现时以真实 G2 characterization 选择，优先不新增依赖）：向 G2 `Chart` 传入自建的 G `Canvas`
  （G2 `RuntimeOptions.canvas` 支持传入），或其他不改变布局的方式。若需要把 `@antv/g` 列为直接依赖，属于
  依赖闸门：停止该路径并提交所有者单独批准，未批准前不得写入 `package.json` 或 lockfile。
- T155 在工作台导出菜单增加倍率与透明背景，并实现复制图片：在点击处理函数中同步调用
  `navigator.clipboard.write([new ClipboardItem({ 'image/png': exportPromise })])`，失败时进入降级面板。
- 复制图片默认使用白色背景与 2x，原因见 TDR-027-E。

### 匿名度量（T156、T157）

- 事件白名单、属性枚举与分桶定义一次，放在 `apps/collector/src/contract.ts`，playground 以 workspace 依赖引用其
  `./contract` 子路径，`telemetry/events.ts` 只做再导出与浏览器侧封装（TDR-027-A）。
- 告知方式为“告知 + 可关闭”：首次进入工作台显示非阻断说明，发送不等待确认；`globalPrivacyControl` 为 `true`
  或用户关闭统计时不发送（TDR-027-D）。
- 发送只在两个条件同时成立时启用：构建时提供 `VITE_TELLPLOT_COLLECTOR_URL`（只在 Vercel Production 环境设置），
  且运行时 `location.origin === 'https://tellplot.com'`。E2E 使用独立构建变量指向本地地址并用 `page.route`
  拦截，断言请求体只含白名单字段，且不含 fixture 中的任何金额、名称或注释字符串。
- 发送使用 `navigator.sendBeacon`（`text/plain`，避免 CORS 预检）；失败不重试、不排队、不影响界面。
- CSP `connect-src` 增加接收端源 `https://api.tellplot.com`（对 TDR-024 的这一修订已随 2026-11-30 决定批准）；
  新增 `/privacy` 路由（`SITE_METADATA`、`vite.config.ts` shell、`vercel.json`
  rewrite 与缓存头、`sitemap.xml`、部署配置测试）。

### 本地图表库与图表文件（T159-T161）

- 存储、记录 schema、文件格式按 TDR-027-B、TDR-027-C。
- 自动保存：配置、视图或名称变化后 500ms 去抖写入；`visibilitychange` 为 hidden 时立即写入。
- 多标签：写入前比较记录 `updatedAt`；如果存储中的版本比本页加载的新，不覆盖，提示“此图已在其他标签页修改”，
  由用户选择重新载入或另存为副本。
- 打开 `/playground` 时：有最近图表则打开最近图表；没有则显示粘贴入口与示例。示例和 fixture 查询参数保持可用
  （E2E 依赖 `?fixture=`）。

### 首页与专业版（T163、T164）

- 首页按 spec R10 重写第一屏；示例卡片直接打开工作台并载入示例；开发者内容（安装、代码、数据流）移到 `/docs`
  或首页下方次要区块，主导航把“文档”改为次要入口。
- 专业版对话框的付费能力文案由实现时起草，所有者在批次 C 上线前过目确认；邮箱提交走接收端第二个端点（T164）。
- 隐私与保留期取值（2026-11-30 决定）：事件保存 180 天后删除；邮箱只用于专业版上线通知，通知发出后删除，
  且自提交日起最长保存 12 个月；联系与删除请求渠道为 `SUPPORT.md` 所列 GitHub Issues / Discussions，不另设
  邮箱。

## External Operations

以下为远程基础设施或远程 Git 动作，执行方不代办，需所有者亲自完成或单独授权：

1. 批次 A 前：按 TDR-027-A 创建 Cloudflare D1 与 Worker、执行数据库迁移、为 Worker 绑定自定义子域名
   `api.tellplot.com`、关闭请求日志；在 Vercel Production 环境设置 `VITE_TELLPLOT_COLLECTOR_URL`。
2. 每个批次上线：合入 `main`（push / PR / merge）触发 Vercel Production 部署。
3. 上线后：生产冒烟（一次粘贴成图与导出），确认接收端收到事件，删除冒烟数据。
4. 批次 C 上线前：过目实现时起草的专业版能力文案。

## Quality Gates

- 在线工具任务（轻量门禁，CD-014）：`pnpm lint`、`pnpm typecheck`、`pnpm test:unit`、Chromium 主流程 E2E
  （`pnpm exec playwright test --project=chromium e2e/online-*.spec.ts`），另需 `pnpm format:check`。纯函数先写
  测试；视图对账的不变量测试是 AGENTS.md 对顺序与层级变更的硬性要求，不因轻量门禁豁免。
- 现有 E2E 中因工作台文案或布局调整而失效的用例在同一任务中更新，不删除覆盖。
- 引擎任务 T154（完整门禁）：`pnpm format:check`、`pnpm lint`、`pnpm typecheck`、`pnpm test:coverage`、
  `pnpm build`、`pnpm test:package`、`pnpm test:framework-matrix`、`pnpm test:e2e`、`pnpm test:a11y`、
  `pnpm test:performance`、`pnpm test:browser-previous`、`git diff --check`，以及三层终审与任务 evidence。
- 接收端（`apps/collector`，T157 与 T164 的接收端部分）：是否把轻量门禁扩展到 `apps/collector` 需要修订章程，
  这是 G009 唯一的待决事项（TDR-027-I）。在所有者决定之前按章程现行默认要求执行。章程的轻量门禁只覆盖
  `apps/playground`，`apps/collector` 不在其内，因此适用 Testing And Quality 与 Git And Review Policy 的
  默认要求：TDD；覆盖失败与拒绝路径的测试；P-010 的证据要求（含逐任务 evidence）；目标完成前的 spec
  compliance、代码质量与 QA review（三层终审）；Security And Privacy（日志与记录不含金额、标签或来源明细）。
  另执行 `pnpm format:check`、`pnpm lint`、`pnpm typecheck`、`pnpm test:unit` 与 `git diff --check`。默认要求中
  针对浏览器与公共包的条目（真实浏览器流程、上一版浏览器矩阵、ESM/CJS、framework 适配、性能与可访问性）
  以浏览器或公共包为对象，接收端是不发布、不在浏览器运行的 Worker，按其适用对象不适用；若所有者认为应适用，
  按所有者意见执行。章程若修订，以修订后的条文为准。
- 接收端无论门禁如何决定都必须具备的安全测试：闭合 schema 与白名单拒绝、请求体大小与来源限制、写入记录
  不含 IP/UA/自由文本、迁移与 SC 查询在样本数据上的结果。

## Risks

- 广告拦截、网络不可达与 Safari 本地存储清除会让 SC-010 偏低；在判定 SC-010 时把它作为已知偏差。
- Cloudflare 与 Vercel 在中国大陆的可达性都不稳定；接收端不可达只损失度量，不影响使用。
- 复制图片在 Firefox 与旧版浏览器的行为只在 Chromium 上做自动化验证（轻量门禁），其他浏览器依赖降级路径。
- 新增路由与模块可能触发 `buildOutput.test.ts` 的 chunk 数量上限（当前不超过 8）；需要时按懒加载合并，
  不调高上限，确需调整时说明原因。
- 联系渠道只有公开的 GitHub Issues / Discussions，用户请求删除邮箱时可能把邮箱写在公开页面；隐私页与专业版
  说明必须提醒不要公开写出邮箱，所有者在批次 C 上线前过目文案时一并确认删除请求的核对方式。
- 数值单位与百分数不显示在数值标签上，用户可能忘记注明单位；以数据面板常驻说明、“在标题中注明单位”操作与
  导出前提醒缓解。
- R2 的 `M`/`B` 等歧义单位被拒绝，英文报表用户需要先去掉单位；错误提示给出明确做法。
- 工作台从 React state 改为本地库驱动后，`?fixture=` 驱动的既有 E2E 必须保持可用，否则引擎回归保护会被削弱。

## Constitution Check

- P-002 / FR-001：数据面板是数据录入，图表编辑只改 `ViewSpec`；对账不改写旧数据与旧视图。满足。
- P-003：图上编辑仍走编辑器命令；数据更新不伪装为命令。满足。
- P-004 / CD-003：度量与存储只在在线工具与接收端，引擎不发起网络请求。满足。
- P-005：对账与导入有不变量测试；导入失败不产生部分图表。满足。
- P-006：PNG 修正保持 G2 渲染所有权，不建设第二套渲染。满足（TDR-027-G 选 G1）。
- Dependency Policy：不新增依赖；唯一可能的例外 `@antv/g` 直接依赖保留为单独审批闸门。
- 在线工具层轻量门禁：只覆盖 `apps/playground`；T154 适用引擎完整门禁；`apps/collector` 在章程修订前按现行
  默认要求执行，本计划不修改 `constitution.md`。
- 数值解析放宽：横线零是显示为横线的零而非缺失值，真正的空单元格仍拒绝，与 SSOT“缺失值不当作零”一致；
  单位换算为十进制精确移位，不影响财务合计校验（P-005）；不新增引擎公共 API。
