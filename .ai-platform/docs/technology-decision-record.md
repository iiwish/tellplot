# TellPlot 技术决策记录

## Metadata

- Version: 0.17.0
- Status: Confirmed
- Last updated: 2026-11-30
- Approval: TDR-001 至 TDR-024 的有效决策已按既有记录确认；用户于 2026-08-12 批准 G003 产品范围、
  精确 breaking public contract、TDR-025、technical plan 与 T135-T141 work graph；用户于 2026-08-28
  批准 TDR-026、G003-R1 Technical Plan 与 T142-T145 Work Graph；用户于2026-08-31完成 G003-R2A、
  G003-R2B与 T146-T149目标级验收；用户于 2026-11-30 批准 TDR-027（除 TDR-027-I 外各子项）及其对 TDR-024
  的 CSP 修订

## Decision Context

TellPlot 需要在财务正确性、直接操作体验和可嵌入性之间取得平衡。当前技术方向只覆盖已经确认的产品约束，不承诺未经原型验证的公共 API。

## TDR-001 图表渲染引擎

- Status: Confirmed
- Decision: 第一阶段仅使用 AntV G2 渲染瀑布图、分类条形图和分类柱状图。
- Rationale: G2 已提供图形事件、状态以及 enter/update/exit 动画；单引擎可以减少命中测试、坐标映射、导出和动画状态的重复实现。
- Alternatives: ECharts、Vega、D3、自研 Canvas 渲染层。
- Consequences: 第一阶段的图表能力受 G2 可扩展边界约束；不建设多引擎适配层。
- Exit criteria: 只有真实原型证明 G2 无法满足阻断性交互或导出需求，才重新评估渲染引擎。

## TDR-002 编辑状态与命令模型

- Status: Confirmed
- Decision: 原始 `SourceData`、可编辑 `ViewSpec` 和可重放 `CommandLog` 分离；所有编辑入口调用同一套类型化命令。
- Rationale: 该模型让直接操作、结构大纲、键盘和宿主调用共享财务不变量、撤销重做、审计和冲突处理边界。
- Alternatives: 直接修改 G2 options、各交互入口维护独立状态、宿主直接替换完整图表配置。
- Consequences: 第一阶段必须先定义 schema、命令前置条件和不变量，再实现图表交互。
- Exit criteria: 无。该决策属于产品正确性约束，变化需要同步修改项目章程。

## TDR-003 UI 动画依赖

- Status: Confirmed
- Decision: G2 负责图表画布内的图形过渡；拖拽期间位置直接跟随指针。Phase 1A 不引入 Motion，简单 DOM 反馈使用 CSS transition；只有后续原型证明复杂布局连续性需要它时才单独引入。
- Rationale: 图表动画和 DOM 布局动画属于不同渲染树。由 Motion 接管 G2 Canvas 会形成双状态源，而完全手写 DOM 重排动画会增加中断、reduced motion 和布局测量成本。
- Alternatives: 只使用 CSS/Web Animations API、Motion 同时负责图表与 UI、自建 `AnimationEngine`。
- Consequences: 初始依赖更少，图表和 UI 动画的所有权清晰。复杂 DOM 布局动画需要通过真实原型证明 CSS 无法以更低复杂度完成。
- Acceptance threshold: Motion 只有在显著减少已存在的 DOM 重排代码，并满足可打断、低弹性和 `prefers-reduced-motion` 要求时才引入。
- Rejected boundary: 不创建独立通用动画引擎，不使用弹簧插值追赶拖拽指针。

## TDR-004 仓库与包边界

- Status: Superseded by TDR-022
- Decision: 使用 pnpm workspace。`packages/editor` 是唯一产品包，内部按 `domain`、`charts`、`rendering/g2`、`interactions`、`components`、`export` 和 `styles` 分层；`apps/playground` 是薄参考编辑器；`e2e` 保存跨包浏览器测试。
- Rationale: 单产品包避免过早拆分公共 core；chart-family ownership 与共享 G2 runtime 已由 waterfall 和 categorical 两类真实消费者证明。参考编辑器不复制业务逻辑。
- Alternatives: 单应用仓库、`core` 与 `react` 多包、通用插件式图表框架。
- Consequences: 没有独立发布与版本价值前不拆分 `core` 包；公共入口只导出稳定组件、类型和宿主集成契约。

## TDR-005 状态与 React 集成

- Status: Superseded by TDR-022
- Decision: 领域命令执行器是纯函数；React 组件通过 reducer 持有 `EditorSession`。G2 生命周期封装在单独 adapter 组件内，不把 G2 chart instance 写入领域状态。
- Rationale: 纯领域状态便于 TDD、重放、序列化和宿主复用；命令历史不依赖 React 或 G2。
- Alternatives: 全局状态库、直接修改 G2 options、每个组件维护局部业务状态。
- Consequences: Phase 1A 不引入 Redux、Zustand 或其他全局状态库。

## TDR-006 拖拽与键盘排序

- Status: Superseded by TDR-022
- Decision: 图表拖拽使用 Pointer Events 与 G2 命中信息；结构大纲使用稳定版 `@dnd-kit/core` 和 `@dnd-kit/sortable`，同时提供键盘排序按钮与快捷操作。
- Rationale: 图表拖拽必须理解坐标轴和锁定项，通用 DOM 拖拽库不能代替；结构大纲需要成熟的传感器、碰撞检测和键盘能力。
- Alternatives: HTML Drag and Drop、Motion Reorder、完全手写 DOM 拖拽。
- Consequences: dnd-kit 只存在于 React UI 层，不进入领域包边界或图表 adapter。

## TDR-007 工具链与质量门槛

- Status: Confirmed
- Decision: 使用 Node 22.13+、pnpm 11、TypeScript 6、React 19、Vue 3、Vite 8、Vitest 4、Playwright 1.61、ESLint 10 和 Prettier 3。包构建采用 tsup，应用构建采用 Vite。
- Rationale: 这些版本在 2026-07-15 的 npm registry 中互相兼容，并支持严格类型、现代 ESM、快速单测与真实浏览器验证。
- Alternatives: 单一 Vite 构建所有目标、Rollup 手工配置、Jest、仅浏览器手工测试。
- Consequences: 开发环境最低 Node 版本由 ESLint 与 Vite 的兼容交集决定；依赖使用精确版本并由 lockfile 固化。

## TDR-008 测试分层

- Status: Confirmed
- Decision: 领域和投影逻辑使用 Vitest TDD；imperative runtime 与 React/Vue adapter 使用各自生命周期测试；拖拽、导出、键盘、可访问性和真实 G2 渲染使用 Playwright；浏览器性能门禁运行生产 Vite 构建；公共 `tellplot` 包的全部子路径通过 build、publint、类型消费与 framework matrix 验证。
- Rationale: Mock 无法证明 Canvas 命中、拖拽、导出或真实布局正确，纯 E2E 又无法高效覆盖不变量组合。
- Alternatives: 只做单元测试、只做 E2E、截图代替行为断言。
- Consequences: coverage 只作为最低信号；财务不变量、失败路径和浏览器证据是阻断门槛。

## TDR-009 递归分组树

- Status: Confirmed
- Decision: `ViewSpec` 使用规范化邻接树；`rootOrder` 保存根节点，group entity 的 children 可以引用 contribution 或 group。父级索引、叶子来源、层级和聚合值全部派生，不重复持久化。
- Rationale: 稳定 node ID 和单一树结构可以统一嵌套分组、折叠恢复、撤销重做、宿主命令和大纲层级，避免在 group 与 source 之间维护多份父子关系。
- Invariants: 每个非根节点只有一个父级；禁止循环、孤儿、重复成员和跨 subtotal segment；每组至少两个直接子节点；每个 contribution 恰好覆盖一次。
- Consequences: validator、command executor、projection、outline、persistence 与 property tests 使用同一递归语义；模型不硬编码最大分组深度。

## TDR-010 图表手势状态机

- Status: Confirmed
- Decision: 图表手势采用 `idle -> pending-bar -> dragging` 与 `idle -> marquee` 两条互斥路径。项目在物理 category axis 移动达到 4px 才开始拖动，空白区域拖动显示选区；锁定项目和只读模式保留 pending 点击选择，拖动尝试不进入 dragging。拖动和框选预览属于临时交互状态，提交时只产生一个领域命令。
- Rationale: 该状态机避免点击选择、柱子拖动和空白框选争夺 pointer，并保持一次用户意图对应一次撤销。
- Marquee grouping: 图表框选和大纲多选先把可见命中归一化为最低共同容器下的直接子节点。选择只覆盖
  展开分组内的连续子集时在该分组内创建子分组；选择跨越边界时，后代提升为共同父级下的完整 group
  节点。归一化不自动补齐普通间隔节点，不允许产生单成员父分组，并在确认前显示实际生效范围。
- Chart boundary: 图表和结构大纲都把落点解析为 `before`、`after` 或 `inside`，并提交相同的 container/index
  命令。图表使用 pointer down 时的 G2 scene category-axis 边界快照，waterfall/column 使用 X，bar 使用
  Y，value-axis 位移不影响目标；结构大纲保留完整层级与键盘入口。
- Group cleanup: 跨容器移动使来源分组只剩一个直接子节点时，命令执行器用该子节点替换来源分组，并在
  同一次状态提交中删除来源分组的折叠、注释和强调状态；一次 undo 恢复完整移动与分组。
- Motion: G2 负责柱子重投影，DOM overlay 负责真实图标按钮和命名对话框；不引入额外动画库。

## TDR-011 品牌与仓库身份

- Status: Confirmed
- Decision: 产品使用 `TellPlot` 品牌，规范代码仓库为 `iiwish/tellplot`，公共 npm 包为 `tellplot`；
  `@tellplot/*` 仅用于 private workspace layer 标识。仓库使用独立根历史，初始提交承载已经验收的瀑布图
  基础切片与对应 SSOT/evidence。公共 package naming 由 TDR-023 固定。
- Rationale: 产品定位是基于 G2 的轻量可编辑基础图表库，不让底层渲染实例或单一交互实现进入长期品牌与公共 API。独立根历史让仓库只保留当前架构和可验证资产。
- Public identity: npm 包为 `tellplot`，React 入口为 `tellplot/react`；DOM scope 使用 `[data-tellplot]`；
  CSS 使用 `.tp-` / `--tp-` 前缀；运行时错误类型使用 `TellPlot*`；环境变量使用 `TELLPLOT_*`。
- Historical boundary: `.ai-platform/evidence/**` 中的既有 patch 是不可变验收记录，可以保留交付时使用的旧标识；当前源码、配置和规范文档不得继续暴露旧命名空间。
- Consequences: 首次远程提交前必须完成全量品牌残留扫描、包消费测试、浏览器矩阵和干净安装验证。

## TDR-012 安全图表配置层

- Status: Confirmed
- Amendment: schema `3.0.0` comparison appearance 与只读 legend 由 TDR-025 增补；v1/v2 配置行为不变。
- Decision: `ChartEditor` 通过 `ChartConfig.appearance` 控制标题、财务语义色、坐标轴、数值/分组标签、
  Tooltip、数字格式、动画和展开分组区域。标签支持显示、内外位置、有限偏移、颜色、字号、字重、可选
  背景。内部解析器生成确定的默认值并映射为屏幕与导出共享的 `G2Spec`。
- Rationale: 宿主需要常见呈现配置，但任意 G2Spec merge 会破坏稳定编码、拖拽命中、导出一致性和公共 API 可演进性。
- Ownership: G2 `data`、transform、encode、key、band geometry、chart instance、renderer、事件和交互状态由内部 adapter 独占。
- Persistence: `ChartConfig.appearance` 是宿主级配置，不进入 `ViewSpec`；需要持久化的呈现语义必须通过单独 schema 版本决策。
- Runtime safety: 无效数字和空字符串回退到安全默认值；动画时长和小数位被限制在文档范围；reduced motion 始终优先。
- Rejected alternatives: 原始 `G2Spec` prop、任意 spec transform、chart instance ref、深度 merge G2 options。

## TDR-017 展开分组区域

- Status: Confirmed
- Amendment: comparison value label、annotation 与多序列 group extent/anchor 由 TDR-025 增补；本决策的
  v1/v2 scalar text/region 路径保持有效。
- Decision: 展开分组投影为共享的 renderer-neutral `ExpandedGroupRegion`，包含稳定 group ID、label、depth、
  第一个和最后一个可见节点、可见成员的数值上下界，以及第一个成员的柱顶标签锚点。waterfall、column
  和 bar 的 G2 spec 在主 interval 之前渲染有界 `range` 矩形，并在 interval 之后用高 `zIndex` 的独立
  `text` mark 渲染标签；bar 继续由同一 coordinate transpose 负责方向转换。柱形数值标签同样由 interval
  之后的独立 `text` mark 渲染，显式锚定真实数值端点。value label 使用 `zIndex: 5`，group label 使用
  `zIndex: 10`，不依赖 interval 内部 label 的绘制顺序。
- Appearance: `ChartConfig.appearance.labels` 以可序列化语义配置标签显示、内外位置、有限偏移、颜色、
  字号、字重和可选背景。分组区域启用状态与有限透明度位于 `groupRegion`，未指定的分组标签颜色继承
  `palette.group`。密集度使用内部 `auto` 策略；碰撞选项不开放，避免透传对独立 text mark 无法可靠
  生效的 G2 label transform。交互时的选中和落点强调属于内部临时状态，不进入 `ViewSpec`。
- Interaction ownership: 背景和标签 mark 均不拦截柱形事件或空白框选。拖拽落点继续来自 G2 scene category-axis
  边界，禁止用 DOM 估算固定柱宽、行高或 plot geometry。
- Export: 屏幕、SVG 与 PNG 使用相同 region projection 和 G2 spec；折叠分组只显示聚合 mark，不渲染展开
  背景。
- Rejected alternatives: CSS 绝对定位背景、Canvas 手绘 overlay、第二套 scale、原始 G2 callback 配置和新动画
  依赖。

## TDR-013 多图表数据合同与命令策略

- Status: Confirmed
- Amendment: schema `3.0.0` comparison variant 与 private categorical generation routing 由 TDR-025 增补；
  schema `1.0.0` / `2.0.0` 路径保持有效。
- Decision: `SourceData` 使用显式 schema generation 与 `dataKind` 判别 waterfall/categorical；现有
  `1.0.0` waterfall wire shape 原样兼容，新 chart family 使用 `2.0.0`。`ViewSpec` 共享递归叙事树，并在
  current schema 中支持 `waterfall | bar | column`。source/view compatibility 使用严格矩阵，不启发式推断，
  不隐式迁移。
- Command ownership: tree transform、history、revision、annotation 和 emphasis 保持一份；waterfall
  anchor/segment 与 categorical movable-item 差异由最小内部 chart policy 提供。policy 不属于公共 API，
  不接受宿主 callback。
- Rationale: 放宽 waterfall validator 会让缺失 anchor 的错误输入被误判为分类数据；复制命令内核会产生
  多个状态源。显式判别联合同时保护 legacy compatibility 与 strict TypeScript exhaustiveness。
- Consequences: validator、session、fingerprint、persistence 和 executor 必须覆盖 legacy/current 分支；
  command wire shape 保持不变；bar/column 不建立独立领域模型。
- Rejected alternatives: 把 categorical 解释为无 anchor waterfall、按 item shape 推断 family、复制分类命令
  executor、公共 ChartPlugin registry、静默 schema upgrade。

## TDR-014 分类图方向与 G2 边界

- Status: Confirmed
- Amendment: comparison series band、scene receipt 与 category geometry 由 TDR-025 增补；v2 scalar
  bar/column encode保持不变。
- Decision: column 使用 canonical `x = nodeId, y = amount` Cartesian interval；bar 保持同一语义 encode，
  使用 G2 `coordinate.transform: transpose`。`ViewSpec.rootOrder` 始终保存逻辑顺序，column 首项位于左侧，
  bar 首项位于顶部。
- Interaction ownership: direct reorder 读取 G2 scene bounds，并在物理 category axis 上计算 collision；
  waterfall/column 使用 X，bar 使用 Y。value-axis 位移与 mark 长度不参与排序，不猜测固定柱宽或行高。
- Runtime extraction: categorical vertical slice 通过前不建立公共或内部通用插件框架；两类 chart green 后只
  抽取真实重复的 G2 load/render/destroy、animation finish、event cleanup 与 offscreen export lifecycle。
- Rationale: transpose 保留统一 categorical spec 语义，并让 G2 负责坐标变换；延迟抽象符合项目章程
  P-006 与 P-009。
- Rejected alternatives: 手工交换并分叉两套投影、DOM 模拟图形、第二渲染引擎、新动画框架、raw G2Spec。

## TDR-015 轻量基础图表产品边界

- Status: Confirmed
- Decision: TellPlot 是基于 G2 的轻量可编辑基础图表库。核心只包含图表家族、类型化数据、语义配置、
  编辑交互、历史、持久化和导出，不包含 AI、Agent、Dashboard、服务端工作流或通用 plugin registry。
- G2 ownership: G2 独占 marks、encode、scene bounds、renderer 和图形动画；TellPlot 只封装已被真实图表
  消费的 lifecycle 与业务语义。
- Expansion: 新图表家族在独立目标中按需求增加，不为未来图表预建 registry、adapter hierarchy 或公共
  extension hook。
- Rationale: 小核心、稳定 API 和逐图表验证比大而全的框架更符合项目目标，也避免重复建设 G2。
- Rejected alternatives: 自研图表引擎、任意 G2Spec 透传、通用 BI 平台、模型驱动图表生成平台。

## TDR-016 目标级交付

- Status: Confirmed
- Decision: 后续开发以大目标为用户审批和验收单位。目标内可以包含多个内部任务、TDD 循环和缺陷修复，
  执行过程中不设置逐任务用户验收；目标完成后统一进入 `Needs_Review`。
- Mandatory gates: 新产品范围、breaking API、schema、依赖、远程 Git、publish 和 release 仍需独立明确批准。
- Evidence: 内部任务保留可复核的测试和 diff evidence，但用户默认只查看目标级结果、风险和验收材料。
- Rationale: 保留工程可追踪性，同时避免把用户拖入微任务和流程负担。

## TDR-018 开源官网与示例目录

- Status: Confirmed
- Decision: `apps/playground` 使用现有 React/Vite 单页应用承载品牌首页、示例中心、文档入口和在线工作台。
  路由使用本地 history API；真实预览直接消费 `tellplot/react` 的 read-only `ChartEditor`；示例内容目录保持 playground
  私有和显式。
- Visual ownership: G2 继续负责图形过渡；网站导航、hover 和进入反馈只使用 CSS。网站不引入远程字体、
  图片、router、docs、编辑器或 animation dependency。
- Runtime boundary: 工作台继续使用既有 SourceData/ViewSpec/Command 路径；网站不复制领域状态，不向
  `tellplot` 导出示例 registry 或页面组件。
- Rationale: 以真实产品为展示资产可以同时提升开源发现、示例浏览和手工验收体验，而不增加核心库重量。
- Rejected alternatives: 独立重型文档站、静态图表截图、通用示例插件协议、第二图表渲染层。

## TDR-019 首个公开 Beta 发布

- Status: Superseded
- Release source: 只从干净 `main` 的确定 commit 生成网站、tag、GitHub Release 和 npm tarball；fresh clone
  必须能够使用锁定工具链复现发布门禁。
- Distribution: `@tellplot/editor@0.1.0-beta.1` 使用公开 `beta` dist-tag，不占用 `latest`。
- Architecture: 保持 `domain -> charts -> G2 runtime -> React surface` 的现有分层，不在发布前增加
  registry、图表家族或大型 Canvas 重构；T120 补强依赖方向和 runtime cycle 自动门禁。
- Public surface: GitHub 仓库、生产网站、README/LICENSE/CHANGELOG、贡献与安全资料、package metadata
  必须在 npm publish 前对公开用户可访问。
- Supply chain: 优先使用 Trusted Publishing；直接发布必须使用 2FA 或受限 token。凭据不得进入仓库、
  构建产物、日志或 evidence。
- Human gates: G002 系列目标级验收后重新批准 G004；push、merge、仓库公开、production deploy、DNS、
  tag、GitHub Release 和 npm publish 在实际执行前仍需独立明确授权。
- Rationale: Beta 应当可追溯、可复现且需要用户主动 opt-in；公开分发不能依赖私有仓库、失效主页或
  未提交工作区。
- Rejected alternatives: 从 dirty worktree publish、Beta 占用 latest、先扩展更多图表、发布前全面重构。

## TDR-020 声明式公共配置 API

- Status: Confirmed
- Decision: framework-neutral 入口为 `createEditor`，React/Vue 入口为 `ChartEditor`，必需配置为判别式
  `config: ChartConfig`。`type` 与
  `data` 家族在编译期和 `validateChartConfig` 运行时同时校验；呈现与编辑器选项分别位于
  `config.appearance` 和 `config.editor`。
- State boundary: `ChartConfig` 表达宿主意图，`ViewSpec` 表达排序、分组、折叠、固定、注释与强调；
  受控模式使用 `view` 和 `onViewChange`，非受控模式由 facade 创建并维护兼容视图。
- Internal boundary: resolved appearance、projection、G2 spec、chart
  instance 和 runtime handle 不从 package entry 导出。
- Playground: 实时工作台分别编辑公共 `tellplot.config.json` 与 `tellplot.view.json`，不执行 JavaScript，
  非法草稿不改变最后一次合法图表。
- Rationale: 单一声明式配置降低首次接入认知负担，同时保留确定性领域状态、G2 ownership 和高级命令 API。
- Rejected alternatives: 分散顶层 props、把私有 document wrapper 当作配置、raw G2Spec、双公共组件入口。

## TDR-021 首个稳定版 1.0

- Status: Confirmed
- Version: 公共包 `tellplot` 使用 `1.0.0`；本地候选和未来公开版本使用相同稳定 metadata。私有 workspace
  layers 使用非发布版本，不独立形成兼容承诺。
- Compatibility: 1.x 遵循 Semantic Versioning；runtime exports、公共类型、schema、错误码和 peer/browser
  合同只允许向后兼容扩展。弃用至少跨一个 minor，并提供迁移说明。
- Release source: 本地目标使用隔离源码复演；公开 npm/GitHub/网站发布只允许来自独立授权后的干净
  commit、tag 和可追溯 tarball。
- Quality: architecture import graph/cycle、public files、local links、secret/path、单包 tarball、framework matrix、
  current/previous browser、a11y 和 performance 均为阻断门禁。
- Scope: 稳定表示当前 waterfall、bar、column 的文档化能力可被兼容承诺，不表示 TellPlot 已覆盖 G2
  的通用图表范围。
- Rationale: 当前窄公共入口和兼容矩阵已经可以形成稳定合同；不公开 Beta 时，通过本地 tarball consumer
  和隔离源码复演提高首次公开稳定版的前置信心。
- Rejected alternatives: 发布 Beta、用 `0.x` 模糊兼容承诺、为 1.0 增加新图表、从 dirty worktree publish。

## TDR-022 框架无关编辑器架构

- Status: Confirmed
- Decision: TellPlot 使用 `@tellplot/core -> @tellplot/editor -> @tellplot/react|@tellplot/vue` 的依赖方向。
  `@tellplot/core` 持有配置、数据、命令、历史、投影与不变量；`@tellplot/editor` 通过
  `createEditor(container, options)` 持有完整 DOM/G2 编辑器、交互与导出；React/Vue 包只适配宿主生命周期。
- Public contract: imperative instance 提供 `update`、`dispatch`、`undo`、`redo`、`focus`、`getView`、
  `exportImage` 与 `destroy`。所有配置、视图、命令、错误和事件使用共享类型，不暴露 G2 chart instance。
- Runtime boundary: `@tellplot/core` 不访问 DOM；`@tellplot/editor` 不导入 React、React DOM、Vue 或框架专属
  drag-and-drop 库；适配包不得拥有第二套 session、projection、G2 runtime 或交互状态机。
- UI ownership: 完整工具栏、图表直接操作、结构大纲、Inspector、弹层、键盘与无障碍语义由 framework-neutral
  editor runtime 统一拥有。适配包只渲染一个稳定容器并转发更新、事件与实例方法。
- Compatibility: 公开兼容承诺从 `tellplot@1.0.0` 及其文档化子路径开始；不保留旧
  `@tellplot/editor` React component API 或 scoped 包布局。SourceData、ViewSpec、命令和业务不变量继续
  作为产品正确性合同。
- Package strategy: 由 TDR-023 的单包公共分发决策取代；本 TDR 的内部依赖方向和 runtime ownership 保持有效。
- Quality: 包导入无浏览器全局副作用；create/update/destroy 可重复且资源可释放；imperative、React、Vue
  共享 E2E、a11y、performance 和当前/上一浏览器门禁。
- Rationale: 框架无关 imperative runtime 让不同宿主共享完整编辑行为，避免在 React/Vue 中复制高风险的
  财务状态、直接操作和导出实现，同时形成与 G2/ECharts 相同的 DOM 容器生命周期边界。
- Risks: imperative DOM controller 同时协调焦点、Pointer Events、G2 异步生命周期与资源释放；包版本和适配器
  peer 范围必须保持同步。
- Mitigations: store、投影与 runtime ownership 分层；create/update/destroy 和容器独占具有合同测试；React/Vue
  适配共用同一 runtime；真实浏览器覆盖主流程、卸载、双框架与资源清理。
- Rejected alternatives: Vue 内嵌 React root、把 React 打入 editor bundle、两套完整 UI、仅提供 read-only Vue、
  Web Component 作为唯一公共合同、公开旧候选后再迁移。

## TDR-023 单包公共分发

- Status: Confirmed
- Decision: npm 只发布无 scope 的 `tellplot`。公共入口为 `tellplot`、`tellplot/core`、`tellplot/react`、
  `tellplot/vue` 和 `tellplot/styles.css`；`@tellplot/core`、`@tellplot/editor`、`@tellplot/react` 与
  `@tellplot/vue` 只作为 private workspace layers。
- Root contract: `tellplot` 根入口导出 core 领域 API 与 `createEditor`，且在模块加载时不依赖 React 或 Vue。
  `tellplot/core` 提供相同 core-only surface；framework 子路径只在消费者显式导入时加载对应 peer。
- Dependency contract: `@antv/g2@5.4.8` 与 `@antv/g-svg@2.1.1` 是 `tellplot` direct dependencies；React
  18/19 和 Vue 3 是 optional peer dependencies。精确 AntV 供应链 allowlist 与现有 G2 runtime ownership
  不变。
- Build contract: 公共 tarball 可以内联私有 workspace 实现，但不得泄漏无法从 npm 安装的 workspace
  specifier。根、core、React、Vue 提供 ESM、CJS 与 declarations，CSS 使用独立 export。
- Release contract: artifact、availability、preflight、Trusted Publisher 和 staging 只处理一个
  `tellplot-1.0.0.tgz`。未批准的 scoped stage 必须拒绝，scoped bootstrap package 不保留可安装版本；
  `@tellplot` 只作为保留的 organization namespace。
- Compatibility: scoped 四包从未公开稳定发布，不提供兼容 shim 或双发布。1.x 兼容承诺从 `tellplot` 及其
  文档化子路径开始。
- Rationale: 用户安装一个包即可使用 DOM、React 或 Vue；内部仍保持可测试、无环、ownership 清晰的长期
  架构。与 G2/ECharts 一类库相比，这减少 organization、版本同步、Trusted Publisher 和发布原子性的运维
  成本，同时不牺牲 framework-neutral runtime。
- Risks: 聚合 tarball 体积增加；可选 framework peers 可能影响类型解析；多入口 bundling 可能重复代码或
  意外把 framework 带入根入口。
- Mitigations: shared chunks、optional peer metadata、root no-framework consumer、strict peer matrix、ATTW、
  publint、pack allowlist、bundle inspection 和完整 browser matrix。
- Rejected alternatives: 继续发布四包、只发布 imperative 包、把 React/Vue 作为 direct dependencies、
  使用 `@tellplot/tellplot` organization package、公开四包后再合并。

## TDR-024 官网生产托管与 DNS

- Status: Confirmed
- Amended by: TDR-027-A（用户于 2026-11-30 批准）。网站仍为纯静态托管、不引入 Serverless Function 或数据库；
  CSP `connect-src` 由 `'self'` 扩展为同时允许独立接收端源 `https://api.tellplot.com`（Cloudflare Worker + D1，
  不属于网站工程）；新增 `/privacy` 客户端路由，按本 TDR 的 Routing 规则生成 HTML shell 与 fallback。
- Hosting: `apps/playground` 继续作为 React/Vite 官网源码，生产静态产物部署到 Vercel；不引入 SSR、
  Serverless Function、数据库或第二个网站工程。Vercel 项目根目录固定为仓库根目录，构建命令只选择
  `@tellplot/playground`，产物目录为 `apps/playground/dist`。
- Routing: `/`、`/examples`、`/docs` 与 `/playground` 生成带独立 canonical 和社交元数据的 HTML shell；
  Vercel 对已知客户端路由提供显式 fallback，未知直接路径保持 404 语义。客户端导航同步更新 document
  title、description、canonical 与 Open Graph URL。
- Toolchain: 部署使用 Node 22 与精确 `pnpm@11.1.3`。在 Vercel 尚未原生承诺 pnpm 11 时，install/build
  command 通过 `npx pnpm@11.1.3` 显式执行，不降低仓库已验收的 release toolchain。
- Delivery: GitHub `main` 是 Production source，提交产生 Vercel 部署；先验收 Preview，再提升 Production。
  Vercel deployment URL 用于预览，`tellplot.com` 是唯一 canonical production origin。
- DNS: Cloudflare 保持权威 DNS，不迁移 nameserver。Vercel 持有域名绑定与 TLS；Cloudflare 只配置 Vercel
  要求的 apex 与 `www` 记录，切换时避免与旧记录冲突，`www` 永久重定向到 apex。
- Security and caching: hashed `/assets/*` 使用长期 immutable cache；HTML 保持 revalidate。所有响应提供
  CSP、nosniff、referrer、permissions 与 frame-ancestors 防护；网站不得把凭据或运行时 secret 打入客户端。
- Rationale: 当前官网是无服务端状态的 Vite 应用，Vercel 原生 Preview、Production、TLS 与 Git source
  traceability 足以满足发布目标；保留 Cloudflare DNS 可避免域名托管迁移并保持回滚控制。
- Rejected alternatives: 继续只提供 localhost、把官网并入 npm tarball、为静态页面引入 Next.js/SSR、
  迁移 Cloudflare nameserver、直接从 dirty worktree 部署、为 Vercel 降低整个仓库 pnpm 主版本。

## TDR-025 多序列分类比较与 G2 几何合同

- Status: Confirmed
- Amends: TDR-012、TDR-013、TDR-014、TDR-017。
- Compatibility: 本决策只增加 schema `3.0.0` comparison 路径，不取代 v1/v2 scalar source、projection、
  appearance、label、group region、geometry 或 export 行为。TDR-021 只允许形成 local `tellplot@2.0.0`
  candidate，不构成 publish、tag、GitHub Release 或 production promotion 授权。

### Schema And Module Boundary

- schema `3.0.0` 是 categorical family 的独立 comparison generation。core 新增独立 comparison source/view/
  projection types 与 projector；v2 `CategoricalDatum` / `projectCategorical` 保持精确合同。
- editor private projection/spec/export routing 使用 `family:'categorical'` 加
  `generation:'scalar'|'comparison'` 精确判别，不把 comparison datum伪装为 scalar，不增加 public chart type、
  family、registry 或 G2 handle。
- category source item 仍是唯一 ViewNode；series value不进入command、selection、pin、annotation、emphasis、
  history或persistence tree。collapsed group只对每个series独立执行compensated sum，不定义跨series total。

### Main G2 Mark And Series Order

- 每张 comparison chart 只有一个可交互 interval child mark。adapter 按 category-major、series-minor 展开
  datum，使用 `x=nodeId`、`y=amount`、`series/color=seriesId` 与 collision-free JSON tuple element key。
- category、series与color ordinal domain显式来自authoritative projection/source order。series band使用
  `paddingInner=0.08`、`paddingOuter=0`；interval使用 `dodgeX(groupBy:'x', padding:0.08)`，不按value排序。
- column category scale `reverse:false`；bar保持同一encode，使用G2 transpose且category scale
  `reverse:true`。G2继续拥有band offset、coordinate mapping、marks、animation与renderer。
- color只表达series identity；正负通过zero baseline、方向与带符号文本表达。只读color legend默认显示，
  显式关闭legend filter/highlight。shared Tooltip按current source series ordinal排序，不依赖scene join order。

### Labels, Annotation And Group Region Amendment

- G2 5.4.8 standalone text mark没有series band placement；comparison per-series label禁止使用
  `text + dodgeX`。每个 node × series 使用透明 point helper和attached label，point与interval共享相同
  x/y/series scale factory、domain与padding。
- nonzero category或collapsed-group annotation每node只建立一个series-positioned point anchor：选择
  `abs(amount)`最大series，tie按source registry顺序；all-zero annotation使用无series channel的透明point
  anchor与attached label，位于完整G2 category band center与zero baseline。
- point helper使用独立namespaced JSON tuple key，且固定为不参与axis、legend、Tooltip、animation或pointer
  events。label先按plot bounds翻转到interior方向，再执行contain约束；不得用DOM、固定柱宽或第二套scale猜测。
- comparison expanded-group region的value extent为
  `min(0, all visible member x series amounts)` 至 `max(0, ...)`，category extent覆盖first/last visible member
  的完整band。group label使用无series channel的透明point与attached label，锚定first visible member的完整
  cluster center与`valueEnd`，不绑定或冒充任何series，并共享plot-interior flip/contain transform；nested
  depth offset与appearance继续复用现有policy。collapsed group不画expanded region。
- v1/v2继续使用TDR-017已确认的standalone text value/group labels与scalar region anchor。

### Authoritative Scene Receipt And Geometry

- comparison main view与interval child mark使用private固定identity；scene receipt只接受该interval，不读取
  point helper、v1/v2 text helper、region/background或其他marks。
- receipt只能在current authoritative render settled后建立。每个visible node × declared series必须恰有一个
  interval element，并验证view/mark identity、mark type、scene element key、datum node/series registry、finite
  bounds与render signature。scene traversal order不构成display或geometry order。
- missing、duplicate、unregistered、stale、invalid bounds或key mismatch使整份receipt non-authoritative；chart hit、
  drag、marquee和action rail fail closed，Outline/keyboard/Inspector/host command继续可用。禁止partial Map、
  first/last wins或估算geometry。
- exact hit读取实际interval rectangles；marquee逐rectangle相交后按node去重；drop/action使用physical category
  axis interval union；ghost使用2D union。
- 全零node的exact target使用完整G2 category band和zero baseline；plot value-axis span至少32px时在interior
  内形成总厚度固定32 CSS px的strip，positive侧空间不足时从negative侧补足；span不足32px时使用完整
  interior，绝不越界。marquee仍只检查实际退化rect。scale/coordinate/layout不可读时direct manipulation fail closed。
- pointerdown先finish animations再读取settled receipt。resize、render或accepted geometry-affecting update先取消
  drag/marquee/hover/Tooltip且不产生command/history，再invalidate receipt；generation token阻止旧render Promise
  或旧ResizeObserver callback回写新runtime。

### Legend Lifecycle, Empty Data And Export

- G2 5.4.8 incremental legend component join可能保留旧item node order。series registry的ID、order或count变化
  必须取消interaction、销毁receipt并重建private G2 chart/view identity，不能只调用incremental options update。
- label-only与不改变registry结构的presentation update可以复用runtime，但仍遵守settled receipt lifecycle。
- empty v3 categories配合显式series/color domain保持authoritative series registry与可选legend；screen/SVG/PNG
  都允许合法空comparison projection。若G2 characterization不能为empty data生成legend，只允许内部、
  noninteractive legend-carrier helper，不得伪造category、value或business projection。
- screen、SVG与PNG复用同一comparison projection、resolved palette、legend、label、annotation、region与number
  format spec factory；export关闭Tooltip、legend interaction与animation。

### Rationale And Evidence

- G2 interval原生使用series band，point原生支持series band offset；这满足并排marks和series-positioned label，
  无需第二renderer或DOM overlay。
- private generation判别避免只凭`dataKind:'categorical'`或chart type误读v2/v3不同shape。
- strict receipt把G2 scene ownership转换为可审计、fail-closed的category interaction contract，避免多个series
  marks覆盖同一nodeId时拖错category。
- 实现必须以真实G2 Canvas/SVG固定2/4 series、bar/column、正负/零、empty、live registry update、label center、
  legend order、Tooltip order、scene receipt与all-zero band；mock不能替代这些characterization。

### Alternatives Rejected

- v2 optional values补丁、每cell一个顶层item、新grouped chart type、stacked/dual-axis、跨series total。
- standalone text + dodge作为per-series label、DOM/Canvas overlay、手写band width、统一2D bounds。
- legend filtering、cell/series commands、public G2 spec/instance、public migration helper或通用plugin layer。
- 新drag、state、animation、legend或geometry dependency。

### Risks And Mitigations

- G2 private scene/component behavior随版本变化：锁定5.4.8并建立adapter characterization；G2升级必须重跑。
- resize/queued render导致stale receipt：before-geometry-change与settled callback、generation token、整份fail closed。
- label与interval中心漂移：共享显式scale/padding并做Canvas/SVG像素对齐测试。
- all-negative domain使positive offset落出plot：all-zero target与annotation先选择plot interior方向再contain。
- local 2.0 candidate污染published 1.0 provenance：G003使用独立candidate evidence root，禁止覆盖T131或修改
  publish/tag/preflight workflow。
- published-lineage release commands保持已验收的1.0/T131语义，不作为2.0 checkout gate；G003新增独立
  candidate-only audit/artifact/rehearsal commands，要求显式candidate version与evidence task，默认不能回写T131。

### Supporting Artifacts And Task Consequences

- Supporting artifacts: `.ai-platform/specs/015-multi-series-categorical-comparison/research.md`、`plan.md`、
  `data-model.md`、`contracts/` 与 `tasks.md`。
- Core tasks先处理schema/public types、history/fingerprint/group-selection narrowing与comparison projection。
- Renderer tasks在workbench/export前固定spec/labels/regions，再建立strict receipt与lifecycle cancellation。
- Workbench、host、export、package与docs只消费已稳定的core/renderer generation contracts。
- Final task必须验证200x2 performance、50x4 responsive layout、current/previous browser、a11y、package与
  isolated-source local candidate；不执行remote或release动作。

### TDR-025-A01 G2 Guide Scale Isolation

- Status: Confirmed
- Approval: 用户于 2026-08-27 明确批准 TDR-025-A01 与 T140 amendment
- Trigger: T140 的真实 G2 SVG characterization 证明，comparison helper mark 的 `axis:false` 会通过 G2 5.4.8
  shared scale merge 把 main interval 的 x/y guide 归一为 `null`；把 main interval 移到最后虽恢复 SVG axis，
  但会改变 Canvas paint/legend order。透明 point guide-owner 又违反本 TDR 已确认的 helper `axis:false`、
  `legend:false` 合同。
- Decision: main interval 保持原 T137 paint order，并继续作为唯一 axis/legend guide owner。所有位于 main interval
  之后的 comparison point label、annotation 与 group-label helper 继续显式 `axis:false`、`legend:false`，同时为
  x/y/series channel 使用 private namespaced G2 scale key。helper scale 仍复制 canonical scale factory、domain、range、
  reverse 与 padding；private key只隔离 G2 guide merge，不建立第二套数值、band或坐标算法。
- Empty data: 不增加非空 guide carrier，不复制 category/value/business projection。empty legend继续只依赖显式
  source-owned color domain/range；只有 TDR-025 已确认的 empty-only legend-carrier exception在真实 characterization
  证明必要时才可使用。
- Evidence: 真实 Canvas 必须保持 T137 bar/column、2/4 series、mixed/all-zero、empty与live reorder 4/4；真实
  SVG 必须恢复 bar/column category labels，并保持 group/annotation、legend order/palette、point/interval center与
  scene receipt。结构测试必须证明 main interval唯一、helper全部axis/legend/Tooltip/animation/pointer关闭，且不存在
  guide-owner mark。
- Scope: 只允许 T140 精确修改 `packages/editor/src/charts/categorical/comparisonSpec.ts` 与既有
  `packages/editor/tests/export/comparison-chart-spec.test.ts`，不修改 T137/T138 receipt、geometry、interaction、
  v1/v2 spec或public API。

## TDR-026 TellPlot 2.0 Current-Release Lineage

- Status: Confirmed
- Scope approval: 用户于 2026-08-28 明确要求创建 G003-R1 并完成 TellPlot 2.0 发布准备；本技术决策、
  Technical Plan 与 T142-T145 Work Graph 已于同日获得明确批准

### Context

G003 已生成并完整验证本地 `tellplot@2.0.0` candidate，但为保护已发布 1.0 provenance，TDR-025 要求
G003 不修改固定于 1.0/T131 的 current release scripts、public preflight 与 workflow。当前 HEAD 因此同时存在
可发布质量的 2.0 candidate 和只能识别 `v1.0.0`、T131、`tellplot-1.0.0.tgz` 的发布链路，不能安全承接 2.0。

已发布 1.0 的历史 source、artifact、tag、provenance 与 release report 必须继续可追溯；HEAD 又需要把未来
current-release 事实精确切换到 2.0。当前工作区仍为 dirty G003 reviewed tree，本地 `main` 落后本地 tracking
ref `origin/main` 两个 README commits；G003-R1 未获得 remote freshness、Git handoff 或 public release 授权。

### Decision

1. G003-R1 引入一个 repository-owned structured current-release descriptor，统一声明 package `tellplot`、
   version `2.0.0`、annotated tag `v2.0.0`、evidence/artifact root、official registry、workflow ref、toolchain、
   artifact filename/size/SHA-256。HEAD release scripts、tests 与 workflow 必须消费或校验该唯一事实源。
2. TDR-025 的 published-lineage immutability 在 G003 内继续成立。TDR-026 获批后，HEAD current-release tools
   可以从 1.0/T131 迁移到 2.0；`.ai-platform/evidence/T131/**`、`v1.0.0` tag source、公开 1.0 artifact/hash/
   provenance 与 1.0 release report 不得修改。历史复演依赖 immutable tag/evidence，不要求 HEAD 继续伪装为 1.0。
3. 当前 dirty worktree 不作为发布来源。T143 使用外部临时 Git index/archive，从明确记录的 base 整合 G003
   reviewed patch、G003-R1 release-only delta 与本地可见的双语 README lineage；前后 replay、path/mode/size/SHA
   receipts 和 shared-index hash 证明该操作不改变 branch、index、tag 或 remote。
4. 最终 artifact 从隔离 source 连续重建两次。release descriptor、workflow fixed hash 与 T143 manifest 必须
   原子引用同一 `tellplot-2.0.0.tgz`。任何 source、packlist、toolchain、descriptor 或 workflow contract 变化
   都使 freeze 失效并要求重建。
5. 2.0 workflow 保持 T131 已验证的 supply-chain 模型：manual dispatch、exact annotated tag、remote main/tag/
   workflow identity、无 OIDC verify job、`npm-production` protected environment、minimal OIDC stage job、official
   registry vacancy、fixed SHA-256、`npm stage publish --ignore-scripts --tag=latest --provenance`、人工内容复核与
   2FA approval。stage job 不安装项目依赖、不 build、不运行仓库脚本；workflow 不执行 direct `npm publish`。
6. G003-R1 只完成本地 release readiness。实时 fetch/remote reconciliation、stage/commit/push/PR/merge 是独立
   Git handoff 闸门；annotated tag/tag push/workflow dispatch/npm stage/2FA/GitHub Release/registry verification 是
   独立 public release 闸门。一个授权不得推出另一个授权。

### Constitution Check

- P-002/P-003/P-005：release-only 变更不改变数据、ViewSpec、命令、图表行为或不变量；满足。
- P-006：不改变 G2 renderer ownership；满足。
- P-010：隔离 source、byte-identical artifact、完整质量矩阵与三层 review 提供 evidence；满足。
- Dependency Policy：不新增 dependency、不修改 lockfile/private package versions；满足。
- Goal-Level Delivery：G003 acceptance、planning、Git handoff 与 public release 保持独立人工闸门；满足。
- Git And Review Policy：G003-R1 不执行 stage/commit/push/tag/publish；满足。

### Alternatives Considered

- 直接复用 T141 candidate tarball 发布：拒绝。它不是最终 clean-main/tag artifact，且现有 workflow 无法识别 2.0。
- 原地把所有 `1.0.0` 字符串替换为 `2.0.0`：拒绝。会混淆历史 T131 facts、测试 fixture 与 current contract。
- 新建完全平行的一套 `*-v2.mjs` scripts：拒绝。会长期复制 preflight/security 逻辑并增加漂移面。
- 让 workflow 从 manifest 动态接受任意 version/hash：拒绝。扩大 trusted path，削弱 exact tag/artifact 审核。
- 在本目标直接 fetch/merge/commit/tag/publish：拒绝。跨越未获授权的 remote Git 和 public release 闸门。

### Risks And Mitigations

- descriptor 成为错误单点：schema/path validation、focused negative fixtures 与 workflow exact assertions共同阻断。
- HEAD 不再执行 1.0 current-release scripts：1.0 tag/evidence/release report保持 immutable，测试明确区分 historical
  和 current facts。
- 本地 `origin/main` 不是实时远端：evidence 只称 observed tracking ref；未来获准 fetch 后比较，漂移即重跑。
- final hash 在 README/release delta 后变化：T143 从最终隔离 source fresh 重建并原子刷新所有引用。
- external trust/availability未知：T145 标记 `Not_Run_Not_Authorized`，不得用 fixture pass 替代 live state。

### Supporting Artifacts And Task Consequences

- Supporting artifacts: `.ai-platform/specs/016-tellplot-v2-release-readiness/spec.md`、`plan.md`、`tasks.md`、
  `checklists/requirements.md`、`analysis.md` 与 `packets/T142.yaml` 至 `T145.yaml`。
- T142 先建立 descriptor/pipeline；T143 再冻结 final source/artifact；T144 fresh full rehearsal；T145 只做目标级
  review 与 release authorization dossier。
- T142 只有在 G003/T135-T141 `Accepted` 且 TDR-026/plan/work graph `Confirmed` 后才可进入 `Ready`。
- 完成 G003-R1 不构成 Git handoff、tag、npm publish、GitHub Release 或 production authorization。

## TDR-027 G009 在线工具第一阶段技术决策

- Status: Confirmed（用户于 2026-11-30 明确批准 A 至 H、J 与 K；I 待决，见下文）
- Scope: G009 / `.ai-platform/specs/017-online-tool-phase-1/`（`spec.md`、`plan.md`、`tasks.md` 均为 Confirmed）
- Amends: TDR-024 的 CSP `connect-src 'self'`——网站静态托管不变、不引入 Serverless Function 或数据库，但
  `connect-src` 增加独立于网站的接收端源 `https://api.tellplot.com`；该修订随 A1 一并获批（2026-11-30）。
- Dependency default: 不新增仓库依赖。唯一可能的依赖例外是 G 中的 `@antv/g` 直接依赖，仍须单独批准。
- Decision summary（2026-11-30）：A1 Cloudflare Worker + D1；B IndexedDB；C `.tellplot`；D “告知 + 可关闭”；
  E 同步构造 `ClipboardItem` 加降级面板；F 不阻塞的探索任务 T166；G1 引擎修正 T154；H 不改引擎版本号；
  I 待决（唯一待决事项）；J 自批次 A 上线日起算。另：数值解析按 spec R2 放宽（见 K）。

### Context

G009 需要三类此前不存在的能力：浏览器本地持久化、离开浏览器的匿名度量与邮箱请求、真正高清的图片输出。
站点由 Vercel 纯静态托管，Cloudflare 为权威 DNS；`vercel.json` CSP 为 `connect-src 'self'`。SC-010 要统计
“同一用户在 2 个以上不同自然周使用”，这要求浏览器内持久的匿名随机标识；只按页面计数、不保存标识的统计
工具无法回答该问题。链接分享已定方向为 Cloudflare Worker 与 R2（未确认方向，第一阶段不做）。代码核实发现
PNG 导出的 `pixelRatio` 大于屏幕 `devicePixelRatio` 时，输出是放大后的低分辨率位图（详见 `plan.md`）。

### A. 度量与邮箱接收端

| 选项 | SC-010 可答 | 成本 | 隐私与数据位置 | 中国大陆访问 | 维护量 | 与路线一致性 |
| --- | --- | --- | --- | --- | --- | --- |
| A1 Cloudflare Worker + D1（自建） | 是，SQL 直接按匿名标识与 ISO 周计数 | 免费额度内为 0（Workers 免费版约每日 10 万请求，D1 免费版约 5 GB 与每日 10 万行写入，以官方当前页面为准） | 完全自控：白名单、闭合 schema、不存 IP/UA；Cloudflare 作为基础设施仍能看到连接 IP | 不使用 Cloudflare 中国网络时可达但不稳定；`workers.dev` 不可用，必须绑定自有子域名 | 约两三百行代码、迁移与查询；需关注额度与运行时变更 | 同一供应商承载 DNS 与未来 R2 分享；一套运维 |
| A2 Vercel Functions + 存储 | 是 | 函数免费额度可用；存储需另接第三方数据库（Marketplace），引入第二个数据供应商 | 自控程度同 A1；同源请求，无需改 CSP 或 CORS | 与站点本身相同（Vercel 在大陆可达性一般） | 与 A1 相当，另加数据库供应商账号 | 推翻 TDR-024“纯静态、无 Function、无数据库”；与未来 R2 分享分属两家 |
| A3 Plausible（托管） | 否（无持久访客标识；若把匿名标识作为自定义属性上报，也无法在其界面做跨周留存，需导出自算） | 付费订阅（约每月 9 美元起） | 无 cookie，欧盟托管；属第三方处理者 | 未实测 | 低 | 不能收邮箱，仍需第二套接收端 |
| A4 Umami（托管或自托管） | 部分（新版本支持自定义标识，需核实版本与托管版能力） | 托管有免费档但有限额；自托管需服务器与数据库 | 自托管自控；托管为第三方 | 未实测 | 自托管维护量高于 A1 | 不能收邮箱 |
| A5 PostHog（托管） | 是，原生 distinct id 与留存分析 | 免费额度大（约每月 100 万事件） | 默认采集 IP、地理位置、UA 等，需逐项关闭；数据在美国或欧盟；属第三方处理者 | 未实测 | SDK 体积大，或改用原始 HTTP 接口；配置面大 | 不宜收邮箱（会把邮箱与访客标识关联） |

- Decision（2026-11-30 所有者批准）：A1 Cloudflare Worker + D1。理由：只有 A1/A2/A5 能直接回答 SC-010；A1 同时
  满足邮箱收集、完全控制字段、零费用与未来 R2 路线，且不推翻 TDR-024 的静态托管。A5 的默认采集面与第三方
  处理和“不收集图表内容”的隐私承诺冲突。
- 端点：Worker 绑定自定义子域名 `api.tellplot.com`（名称中性，降低被广告规则误拦概率），提供
  `POST /v1/events` 与 `POST /v1/interest`（后者在批次 C 加入）。只接受 `Origin: https://tellplot.com`、
  `Content-Type: text/plain`、请求体不超过 4 KB、每批不超过 20 个事件；CSP `connect-src` 增加该源（TDR-024
  修订已获批）。不采用 Vercel 外部 rewrite 同源代理。
- 数据：D1 `events(anon_id, event, props, app_version, day, iso_week)` 与 `interest(email, day, placement,
  consent_version)`；`day` 与 `iso_week` 由服务端按 `Asia/Shanghai` 写入，不保存精确时间、IP、UA、referrer。
  事件保留 180 天后删除（Cron 或手动执行 SQL）。`interest` 记录只用于专业版上线通知，通知发出后删除，且自
  提交日起最长保存 12 个月。
- 代码位置：`apps/collector/`（private workspace package `@tellplot/collector`，无运行时依赖）：`src/`（请求处理为
  可在 Node 中测试的纯函数，D1 只通过本地声明的最小接口访问，不引入 `@cloudflare/workers-types`）、
  `migrations/0001_init.sql`、`queries/`（SC 口径）、`tests/`、`wrangler.toml`（不含 secret）。事件白名单定义一次：
  放在 `apps/collector/src/contract.ts`，由 playground 以 workspace 依赖引用其 `./contract` 子路径。部署工具 `wrangler` 由所有者以固定版本 `npx` 执行，不写入 lockfile。
- 所有者外部操作（远程基础设施，由所有者亲自执行，执行方不代办；本决定不构成代办授权）：
  1. 在 Cloudflare 创建 D1 数据库并执行 `migrations/0001_init.sql`。
  2. 创建 Worker 并绑定 D1；关闭 Workers Logs / Logpush 等请求日志。
  3. 为 Worker 添加自定义域名 `api.tellplot.com`，确认不与指向 Vercel 的 apex 与 `www` 记录冲突。
  4. 可选：配置 Cron 清理与速率限制规则。
  5. 在 Vercel 只为 Production 环境设置 `VITE_TELLPLOT_COLLECTOR_URL`。
  6. 上线后执行冒烟并删除冒烟数据。

### B. 本地图表库存储

| 选项 | 取舍 |
| --- | --- |
| localStorage | 同步、只存字符串、单源约 5 MB；大表格或多张图时容易触顶，写入阻塞主线程 |
| IndexedDB（采用） | 异步、配额大、结构化对象与事务；原生 API 较繁琐，需要手写约一百行适配；不引入 `idb` 等依赖 |
| OPFS / File System Access | 能力更强，但浏览器支持与权限交互不一致，超出第一阶段需要 |

- Decision（2026-11-30 按推荐批准）：图表存入 IndexedDB；只有匿名标识、统计开关、说明已读等小型偏好放
  localStorage。
- Schema: 数据库 `tellplot`，`version` 整数只描述 object store 结构（初始 1，store `charts`，keyPath `id`，索引
  `updatedAt`）。每条记录 `{ recordVersion: 1, id, name, createdAt, updatedAt, document }`，`document` 与图表文件
  的 `chart` 字段同形。读取时先查 `recordVersion`，再用公共校验器校验配置与视图；未知版本或校验失败的记录标为
  “无法打开”，不修复、不猜测。将来版本升级只允许逐版本、有测试的显式迁移函数（FR-011）。
- 容量与清除：用 `navigator.storage.estimate()` 在库面板显示用量；`QuotaExceededError` 明确提示并建议导出文件；
  `navigator.storage.persist()` 只在用户点击“避免浏览器自动清理”时申请（Firefox 会弹出权限询问）。需要告知的
  清除风险：用户清除站点数据、无痕模式、Safari 对 7 天未交互站点清除脚本可写存储（同时会重置匿名标识）。

### C. 图表文件格式

- Options: `.tellplot`（内容为 JSON）；`.tellplot.json`；zip 容器（需要依赖，拒绝）；嵌入 PNG 元数据（有吸引力
  但第一阶段不做）。
- Decision（2026-11-30 按推荐批准）：扩展名 `.tellplot`，UTF-8 JSON，下载 MIME `application/json`；导入选择框同时接受 `.tellplot`
  与 `.json`，以内容校验为准。`.tellplot.json` 易与现有“ViewSpec JSON”导出混淆。
- 结构：

  ```json
  {
    "format": "tellplot.chart",
    "formatVersion": 1,
    "name": "2026 Q3 利润桥",
    "savedAt": "2026-11-24T08:00:00.000Z",
    "chart": {
      "config": { "type": "waterfall", "data": {}, "appearance": {}, "locale": "zh-CN" },
      "view": {}
    }
  }
  ```

  `config` 只含 `type`、`data`、`appearance`、`locale`；引擎 schema 版本由 `data.schemaVersion` 与
  `view.schemaVersion` 自身承载，`formatVersion` 只描述外壳。
- 校验：文件不超过 2 MB；外壳字段闭合（未知字段拒绝）；`formatVersion` 必须等于已支持版本，更高版本提示“需要
  更新版本的 TellPlot”；`validateChartConfig`、`validateViewSpec`、`chartType` 一致性与瀑布 `projectWaterfall`
  全部通过才导入。不做签名或哈希：文件可被任意编辑，完整校验才是安全边界。

### D. 匿名标识与隐私口径

- 匿名标识：首次需要发送事件时用 `crypto.randomUUID()` 生成，存 localStorage，不设过期；不使用 cookie、
  不做指纹、不与邮箱关联。隐私页提供“重置匿名标识”和“关闭使用统计”；检测到 `navigator.globalPrivacyControl`
  为 true 时默认不发送。
- 事件白名单（全部属性为枚举、布尔或分桶）：`workbench_opened`；`chart_created { source: paste|sample|file,
  family: waterfall|categorical, series: 1|2|3|4, rows: 1-10|11-30|31-100|101-200, first: bool,
  elapsed: <30s|30-60s|60-120s|>120s|none }`；`import_failed { source, code }`（`code` 为导入错误码枚举）；
  `data_updated { mode: panel|repaste, reset: bool }`；`view_edited`（每张图每次会话最多一次）；`chart_reopened`；
  `exported { format: png|svg|copy|file, scale: 1|2|3|none, transparent: bool|none }`；
  `export_failed { format, code }`；`copy_fallback_shown`；`pro_opened { placement: workbench|home }`；
  `pro_email_submitted`。公共字段只有 `anonymousId`、`event`、`props`、`appVersion`（构建提交短哈希）。
- 收集：上述事件、服务端写入的日期与 ISO 周。不收集：金额、项目名称、标签、序列名称、注释、图表与文件名称、
  任何自由文本、URL、referrer、IP（不写入数据库）、User-Agent、屏幕尺寸、语言、时区。邮箱只在用户主动提交时
  收集，单独存放，不与匿名标识关联。
- 告知方式（2026-11-30 所有者决定）：“告知 + 可关闭”——首次进入工作台显示非阻断说明并链接隐私页，发送不
  等待确认；用户可随时关闭统计或重置标识。不采用“事先同意”。持久匿名标识与邮箱在《个人信息保护法》与欧盟
  ePrivacy 下的定性由所有者自行判断，本 TDR 不构成法律意见。
- 隐私页取值（2026-11-30 按推荐批准）：事件保存 180 天；邮箱保存期限见 A；联系与删除请求渠道为 `SUPPORT.md`
  所列 GitHub Issues / Discussions，不另设邮箱，并提醒用户不要在公开渠道写出邮箱地址、金额或业务名称。
  专业版能力文案由实现时起草，所有者在批次 C 上线前过目。

### E. 复制图片的浏览器兼容

- 能力：Chromium 支持 `navigator.clipboard.write` 写入 `image/png`（安全上下文、用户激活、文档聚焦）；Safari
  支持，但要求在用户手势的同步调用中构造 `ClipboardItem`，图片以 `Promise<Blob>` 传入；Firefox 自 127 起默认
  启用 `ClipboardItem` 写入（版本下限以实现时实测为准）；`ClipboardItem.supports('image/png')` 只在较新版本存在，
  不能作为唯一检测。
- Decision（2026-11-30 按推荐批准）：统一在点击处理函数内同步构造 `new ClipboardItem({ 'image/png': exportPromise })`；不存在
  `ClipboardItem` 或写入被拒时，打开降级面板显示该 PNG（可右键“复制图片”）并提供下载。复制默认白色背景与 2x：
  Windows 剪贴板位图与部分办公、聊天软件对透明通道处理不一致，透明背景只通过下载提供。
- 验证：Chromium 自动化（授权剪贴板权限后读回）；Safari、Firefox 与粘贴进 PowerPoint、Word、钉钉、飞书、微信
  为上线前人工抽查，不进入轻量门禁。

### F. US-011 SVG 转形状探索

- Decision（2026-11-30 按推荐批准）：作为独立任务 T166，不改代码、不作为验收条件、不阻塞任何批次；由所有者在 Windows 与 macOS
  PowerPoint 中用 3 类现有 SVG 导出执行，结论写入 feature 目录 `research-svg-powerpoint.md`，作为 PowerPoint
  插件方向的输入。可在批次 A 开发期间并行进行。

### G. PNG 高倍率实现路径

- G1 引擎修正（T154）：离屏 PNG 渲染使用请求的 `pixelRatio` 作为渲染像素比。优点：PNG 语义仍由引擎
  单一实现，所有宿主受益，同时修复现有 2x 在 100% 缩放屏幕上的模糊。代价：触及 `packages/editor`，适用完整
  门禁；若实现需要把 `@antv/g` 列为直接依赖，则属于依赖闸门。不改变公共 API。
- G2 工作台栅格化：工作台用公共 SVG 导出，在 `<img>` + canvas 中按倍率栅格化。优点：只改 `apps/playground`，
  轻量门禁。代价：形成第二条 PNG 路径，PNG 改由 SVG renderer 产出，屏幕/PNG 一致性需要重新证明；Safari 对 SVG
  图像绘制到 canvas 的限制需要实测。
- Decision（2026-11-30 所有者批准）：G1，批准 T154 修改引擎层并适用完整门禁。若实现需要把 `@antv/g` 列为
  直接依赖，仍是单独的依赖闸门；如果 T154 characterization 证明无法在不新增依赖、不改变布局的前提下实现，
  停止并回到所有者在“批准 `@antv/g` 直接依赖”与 G2 之间选择。

### H. 引擎版本号

- Decision（2026-11-30 按推荐批准）：G009 期间不修改 `packages/tellplot/package.json` 的 `2.0.0` 与 release descriptor，引擎变更记入
  CHANGELOG `Unreleased`。2.0.0 之后的版本为 `FSL-1.1-MIT` 且暂停 npm 发布（CD-013）；T154 不改变公共 API，
  恢复发布时可作为 patch 或 minor，由所有者届时决定。改动版本号会连带 release descriptor、workflow 与发布测试，
  在不发布的前提下没有收益。

### I. 接收端适用的质量门禁

- 现状：`constitution.md` 的轻量门禁只覆盖 `apps/playground`；`apps/collector` 既不在轻量门禁范围，也不属于
  引擎完整门禁的对象。
- Status: 待决（G009 唯一待决事项；2026-11-30 未作决定）。
- 待决提议：修订章程，把轻量门禁扩展到 `apps/collector`，并追加强制项：闭合 schema 与白名单拒绝测试、
  请求体大小与来源限制测试、“写入记录不含 IP/UA/自由文本”测试、迁移与查询在样本数据上的测试。属于章程变更，
  需所有者单独批准；本 TDR 不修改 `constitution.md`。
- 决定前的执行口径：章程轻量门禁只覆盖 `apps/playground`，因此 `apps/collector` 按章程现行默认要求执行——TDD、
  失败与拒绝路径测试、P-010 证据（含逐任务 evidence）、目标完成前的 spec compliance / 代码质量 / QA review
  三层终审、Security And Privacy，以及上述强制安全测试。默认要求中以浏览器或公共包为对象的条目（真实浏览器
  流程、上一版浏览器矩阵、ESM/CJS、framework 适配、性能与可访问性）对不发布、不在浏览器运行的 Worker 不适用；
  这是对条文适用对象的解读，所有者可以另行指定。

### J. SC-010 统计起点

- 选项：自批次 A 上线日起算 8 周；或自批次 B（本地库）上线日起算。
- Decision（2026-11-30 所有者按推荐决定）：自批次 A 上线日（`Asia/Shanghai`）起算连续 8 周，与“度量必须在批次
  A 上线”一致，复盘时注明 B 的上线日期。口径已在 A 上线前固定，不在事后改选。

### K. 表格数值解析放宽（2026-11-30 所有者决定）

- Decision：spec R2 接受显示为横线的零（`-`、`—`、`–`，按 0 处理并标记）、百分数（表面数字，同列必须一致）与
  数量单位 `千`、`万`、`百万`、`千万`、`亿`、`K`/`k`（整表同一单位保留表面数字并作为展示单位，不一致时十进制
  精确换算为基础数值并告知）；拒绝歧义单位 `M`/`m`/`MM`/`B`/`bn` 与其他后缀；表头中的单位写法不参与推断；
  真正的空单元格仍拒绝。
- 引擎能力核实：公共 `numberFormat` 只有小数位与 `currencyDisplay`，`currency` 只接受 ISO 币种代码，轴没有标题，
  因此引擎不能在数值标签上显示 `%` 或单位后缀。不新增引擎公共 API；退路为数据面板常驻说明、用户主动点击的
  “在标题中注明单位”（只改 `appearance.title`）与导出前提醒，详见 `plan.md`。
- 换算精度：十进制文本移位后一次 `Number()`，不做浮点乘法；锚点校验仍由 `projectWaterfall` 的补偿求和与 ULP
  容差执行；锚点计算值用 `BigInt` 十进制精确求和显示。
- 不引入依赖，不改 `packages/*`。

### Constitution Check

- P-002/P-003：数据面板产生新 `SourceData`，图表编辑仍只改 `ViewSpec`；满足。
- P-004/CD-003/NFR-005：度量与存储只在在线工具与接收端；引擎不发起网络请求；事件不含用户内容；满足。
- P-006：G1 保持 G2 渲染所有权；满足。
- P-005：K 的横线零不是缺失值，空单元格仍拒绝；换算为十进制精确移位，不削弱合计校验；满足。
- Dependency Policy：无新增依赖；`@antv/g` 仅在 G1 实现需要时单独审批。
- Goal-Level Delivery：远程基础设施、合入 `main`、章程修订与依赖例外均保留独立人工闸门。

## Approval Gate

TDR-001 至 TDR-003、TDR-007 至 TDR-018、TDR-020 至 TDR-024 已获得用户明确批准；TDR-004 至 TDR-006
由 TDR-022 取代，TDR-019 由 TDR-021 取代，TDR-022 的公共 package strategy 由 TDR-023 取代。

TDR-025、G003 technical plan 与 T135-T141 work graph 已由用户于 2026-08-12 明确批准并标记为
`Confirmed`；TDR-025-A01 与 T140 amendment 已由用户于 2026-08-27 明确批准并标记为 `Confirmed`。
T135-T141 与 G003 已由用户于 2026-08-28 完成目标级验收并标记为 `Accepted`。

用户于 2026-08-28 确认 G003-R1 2.0 发布准备目标范围，并明确批准 TDR-026、Technical Plan 与
T142-T145 Work Graph；T142-T145与 G003-R1已于同日完成目标级验收并标记为 `Accepted`。G003-R2A、
G003-R2B与 T146-T149已于2026-08-31完成 remote reconciliation、clean-source candidate、受保护 Git handoff、
fresh CI、merge与用户目标级验收，均标记为 `Accepted`。Public release、tag、npm publish、GitHub Release或
production promotion仍需独立审批，并运行对应兼容性、许可证和包边界检查。

TDR-027（G009 在线工具第一阶段）于 2026-11-24 起草，用户于 2026-11-30 明确批准并标记为 `Confirmed`：A1
Cloudflare Worker + D1（随之批准对 TDR-024 的 CSP 修订）、B、C、D“告知 + 可关闭”、E、F、G1（批准 T154 修改
引擎层）、H、J（自批次 A 上线日起算）与 K（数值解析放宽）；G009 spec、plan 与 T150-T166 work graph 同日
`Confirmed`，可按 `.ai-platform/specs/017-online-tool-phase-1/` 执行。TDR-027-I（是否修订章程把轻量门禁扩展到
`apps/collector`）仍待决，决定前 `apps/collector` 按章程现行默认要求执行。以下仍需独立批准或由所有者亲自执行：
`@antv/g` 直接依赖、章程修订、各批次合入 `main`、创建 D1/Worker、绑定子域名、配置 Vercel 环境变量与生产冒烟。
