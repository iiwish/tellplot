# TellPlot 任务图

## Metadata

- Version: 0.61.0
- Status: Active
- Last updated: 2026-11-30
- Scope: T101-T116、G002 系列、G004、G006 与 G007 已验收；`tellplot@1.0.0` 已完成公开发布；
  G003 产品、breaking contract、TDR-025、technical plan 与 work graph 已确认；T135-T141 与 G003 已完成
  质量矩阵、三层终审和用户验收；G003-R1 2.0 发布准备范围、TDR-026、plan 与 T142-T145 work graph
  已确认，T142-T145 与 G003-R1 已完成本地门禁、加测与用户验收并处于 `Accepted`；G003-R2A已形成
  clean-source local commit candidate；G003-R2B已通过 T149-A004完成 final PR、fresh CI、merge与 post-merge
  main CI；用户于2026-08-31完成 G003-R2A、G003-R2B与 T146-T149目标级验收，均处于 `Accepted`；
  `tellplot@2.0.0` 已于 2026-08-31 以 MIT 发布到 npm；用户于 2026-11-24 确认 `product-design.md` 2.0.0
  定位调整与 G009 在线工具第一阶段范围；G009 的 technical plan、TDR-027 与 T150-T166 work graph 已于同日
  起草，并由用户于 2026-11-30 明确批准为 `Confirmed`，待执行（批次 A）

## Goal-Level Delivery

- 用户审批和验收单位是可独立交付的大目标，不是每个内部任务。
- 每个目标在执行前固定范围、不可变边界、质量门禁和最终成果。
- 内部任务、TDD 循环和缺陷修复由执行方连续完成并整合为目标级 evidence。
- 目标完成后统一进入 `Needs_Review`；breaking API、schema、依赖、远程 Git、publish 和 release
  保留独立人工闸门。

## Goal Portfolio

| Goal | Status | Outcome |
| --- | --- | --- |
| G001 - 多图表基础能力 | Accepted | T101-T116；waterfall、bar、column 与共享 G2 runtime 完整验收 |
| G002 - 轻量图表库 Beta | Accepted | T117；发布包、文档、兼容性和 beta 质量闭环 |
| G002-R1 - 分组与跨层编辑体验 | Accepted | T118；上下文选择、跨层拖拽和可配置展开分组区域 |
| G002-R2 - 开源官网与示例中心 | Accepted | T119；真实图表首页、示例中心、文档入口和连续工作台 |
| G002-R3 - 公共配置 API v1 | Accepted | T122；声明式配置、公共 facade 与 config/view 双文件工作台 |
| G003 - 多序列分类比较 | Accepted | T135-T141 Accepted；完整质量矩阵、目标级 evidence 与用户验收已完成 |
| G003-R1 - TellPlot 2.0 发布准备 | Accepted | T142-T145 Accepted；本地 release readiness 与用户验收完成 |
| G003-R2A - Remote reconciliation 与本地 candidate | Accepted | T146-T148 Accepted；clean-source候选与 commit identity已固定并完成目标级验收 |
| G003-R2B - Push、PR、CI 与 merge handoff | Accepted | T149 Accepted；PR #7恢复合并、final tree parity、post-merge main CI与目标级验收通过 |
| G004 - 首个稳定版 1.0 候选 | Accepted | T123；稳定合同、发布门禁与隔离源码复演 |
| G005 - 四包公开稳定版发布 | Superseded | T130 的安全门禁由 G007 复用；四包公开目标由单包决策取代 |
| G006 - 框架无关编辑器架构 | Accepted | T125-T129；内部四层架构、完整编辑器与质量门禁已验收 |
| G007 - 单包分发与公开发布 | Accepted | T131；`tellplot@1.0.0` 已发布，内部 core/editor/React/Vue layers 保持 private |
| G009 - 在线工具第一阶段 | Confirmed，批次 A 已上线（2026-12-05），批次 B、C 待执行 | T150-T166；spec/plan/tasks 位于 `017-online-tool-phase-1`，TDR-027 Confirmed（2026-11-30）；`apps/collector` 适用轻量门禁（章程 0.7.0） |

## T001 - 确认产品设计与项目章程

- Status: Completed
- Priority: P0
- Dependencies: 无
- Blocks: 无
- Story / Requirement: `product-design.md` 全部需求与 `constitution.md` 全部原则
- Parallel: 否
- Conflicts with: 在产品范围确认前创建源码、依赖或实现任务
- Goal: 确认产品定位、第一阶段图表范围、交付形态、导出边界和网络边界。
- Allowed files: `.ai-platform/docs/product-design.md`、`.ai-platform/memory/constitution.md`、`.ai-platform/docs/technology-decision-record.md`、`.ai-platform/docs/tasks.md`、`README.md`、`AGENTS.md`
- Test targets: 文档一致性、范围完整性、阻断问题闭环、artifact validator
- Deliverables: 经用户批准的产品设计 SSOT 与项目章程；明确的 `OQ-001` 至 `OQ-004` 结论
- Acceptance criteria: 用户明确批准产品定位、Phase 1A/1B 边界及项目原则；所有阻断问题有确定答案。
- Definition of Done: 产品设计与项目章程状态为 `Confirmed`，技术决策进入审批。
- Validation commands: `python3 $HOME/.codex/skills/ai-delivery-governor/scripts/validate_delivery_artifacts.py --root .`；`git diff --check`
- TDD plan: 不适用；当前任务不实现运行时代码。
- Packet path: 不适用；产品审批任务不生成实现执行包。
- Evidence required: 用户明确审批记录、artifact validator 通过、`git diff --check` 通过。

## T002 - 审批瀑布图基础切片技术方案

- Status: Completed
- Priority: P0
- Dependencies: T001
- Blocks: `.ai-platform/specs/001-waterfall-editor-foundation/tasks.md` 中全部实现任务
- Story / Requirement: US-001、US-002、US-004、US-005、US-007；FR-001 至 FR-009、FR-011、FR-012
- Parallel: 否
- Conflicts with: 在技术方案审批前创建应用源码或依赖
- Goal: 确认仓库结构、领域模型、组件 API、交互设计、依赖边界、测试分层和执行顺序。
- Allowed files: `.ai-platform/**`、`README.md`、`AGENTS.md`
- Test targets: requirements checklist、cross-artifact analysis、artifact validator
- Deliverables: `001-waterfall-editor-foundation` 下的 spec、plan、tasks、design contract、data model、contracts、research 与 analysis
- Acceptance criteria: 用户明确批准技术决策和 feature task graph；analysis 不含 Critical 或 High finding。
- Definition of Done: feature artifacts 状态为 `Confirmed`，首个实现任务转为 `Ready` 并生成执行包。
- Validation commands: `python3 $HOME/.codex/skills/ai-delivery-governor/scripts/validate_delivery_artifacts.py --root . --feature-id 001-waterfall-editor-foundation`；`git diff --check`
- TDD plan: 不适用；当前任务生成和审核技术 artifact，不实现运行时代码。
- Packet path: 不适用；审批任务不生成实现执行包。
- Evidence required: 用户审批记录、validator 通过、analysis 结论、文档 diff summary。

## Feature Execution

权威实现任务图位于 `.ai-platform/specs/001-waterfall-editor-foundation/tasks.md`。

| Task | Status | Gate |
| --- | --- | --- |
| T101 - workspace 与质量工具链 | Accepted | 完成 |
| T102 - SourceData、ViewSpec 与验证器 | Accepted | 完成 |
| T103 - 命令执行器与历史 | Accepted | 完成 |
| T104 - 瀑布投影 | Accepted | 完成 |
| T105 - React 工作台与 G2 渲染 | Accepted | 完成 |
| T106 - 排序、分组与折叠交互 | Accepted | 用户已完成整行拖拽热区复验 |
| T106-CR001 - 递归分组与图表直接编排闭环 | Accepted | 用户已验收真实柱宽 X-only 排序、4px pending 手势、递归分组与锁定锚点 |
| T107 - 持久化、导出与可访问性闭环 | Accepted | 用户于 2026-07-16 明确验收 |
| T108 - 集成、包质量与视觉验收 | Accepted | 用户于 2026-07-18 明确验收；全量验证、final patch/validator 与全部独立 review 已通过 |

## T109 - TellPlot 品牌与独立仓库迁移

- Status: Accepted
- Priority: P0
- Dependencies: T108
- Blocks: 旧仓库处置决策与公开发布准备
- Story / Requirement: CD-004、TDR-011
- Parallel: 否
- Conflicts with: 归档、改名或删除旧 GitHub 仓库；npm publish；修改产品行为
- Goal: 将已验收的发布候选迁入独立 TellPlot Git 根目录，统一品牌与公共命名空间，并以可验证的干净历史推送到新私有仓库。
- Allowed files: TellPlot 新仓库全部文件；新建 `iiwish/tellplot` GitHub 仓库及其设置
- Forbidden targets: `iiwish/g2touch` 的仓库名称、归档状态、分支和内容
- Test targets: 品牌残留、格式、lint、类型、单元/coverage、构建、包消费、React/浏览器兼容、E2E、可访问性、性能、artifact validator、远程 CI
- Deliverables: 独立 TellPlot 仓库、规范 `main` 根提交、通过的本地与远程验证、迁移 evidence
- Acceptance criteria: 当前源码与规范不含旧品牌标识；`@tellplot/editor` 可构建和消费；GitHub CI 通过；旧远端保持不变。
- Definition of Done: 新仓库可从干净 clone 安装和验证，`main` 已推送且远程 CI 通过；仓库规则能力已审计，外部计划限制有明确证据；旧仓库处理仍处于单独后续闸门。
- Validation commands: `pnpm install --frozen-lockfile`；`pnpm format:check`；`pnpm lint`；`pnpm typecheck`；`pnpm test:coverage`；`pnpm build`；`pnpm test:package`；`pnpm test:react-matrix`；`pnpm test:browser-previous`；`pnpm test:e2e`；`pnpm test:a11y`；`pnpm test:performance`；brand residue audit；artifact validator；GitHub Actions
- TDD plan: RED：先证明当前命名残留扫描会发现旧品牌；GREEN：完成包、公共标识、文档和配置的最小一致迁移；REFACTOR：统一公开 namespace 并保持历史 evidence patch 不变。迁移不改变产品行为。
- Packet path: `.ai-platform/specs/002-tellplot-repository-migration/packets/T109.yaml`
- Evidence required: 源/目标清单、旧历史镜像校验、品牌扫描、本地验证、GitHub CI、仓库设置与旧远端不变证明。

## T110 - 长期文档与安全图表配置层

- Status: Accepted
- Priority: P0
- Dependencies: T108；TellPlot 独立仓库已建立
- Blocks: 分类图验证切片与稳定公共配置文档
- Story / Requirement: FR-013、CD-006、TDR-012
- Parallel: 否
- Conflicts with: 新图表类型、ViewSpec schema 修改、任意 G2Spec 透传、旧仓库操作
- Goal: 提供长期文档入口与有限、类型化、屏幕/导出一致的 `FinancialChartAppearance`。
- Allowed files: `docs/**`、`README.md`、`AGENTS.md`、`.ai-platform/**`、editor 配置/组件/导出/react/公共入口、相关 tests/e2e
- Test targets: 配置解析、G2 spec、组件 rerender、导出、公共类型、package、E2E、a11y、performance
- Deliverables: roadmap、architecture、configuration 文档；安全公共配置 API；T110 evidence
- Acceptance criteria: 默认行为不变；批准配置映射确定；无原始 G2 escape hatch；全量验证通过。
- Definition of Done: TDD、全量验证、review、evidence 与用户验收全部完成。
- Validation commands: `pnpm format:check`；`pnpm lint`；`pnpm typecheck`；`pnpm test:coverage`；`pnpm build`；`pnpm test:package`；`pnpm test:e2e`；`pnpm test:a11y`；`pnpm test:performance`；artifact validator；`git diff --check`
- TDD plan: RED 配置/映射/一致性测试；GREEN 最小配置层；REFACTOR 统一默认值与 screen/export spec。
- Packet path: `.ai-platform/specs/003-chart-configuration-foundation/packets/T110.yaml`
- Evidence required: RED receipt、测试结果、API 边界 review、最终 diff 与残余风险。

## Next Gate

## T111 - 审批分类图需求与技术合同

- Status: Accepted
- Priority: P0
- Dependencies: T110 Accepted
- Blocks: T112-T116
- Story / Requirement: US-003、FR-005、TDR-013、TDR-014
- Parallel: 否
- Conflicts with: 未经审批修改 schema、公共 API、图表范围或开始实现
- Goal: 确认分类图范围、schema v2、legacy 兼容矩阵、公共 API、G2/交互边界、任务图和质量门禁。
- Allowed files: `.ai-platform/specs/004-categorical-chart-validation/**`、`.ai-platform/docs/technology-decision-record.md`、`.ai-platform/docs/tasks.md`、`AGENTS.md`
- Test targets: requirements checklist、cross-artifact analysis、artifact validator
- Deliverables: Confirmed feature artifacts、Completed checklist/analysis、T112 execution packet
- Acceptance criteria: 用户明确批准全部 004 artifacts；analysis 无 Critical/High finding；T112 packet 自包含。
- Definition of Done: 用户于 2026-07-19 明确批准；T111 Accepted；T112 Ready。
- Validation commands: `python3 $HOME/.codex/skills/ai-delivery-governor/scripts/validate_delivery_artifacts.py --root . --feature-id 004-categorical-chart-validation`；`git diff --check`
- TDD plan: 不适用；本任务只审批技术 artifact。
- Packet path: 不适用；审批任务不生成实现 packet。
- Evidence required: 用户审批记录、validator、analysis、文档 diff。

## Feature 004 Execution

权威实现任务图位于 `.ai-platform/specs/004-categorical-chart-validation/tasks.md`。

| Task | Status | Gate |
| --- | --- | --- |
| T111 - 审批分类图需求与技术合同 | Accepted | 用户于 2026-07-19 明确批准 |
| T112 - 扩展数据合同与共享命令策略 | Accepted | 用户于 2026-07-19 明确验收；实现、evidence 与质量门禁完整 |
| T113 - 分类投影与 G2 Spec | Accepted | clean review 后用户条件验收成立 |
| T114 - 方向感知分类轴交互 | Accepted | 用户条件验收成立；fresh review 与全部门禁通过 |
| T115 - 分类图编辑、导出与可访问性 | Accepted | 用户于 2026-07-20 明确验收实现、evidence 与已披露执行偏差 |
| T116 - 多图表内部架构收敛 | Accepted | 用户于 2026-07-20 明确验收；G001 完成 |

## G002 Execution

G002 已由用户批准并以 T117 连续完成。发布包、文档、兼容性、可配置 panel、布局和双向工作台 evidence
完整；用户于 2026-07-29 完成统一验收。权威目标图位于
`.ai-platform/specs/005-lightweight-chart-library-beta/tasks.md`。旧仓库处置、npm publish 和正式发布保持
独立闸门。

## G002-R1 Execution

G002-R1 已由用户批准并以 T118 连续完成。上下文选择、区域边界退出、click/drag 动作区分、跨层移动、
原子解散和展开分组区域 evidence 完整；用户于 2026-07-29 完成统一验收。权威目标图位于
`.ai-platform/specs/006-group-cross-level-experience/tasks.md`。

## G002-R2 Execution

G002-R2 已由用户批准并以 T119 连续完成。真实图表首页、示例中心、开发者文档入口、连续工作台以及
桌面/移动验证均已交付；用户于 2026-07-29 完成统一验收。权威目标图、设计合同与任务证据位于
`.ai-platform/specs/007-open-source-showcase/` 和 `.ai-platform/evidence/T119/`。

## G002-R3 Execution

G002-R3 已由用户于 2026-07-23 批准 breaking public API 和连续执行，内部以 T122 完成交付
`ChartEditor`、判别式 `ChartConfig`、`validateChartConfig`、config/view 双文件工作台、迁移说明和完整
发布候选门禁；用户于 2026-07-29 完成统一验收，状态为 `Accepted`。权威目标图位于
`.ai-platform/specs/009-public-configuration-api/tasks.md`。

## G004 Execution

G004 已由用户于 2026-07-23 批准，内部以 T123 连续完成 `@tellplot/editor@1.0.0` 本地稳定候选、
兼容政策、开源资料、完整发布门禁、隔离源码复演和当前/旧版浏览器矩阵。2026-07-24 发布复核关闭了
WebKit 长队列资源耗尽、不完整聚合门禁、npm registry 漂移和内部交付记录个人路径泄漏。用户于
2026-07-29 完成统一验收，状态为 `Accepted`。权威目标图与交付证据位于 `.ai-platform/specs/010-stable-v1-release/` 和
`.ai-platform/evidence/T123/`。

原 G004 Beta 草案与 T120/T121 不再是当前执行入口。公开 Git、仓库可见性、生产网站、DNS、tag、
GitHub Release 和 npm publish 归入 G005，保持 `Blocked`，直到取得独立远程授权并具备发布身份与托管条件。

## G006 Execution

G006 以 T125-T129 交付框架无关 `@tellplot/core`、imperative `@tellplot/editor`、React 18/19 与 Vue 3
薄适配、完整编辑器迁移、四包 tarball 与完整质量矩阵。最终 439 unit、186 current browser、45 a11y、
186 previous browser、62 WebKit 18.4、性能、供应链、tarball 与 336-file 隔离源码复演全部通过，未解决
Critical / High / Medium finding 为 0；用户于 2026-07-30 完成目标级验收，状态为 `Accepted`。权威
目标图、合同和执行证据位于 `.ai-platform/specs/011-framework-neutral-editor/` 与
`.ai-platform/evidence/T125/` 至 `.ai-platform/evidence/T129/`。G005 仅因独立远程授权、发布身份与托管
条件、npm package bootstrap、stage-only trust 和 2FA approval 保持 `Blocked`。

## G005 Local Release Readiness

G005 的本地发布准备由 T130 关闭浏览器确定性、官方 production audit、public source preflight、
stage-only Trusted Publishing workflow 和 canonical 文档缺口。当前状态为 `Needs_Review`；workflow 只把
固定 SHA-256 的四包提交到 npm staging，不直接执行 `npm publish`。公开发布仍要求独立授权、四个
package root bootstrap、stale annotated `v1.0.0` 的受控重建与保护、stage-only trust 配置、人类复核与
2FA approval、公开仓库和生产托管条件。

权威目标图与 evidence 位于 `.ai-platform/specs/012-public-release-readiness/` 和
`.ai-platform/evidence/T130/`。

G005 / T130 保留为已完成的本地发布安全基线；其四包 artifact 目标不再执行。source preflight、官方
registry audit、protected environment、stage-only Trusted Publishing、provenance、固定 hash 和 2FA
approval 继续由 G007 复用。

## G007 Delivery

G007 以 T131 把 npm 公共分发收敛为一个无 scope 的 `tellplot` 包。
公共入口固定为 `tellplot`、`tellplot/core`、`tellplot/react`、`tellplot/vue` 和 `tellplot/styles.css`；
内部 `@tellplot/core`、`@tellplot/editor`、`@tellplot/react`、`@tellplot/vue` 保持 private workspace
layers，不独立发布，不建设兼容 shim。

T131 已完成 package 聚合、playground/文档/consumer/release pipeline 迁移、完整质量门禁、旧 stage
清理、单 package bootstrap/trust、受控 tag 重建、staged artifact 复核、2FA approval、公开 fresh install
和 GitHub Release。npm `latest` 指向 `1.0.0`，provenance 解析到受保护的 `v1.0.0` 与发布提交
`a3e07c9ac9b20183092729cde234322db98f9835`；四个 scoped bootstrap package 无可安装版本，状态为
`Accepted`。权威目标图与 evidence 位于
`.ai-platform/specs/013-single-package-distribution/` 和 `.ai-platform/evidence/T131/`。

## G008 Needs Review

G008 已完成 T132-T134。React/Vite 官网由 Vercel 从 GitHub `main` 的 clean commit 构建，使用 Node 22、
pnpm 11.1.3 和 frozen lockfile；Preview、Production、四个直接路由、404、metadata、缓存与安全头均已验证。
Cloudflare 继续提供权威 DNS，`https://tellplot.com` 是 canonical production origin，`www` 以 308 保留路径
跳转到 apex。TLS、真实 Chrome 图表渲染与 Vercel rollback 入口均有 evidence。

T132-T134 状态均为 `Needs_Review`，无 unresolved Critical、High 或 Medium finding。权威目标图位于
`.ai-platform/specs/014-website-production-deployment/tasks.md`，evidence 位于 `.ai-platform/evidence/T132/`、
`.ai-platform/evidence/T133/` 和 `.ai-platform/evidence/T134/`。

## G003 Execution

用户于 2026-08-12 先后批准 G003 多序列分类比较产品范围、本地 `tellplot@2.0.0` / schema `3.0.0`
方向、精确 breaking public contract、TDR-025、feature `plan.md` 与 T135-T141 串行 work graph。planning
analysis 为 Critical 0 / High 0 / Medium 0；T135-T139 终审均为 Critical 0 / High 0 / Medium 0。

T135 已移到 `Needs_Review`，其唯一未通过的 editor package version assertion 被终审确认为 T135 之前即存在、
且位于本 task 版本边界之外的 baseline exception；这不代表用户 `Accepted`，也不授权修改内部包版本或断言。
T136 已完成 comparison projection、state/session/update invariants 与 exact public runtime surface，全部 validation
gates 通过并移到 `Needs_Review`；这不代表用户 `Accepted`。T137 已完成 G2 comparison presentation、真实 Canvas
characterization 与 structural runtime generation，首轮 review 的 3 个 Medium finding 已完成修复，两次独立复审最终
均为 Critical 0 / High 0 / Medium 0，因此移到 `Needs_Review`。T138 已完成 authoritative receipt、四类
renderer-owned geometry、all-zero 32 CSS px target、category-only direct manipulation 与 lifecycle cancellation；
A001-A010 的 RED/GREEN、诊断与 stop history 保留在 `.ai-platform/evidence/T138/`，最终 validation 与三层 review
均为 Critical 0 / High 0 / Medium 0，因此移到 `Needs_Review`，不代表用户 `Accepted`。T139 已完成 comparison
Workbench、Inspector、summary、comparison-only focus timing、完整 update matrix 与 imperative/React 18/19/Vue 3
parity；A001-A014 的失败、重试、stop、recovery 与 execution-policy deviation 保留在 `.ai-platform/evidence/T139/`，
最终 validation 与三层 review 均为 Critical 0 / High 0 / Medium 0，因此移到 `Needs_Review`，不代表用户
`Accepted`。TDR-025-A01 与 T140 exact ownership/evidence amendment 已由用户于 2026-08-27 明确批准。T140
A008/A009 完成全部修复、fresh evidence与三层终审，最终 Critical 0 / High 0 / Medium 0，现为 `Needs_Review`；
T141-A003 format hygiene 与 candidate rehearsal amendment 已获用户明确批准。T141 完成 200x2 performance、
50x4 responsive、current/previous browser、a11y、coverage、package/framework/security、可复现 2.0 candidate 与
三层终审；T138 Tooltip ownership full-gate finding 已定向修复并通过 owner 与完整浏览器复验。用户于
2026-08-28 在收到目标级结果与下一阶段边界后明确要求继续创建目标并完成下一阶段，T135-T141 与 G003
因此完成目标级验收并标记为 `Accepted`。T135 的 editor package baseline exception 保持原记录。
依赖、远程 Git、stage/commit/push/PR、publish、tag、release 与 production promotion 继续保持独立闸门。

## G003-R1 Planning

用户于 2026-08-28 明确要求创建 G003-R1 并完成 TellPlot 2.0 发布准备。该目标把 G003 的本地
`tellplot@2.0.0` candidate 转换为 structured current-release contract、隔离 integrated source、可复现 final
artifact、fresh full release rehearsal 与 release authorization dossier；不执行 fetch/pull、stage、commit、push、
PR/merge、tag、workflow dispatch、npm stage/publish、GitHub Release 或 production promotion。

权威 scope 位于 `.ai-platform/specs/016-tellplot-v2-release-readiness/spec.md`，状态为 `Confirmed`；requirements
checklist 已完成且 Critical / High / Medium finding 为 0。TDR-026、Technical Plan、T142-T145 Work Graph、
execution packets 与 planning analysis 已形成并于 2026-08-28 获用户明确批准。G003/T135-T141 已完成用户
验收；T142-T145 已通过 TDD/recovery、integrated-source artifact freeze、fresh full release rehearsal、
preflight fixtures、cross-artifact audit 与三层终审。用户完成四序列界面体验，额外 comparison 三浏览器
111/111 与专属无障碍语义 3/3 通过后，于 2026-08-28 明确批准 G003-R1 目标级验收；T142-T145 与
G003-R1 均为 `Accepted`。远程 Git 和 public release 继续使用两个后续独立人工闸门，所有 live external
state 均为 `Not_Run_Not_Authorized`。

## G003-R2 Git Handoff

G003-R2A以 T146-T148完成只读 fetch、remote reconciliation、clean-source集成和本地 commit candidate；
G003-R2B以 T149完成 exact non-force push、PR、fresh CI与 merge handoff。T149-A004 recovery head为
`ca6402f50bd0396af8568954d4f1f1fd7d18352f`，final merge commit为
`5a26352fc16ce4173d11be0f8ad0c7b947207675`，merged `origin/main` tree与 recovery tree均为
`ec575b7c8c571bab340337a6c70eab324fa9596e`。Push CI `33337185651`、PR CI `33337187552`
attempt 2与 post-merge main CI `33355542311`全部成功；目标 focus case在 current、previous与 WebKit 18.4
七个项目中均首次通过。用户于2026-08-31明确完成 G003-R2A、G003-R2B与 T146-T149目标级验收，均为
`Accepted`。

Public release保持独立人工闸门：`v2.0.0` tag、release workflow、npm stage/publish、2FA approval、GitHub
Release与 dist-tag均未执行。

## G009 Planning（Confirmed）

用户于 2026-11-24 确认 G009 范围（US-009 至 US-014），并于 2026-11-30 明确批准 Feature
`.ai-platform/specs/017-online-tool-phase-1/` 的 `spec.md`、`plan.md`、`tasks.md` 与 TDR-027，均为 `Confirmed`。
所有者决定：接收端采用 Cloudflare Worker + D1（随之批准 TDR-024 的 CSP 修订）；度量“告知 + 可关闭”；批准 T154
修改引擎层；SC-010 的 8 周窗口自批次 A 上线日起算；隐私与保留期按 spec 取值（事件保存 180 天，联系渠道为
`SUPPORT.md` 所列 GitHub 渠道）；数值解析按 spec R2 放宽（横线零、百分数、`万`/`亿` 等数量单位）。

权威任务定义位于 feature `tasks.md`。`apps/playground` 任务适用 CD-014 轻量门禁，不生成逐任务 packet、checklist
或 evidence；T154 触及 `packages/editor`，适用引擎完整门禁；`apps/collector`（T157、T164 接收端部分）适用
轻量门禁并附强制安全测试（章程 0.7.0，TDR-027-I）。仍需单独
授权或由所有者亲自执行：`@antv/g` 直接依赖、每个批次合入 `main`、创建 D1/Worker、绑定子域名、配置 Vercel
环境变量与生产冒烟。

### 批次 A 上线记录（T158）

- 上线日（`Asia/Shanghai`）：**2026-12-05**。这是匿名度量开始累积的日期，作为 SC-010 8 周窗口的起点，窗口为
  2026-12-05 至 2027-01-29；统计查询的 `__LAUNCH_DAY__` 取 `'2026-12-05'`。
- 合入：批次 A 经 PR #10 合入 `main`（`f1bd013`，2026-12-04，CI 全部通过）；D1 模式长度修复经 PR #11 合入
  （`bee2858`，2026-12-05，CI 全部通过）。页面功能自 2026-12-04 起在线，但当时未配置接收端地址，不发送事件。
- 接收端：Cloudflare Worker 绑定 `api.tellplot.com`，D1 `tellplot-collector` 已执行迁移 0001 与 0002，每日清理
  Cron 已配置。迁移 0001 的 `anon_id` 校验超过 D1 的 50 字节 GLOB 模式上限，导致写入返回 503；迁移 0002 以
  等价的短条件重建事件表后恢复。
- 站点：Vercel Production 配置 `VITE_TELLPLOT_COLLECTOR_URL=https://api.tellplot.com` 并重新部署，构建版本
  `bee2858`。
- 生产冒烟（2026-12-05）：CORS 预检 204；缺少 Origin 的请求 403；直接提交的合法事件 204 并入库；从
  `https://tellplot.com/playground` 打开工作台后出现统计说明条，`workbench_opened` 入库。两条冒烟记录均已删除，
  冒烟后事件表为 0 行。
- 未在生产逐项冒烟：粘贴成图、PNG/SVG 导出、复制图片及其对应事件（已由合入前的 Chromium E2E 与完整浏览器
  矩阵覆盖）；真实 Excel 与 WPS 剪贴板粘贴仍待所有者试用。

| Task | 批次 | Status | Depends on | Gate |
| --- | --- | --- | --- | --- |
| T150 - 表格文本与数值解析 | A | Needs_Review | 无 | 轻量 |
| T151 - 表格到图表数据与校验管线 | A | Needs_Review | T150 | 轻量 |
| T152 - 重新导入视图对账 | A | Needs_Review | T151 | 轻量 + 不变量测试 |
| T153 - 粘贴入口与数据面板 | A | Needs_Review | T152 | 轻量 |
| T154 - [引擎] PNG 真实倍率离屏渲染 | A | Needs_Review | 无（G1 已批准；`@antv/g` 依赖另需批准） | 完整 |
| T155 - 高清导出与复制图片 | A | Needs_Review | T153、T154 | 轻量 |
| T156 - 匿名度量客户端与隐私说明 | A | Needs_Review | 无 | 轻量 |
| T157 - 度量接收端（事件端点） | A | Needs_Review | 无 | 轻量 + 强制安全测试 |
| T158 - 批次 A 上线 | A | Needs_Review | T153、T155、T156、T157；所有者外部操作 | 远程闸门 |
| T159 - 图表文件与库记录 schema | B | Pending | T158 | 轻量 |
| T160 - 本地存储与自动保存 | B | Pending | T159 | 轻量 |
| T161 - 图表库与图表文件 UI | B | Pending | T160 | 轻量 |
| T162 - 批次 B 上线 | B | Pending | T161 | 远程闸门 |
| T163 - 分析师首页与一键示例 | C | Pending | T158 | 轻量 |
| T164 - 专业版入口与邮箱端点 | C | Pending | T158；文案上线前由所有者过目 | 轻量（接收端同 T157） |
| T165 - 批次 C 上线与 G009 收口 | C | Pending | T162、T163、T164 | 远程闸门 + 轻量 |
| T166 - SVG 转 PowerPoint 形状探索 | 探索 | Ready | 无 | 不适用（非验收） |

粗略规模：批次 A 大，批次 B 中，批次 C 小到中。不作日期承诺。
