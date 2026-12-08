# G009 在线工具第一阶段 Work Graph

## Metadata

- Feature ID: `017-online-tool-phase-1`
- Goal ID: `G009`
- Version: 1.0.0
- Status: Confirmed
- Last updated: 2026-11-30
- Approval: 用户于 2026-11-30 明确批准 `spec.md`、`plan.md`、本文件与 TDR-027（决定见 `spec.md` Metadata 与
  TDR-027 各子项）。T150、T154、T156、T157 与 T166 为 `Ready`，其余任务为 `Pending`，在依赖完成后进入 `Ready`；上线任务
  （T158、T162、T165）每次仍需单独的合入 `main` 授权，T158 另需所有者完成远程基础设施操作
- Gate: `apps/playground` 轻量门禁任务不生成逐任务 packet、checklist 或 evidence 模板（CD-014）；T154 适用
  引擎完整门禁，其 packet 与 evidence 在执行时生成；`apps/collector` 部分适用轻量门禁并附强制安全测试
  （章程 0.7.0，见 `plan.md` Quality Gates）
- Open: 无待决事项；`@antv/g` 直接依赖为单独审批闸门

## Work Graph

```text
批次 A（规模：大）
  T150 表格文本与数值解析 ──> T151 表格到图表数据 ──> T152 视图对账 ──> T153 粘贴入口与数据面板 ─┐
  T154 [引擎] PNG 真实倍率 ──> T155 高清导出与复制图片 ─────────────────────────────────────────┤
  T156 度量客户端与隐私说明 ─┬───────────────────────────────────────────────────────────────┤
  T157 度量接收端（事件） ───┘                                                               ├─> T158 批次 A 上线
批次 B（规模：中）
  T158 ─> T159 文件与记录 schema ──> T160 本地存储与自动保存 ──> T161 图表库与文件 UI ──> T162 批次 B 上线
批次 C（规模：小到中）
  T158 ─> T163 首页与一键示例 ─┐
  T158 ─> T164 专业版与邮箱端点 ┴─> T165 批次 C 上线与 G009 收口（另需 T162）
探索（不阻塞）
  T166 SVG 转 PowerPoint 形状探索
```

T150-T152、T154、T156、T157 之间没有文件交叠，可以并行；T153 与 T155 都修改工作台导出与容器，应串行。

## Batch A

### T150 - 表格文本与数值解析

- Status: Needs_Review
- Gate: 轻量
- Size: 小
- Depends on: 规划已于 2026-11-30 获批
- Goal: 以纯函数实现 spec R1 与 R2.1 至 R2.5：剪贴板文本到单元格矩阵、单元格文本到解析结果（值、规范化十进制
  文本、`plain`/`dashZero`/`percent` 形式与数量单位），并给出带行列位置的问题列表与错误码。
- Files: `apps/playground/src/import/tableText.ts`、`numberText.ts`、`importErrors.ts`；
  `apps/playground/tests/import/*.test.ts`；Excel/WPS 剪贴板样本 fixture（含会计格式零 `-` 与 `¥ -`、百分比
  格式、自定义 `万`/`K` 格式的真实复制文本）。
- Acceptance: US-009、FR-019。先写测试（RED）后实现。表驱动单元测试逐条覆盖：
  - R1：分隔、引号、空行列、表头判定（横线零、百分数、带单位数值算作能解析）、200 行上限、表头中“（万元）”
    原样保留且不影响解析。
  - R2.1 接受：前后空白（ASCII、U+00A0、U+3000）、`+`/`-`/`−`/`－`、千分位、小数、括号负数、五种货币前缀、
    符号在货币前缀前后两种位置、`-0` 规范化为 `0`；会计格式空白（2026-11-30 修订）：`¥ 1,234`、
    ` $   1,234.00 `、`¥ (1,234.00)`、`$  (1,234.50)`、`¥ -5`、`- ¥ 5`、`( 1,234 )` 接受，`1 234`、`1, 234`、
    `- 5`、`-(5)`、`-¥ (5)` 仍拒绝。
  - R2.2：`-`、`—`、`–`（可带空白与货币前缀，如 ` - `、`¥ -`）得到 `0` 且形式为 `dashZero`；空串与纯空白
    拒绝为空单元格；单独 `−`、`－`、`+`、`--` 拒绝。
  - R2.3：`12.5%` → 12.5、`(3.2%)` → -3.2、`％` 全角、`12 %`、`(3.2 %)`；`¥12%`、`5万%` 拒绝为格式冲突。
  - R2.4：`千`、`万`、`百万`、`千万`、`亿`、`K`、`k`（含数字与单位间空白、货币前缀、括号负数）；`M`、`m`、`MM`、
    `B`、`bn` 拒绝为单位有歧义；`12元`、`12 元` → 12、`12.5万元`、`12.5 万 元` 单位为 `万`、`¥12元` 与 `12元%` 拒绝为格式冲突；
    `美元`、`万亿`、`T` 拒绝为无法识别的后缀；`(3)万` 拒绝。
  - R2.5：科学计数法、`1,23`、`12,3456`、`1,5`、多个符号、七种表格错误值、超出 `MAX_SAFE_INTEGER` 均拒绝，
    且每条错误带位置、原文与错误码。

### T151 - 表格到图表数据与校验管线

- Status: Needs_Review
- Gate: 轻量
- Size: 中
- Depends on: T150
- Goal: 以纯函数实现 spec R3、R4 与 R5 第 1 条：按用户选择的图表类型、表头开关和瀑布行角色生成 `SourceData` /
  `ChartConfig` 与初始 `ViewSpec`，分配稳定 ID，执行公共校验与瀑布投影，并把公共校验路径映射回单元格位置。
- Files: `apps/playground/src/import/tableToChart.ts`、`rowIdentity.ts`；对应测试。
- Acceptance: US-009、FR-002、FR-019。单元测试覆盖瀑布（含小计、累计不一致）、单序列、2 至 4 序列、第 5 列
  拒绝、重复名称与重复序列名、失败时不产生部分结果；断言生成结果通过 `validateChartConfig` 与
  `createInitialViewSpec`。另覆盖表格层 R2.6、R2.7 与 R3 计算值：
  - 中性单元格（横线零、`0`、`0%`、`0万`）不参与一致性判定；横线零位置进入提示数据。
  - 同列百分号混用拒绝并按多数形式列出少数单元格（数量相同时以首个非中性单元格为准）；全列百分数时标记为
    百分数列，值为表面数字；部分序列为百分数列时生成图表并给出混合提示。瀑布图整列百分数同理。
  - 整表同一单位（含 `K`/`k` 混写）保留表面数字并记录展示单位；`万` 与无单位混用、`万` 与 `亿` 混用、`千` 与
    `K` 混用时全部换算为基础数值并产生“已换算”记录（原文与结果）。
  - 十进制换算精确：`1.1万` → `11000`、`0.07万` → `700`、`12.345678亿` → `1234567800`、`3.3K` → `3300`，结果
    与 `Number()` 直接解析基础数值文本严格相等；换算后超出 `MAX_SAFE_INTEGER` 拒绝。
  - 换算后的瀑布数据（含小计）与直接输入基础数值的同一数据得到相同的 `projectWaterfall` 结果。
  - 锚点不一致时的计算值为十进制精确和（如 `0.1`、`0.2` 的小计计算值为 `0.3`），照抄后通过校验。
  - 生成的 `SourceData` 不含 `currency`，也不含任何单位或百分数字段。

### T152 - 重新导入视图对账

- Status: Needs_Review
- Gate: 轻量，但必须包含顺序与层级不变量测试（AGENTS.md 工程规则）
- Size: 中
- Depends on: T151
- Goal: 以纯函数实现 spec R5 第 2 至 9 条：把既有 `ViewSpec` 对账到新 `SourceData`，输出新视图与对账报告。
- Files: `apps/playground/src/import/reconcileView.ts`；对应测试。
- Acceptance: US-009、FR-001、FR-009、FR-014。单元测试覆盖删除、新增插入位置、单成员与空分组、segment 重排与
  跨锚点分组解散、单序列与多序列互转、瀑布与分类互转重置、校验失败回退；不变量测试见 `plan.md`。

### T153 - 粘贴入口与数据面板

- Status: Needs_Review
- Gate: 轻量
- Size: 中
- Depends on: T152
- Goal: 在工作台提供图表类型选择、粘贴区与可编辑数据面板，接入 T150-T152，展示错误高亮、对账报告、确认与
  “撤销本次数据更新”；状态栏改为中文说明。开发者使用代码面板与示例切换保留但移到次要位置。
- Files: `apps/playground/src/ExampleWorkbench.tsx`、`apps/playground/src/workbench/DataPanel.tsx`、
  `playground.css`；`e2e/online-paste.spec.ts`；受影响的既有 E2E。
- Acceptance: US-009、FR-019、NFR-009。Chromium E2E：粘贴瀑布与多序列文本成图；错误时图表不变且单元格高亮；
  在图上分组并加注释后重新粘贴，分组与注释保留、删除项在报告中列出；图上编辑不改变数据面板内容；首次成图
  操作路径不需要打开文档（计时只作回归信号）。粘贴含横线零、统一 `万` 单位、`万` 与无单位混用的样本后，
  数据面板分别显示“按 0 处理”标记、“数值单位：万（表面数字，未换算）”说明与“已换算”提示；点击“在标题中注明
  单位”后标题变化，未点击时标题不变；同列百分号混用时图表不变且对应单元格高亮。

### T154 - [引擎] PNG 真实倍率离屏渲染

- Status: Needs_Review
- Gate: 完整（触及 `packages/editor`）；packet 与 evidence 在执行时生成
- Size: 中
- Depends on: 规划与 TDR-027-G（G1 引擎修正）已于 2026-11-30 获批
- Goal: 让 PNG 导出在请求的 `pixelRatio` 下真实渲染，消除 `pixelRatio` 大于 `devicePixelRatio` 时的位图放大。
- Files: `packages/editor/src/export/pngExport.ts`、`packages/editor/src/rendering/g2/exportRuntime.ts`、
  `packages/editor/tests/export/**`、`e2e/export.spec.ts`、`CHANGELOG.md`（Unreleased）。
- Public API: `ExportOptions` 与 `ExportResult` 签名和取值范围不变，输出宽高不变，只提高同尺寸下的细节，
  不构成公共 API 或 schema 变更。若实现需要新增直接依赖（如 `@antv/g`），属于依赖闸门，须单独批准。
- Version: 不修改 `packages/tellplot/package.json` 的 `2.0.0` 与 release descriptor；变更记入 CHANGELOG
  `Unreleased`；2.0.0 之后的版本为 `FSL-1.1-MIT` 且暂停 npm 发布，版本号在恢复发布时另行决定（TDR-027-H）。
- Acceptance: US-011、FR-012、FR-021、SC-003。RED：在 `devicePixelRatio=1` 的 Chromium 中导出 3x，证明当前
  输出缺少细节（例如离屏 backing store 宽度等于逻辑宽度，或文字边缘像素对比低于 3x 原生渲染）；GREEN 后同一
  测试通过；既有屏幕/SVG/PNG 一致性、2/4 序列、正负零与空数据导出测试保持通过；完整质量矩阵与三层终审通过。

### T155 - 高清导出与复制图片

- Status: Needs_Review
- Gate: 轻量
- Size: 小到中
- Depends on: T153、T154
- Goal: 工作台导出菜单提供 PNG 1x/2x/3x（默认 2x）、透明背景、SVG、复制图片与降级面板；文件名使用图表名称。
- Files: `apps/playground/src/workbench/ExportMenu.tsx`、`copyImage.ts`、`clipboard.ts`、
  `ExampleWorkbench.tsx`；`e2e/online-export.spec.ts`；受影响的 `e2e/export.spec.ts` 用例。
- Acceptance: US-011、FR-021。Chromium E2E：2x/3x 尺寸正确；透明选项下四角像素 alpha 为 0；授予剪贴板权限
  后复制图片可读回 `image/png`；模拟 `ClipboardItem` 不可用或写入被拒时出现降级面板且可下载；SVG 导出保持可用。

### T156 - 匿名度量客户端与隐私说明

- Status: Needs_Review
- Gate: 轻量
- Size: 中
- Depends on: TDR-027-A、TDR-027-D 已于 2026-11-30 获批（生产发送另需 T158 前所有者完成接收端部署）
- Goal: 实现事件白名单与属性分桶（引用 `apps/collector/src/contract.ts`）、匿名标识、关闭与重置、
  `globalPrivacyControl` 默认不发送、首次进入的非阻断说明（“告知 + 可关闭”）、`/privacy` 页面（事件保存 180
  天、`SUPPORT.md` 所列 GitHub 联系渠道）与 CSP `connect-src` 增加 `https://api.tellplot.com`，并在工作台各关键
  动作处埋点。
- Files: `apps/playground/src/telemetry/**`、`App.tsx`、`siteRouting.ts`、`siteMetadata.ts`、`vite.config.ts`、
  `public/sitemap.xml`、`vercel.json`、`apps/playground/tests/telemetry/*.test.ts`、
  `apps/playground/tests/deploymentConfig.test.ts`、`apps/playground/tests/siteContent.test.ts`、
  `e2e/online-telemetry.spec.ts`。
- Acceptance: US-013、FR-022、NFR-005、NFR-010。单元测试：未知事件或属性被拒绝、属性只取枚举与分桶、无发送
  地址或非生产源时不发送、关闭统计后不发送、重置生成新标识。E2E：拦截全部请求，完整走一遍粘贴、编辑、导出后
  请求体不含 fixture 中任何金额、名称、注释字符串；首次发送前说明可见；`/privacy` 直接访问与刷新可用。

### T157 - 度量接收端（事件端点）

- Status: Needs_Review
- Gate: 轻量门禁（章程 0.7.0，TDR-027-I），并包含强制安全测试，详见 `plan.md` Quality Gates
- Size: 小到中
- Depends on: TDR-027-A 已于 2026-11-30 获批
- Goal: 按 TDR-027-A 实现事件接收端：闭合 schema 校验、白名单、大小上限、来源限制、服务端写入日期与 ISO 周、
  不保存 IP 与 User-Agent；提供数据库迁移与 SC-009、SC-010、SC-012 查询。
- Files：`apps/collector/**`（`src/`、`migrations/`、`queries/`、`tests/`、`wrangler.toml`、
  `package.json`）；`vitest.config.ts` 增加 collector 项目。
- Acceptance: US-013、FR-022、SC-009、SC-010、SC-012。单元测试：合法事件写入；未知事件、未知字段、超长、
  非白名单来源、错误内容类型被拒；写入记录不含 IP 与 User-Agent；查询在固定样本数据上给出预期计数。

### T158 - 批次 A 上线

- Status: Needs_Review（上线日 2026-12-05，记录见 `.ai-platform/docs/tasks.md` 的 G009 小节）
- Gate: 远程闸门（所有者外部操作 + 合入 `main` 授权）
- Size: 小
- Depends on: T153、T155、T156、T157；所有者完成 `plan.md` External Operations 第 1 项
- Goal: 批次 A 合入 `main` 并由 Vercel 部署 Production；生产冒烟确认粘贴、导出、复制图片和事件接收可用。
- Files: 无代码文件；冒烟结果记入 `.ai-platform/docs/tasks.md` 的 G009 小节。
- Acceptance: SC-009、SC-010 的数据从此开始累积，上线日（`Asia/Shanghai`）记入 G009 小节，作为 SC-010 8 周
  窗口的起点；生产页面请求只指向站点自身与接收端；冒烟数据已删除。

## Batch B

### T159 - 图表文件与库记录 schema

- Status: Pending
- Gate: 轻量
- Size: 小
- Depends on: T158；TDR-027-B、TDR-027-C 已于 2026-11-30 获批
- Goal: 以纯函数实现图表文件外壳（序列化、解析、校验）与本地库记录 schema 和版本检查。
- Files: `apps/playground/src/library/chartFile.ts`、`libraryRecord.ts`；对应测试。
- Acceptance: US-010、FR-011、FR-020。单元测试：往返一致；未知格式版本、未知字段、超过大小上限、损坏 JSON、
  配置或视图不合法、`chartType` 与视图不符时拒绝并给出路径；不存在启发式迁移分支。

### T160 - 本地存储与自动保存

- Status: Pending
- Gate: 轻量
- Size: 中
- Depends on: T159
- Goal: 实现 IndexedDB 存储适配、去抖自动保存、hidden 时立即保存、多标签冲突提示、存储不可用与配额不足提示、
  用户主动申请持久化存储。
- Files: `apps/playground/src/library/libraryStore.ts`、`ExampleWorkbench.tsx`；`e2e/online-library.spec.ts`。
- Acceptance: US-010、FR-020。Chromium E2E：编辑后刷新恢复；两个标签页同时修改时出现冲突提示且不静默覆盖；
  存储被禁用时出现提示且工作台仍可用。

### T161 - 图表库与图表文件 UI

- Status: Pending
- Gate: 轻量
- Size: 中
- Depends on: T160
- Goal: 图表库面板（列表、打开、重命名、复制、删除确认、无法打开的记录）、图表文件导出与导入、常驻本机存储说明。
- Files: `apps/playground/src/library/LibraryPanel.tsx`、`ExampleWorkbench.tsx`、`playground.css`；
  `e2e/online-library.spec.ts`。
- Acceptance: US-010、FR-020。Chromium E2E：库操作全流程；导出文件在新的 browser context 导入后数据、配置、
  视图一致；导入非法文件时给出中文原因且库不变；本机存储说明可见。

### T162 - 批次 B 上线

- Status: Pending
- Gate: 远程闸门（合入 `main` 授权）
- Size: 小
- Depends on: T161
- Goal: 批次 B 合入 `main` 并部署；生产冒烟确认自动保存、刷新恢复与文件往返。
- Acceptance: `chart_reopened` 事件开始出现；冒烟数据已删除。

## Batch C

### T163 - 分析师首页与一键示例

- Status: Pending
- Gate: 轻量
- Size: 中
- Depends on: T158
- Goal: 首页第一屏改为“粘贴数据，调整叙事，导出图片”与进入工作台主操作；首页与工作台提供一键示例；开发者
  内容与文档入口移到次要位置；更新站点元数据描述。
- Files: `apps/playground/src/HomePage.tsx`、`SiteHeader.tsx`、`SiteFooter.tsx`、`siteMetadata.ts`、
  `exampleCatalog.ts`、`DocsPage.tsx`、`playground.css`；`apps/playground/tests/siteContent.test.ts`；
  `e2e/online-home.spec.ts`、受影响的 `e2e/showcase.spec.ts`。
- Acceptance: US-012、FR-015、NFR-009、SC-012。站点内容测试断言第一屏文案、主操作与导航次序；E2E：从首页
  一键示例进入工作台并完成一次编辑与导出；示例来源在度量中记为 `sample`。

### T164 - 专业版入口与邮箱端点

- Status: Pending
- Gate: 轻量；接收端部分同 T157
- Size: 小
- Depends on: T158；付费能力文案由本任务起草，所有者在批次 C 上线（T165）前过目确认
- Goal: 工作台与首页的专业版入口和说明；同意勾选后提交邮箱；接收端增加邮箱端点（格式校验、去重、蜜罐字段、
  大小上限、不与匿名标识关联）与 SC-011 查询；隐私页补充邮箱条款（只用于上线通知，通知发出后删除，自提交日起最长 12 个月；删除请求经
  `SUPPORT.md` 所列 GitHub 渠道，提醒不要公开写出邮箱）。
- Files: `apps/playground/src/pro/**`、`HomePage.tsx`、`ExampleWorkbench.tsx`、`telemetry/PrivacyPage.tsx`；
  `apps/collector/**`；对应测试与 `e2e/online-home.spec.ts`。
- Acceptance: US-014、NFR-005、NFR-010、SC-011。单元测试：非法邮箱、重复邮箱、蜜罐命中、超长请求被拒；请求体
  只含邮箱、同意版本与入口位置。E2E：未勾选不可提交；提交请求只发往接收端；没有任何功能被限制。

### T165 - 批次 C 上线与 G009 收口

- Status: Pending
- Gate: 远程闸门（合入 `main` 授权）；目标级收口按轻量门禁
- Size: 小
- Depends on: T162、T163、T164
- Goal: 批次 C 上线与冒烟；汇总三个批次的门禁结果、已知偏差与 SC 查询入口；更新 `product-design.md`、
  `AGENTS.md`、`docs/roadmap.md` 的 G009 状态；G009 进入 `Needs_Review`。
- Acceptance: 全部任务完成；`pnpm format:check`、`pnpm lint`、`pnpm typecheck`、`pnpm test:unit`、Chromium
  主流程 E2E 全部通过；SC-009 至 SC-012 的判定在 8 周观察期后由所有者执行，不作为本任务完成条件。

## Exploration

### T166 - SVG 转 PowerPoint 形状探索

- Status: Ready
- Gate: 无（不改代码，不作为验收条件）
- Size: 小
- Depends on: 无（现有 SVG 导出即可开展）；需要所有者在 PowerPoint 中操作
- Goal: 用瀑布图、2 序列与 4 序列比较图（含展开分组区域与注释）的 SVG 导出，在 Windows 与 macOS 的 PowerPoint
  中“转换为形状”，记录文字是否可编辑、字体替换、分组层级、裁剪、颜色与对齐问题。
- Files: 结论写入 `.ai-platform/specs/017-online-tool-phase-1/research-svg-powerpoint.md`（探索时创建）。
- Acceptance: 不适用；结论作为 PowerPoint 插件方向的输入，不阻塞 T165。
