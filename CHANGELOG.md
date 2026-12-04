# Changelog

TellPlot 使用 Semantic Versioning。稳定版本的 breaking public API、schema 或错误码变化只进入新的 major；
弃用遵循 [版本与兼容政策](docs/versioning.md)。

## Unreleased

### Changed

- 项目许可证由 MIT 改为 Functional Source License 1.1, MIT Future License（`FSL-1.1-MIT`，源码可见 /
  Fair Source）：允许除竞争性使用外的一切用途，每个版本发布满两年后转为 MIT。已发布的 `1.0.0` 与
  `2.0.0` 仍为 MIT。

### Fixed

- 图表框选拖到绘图区外松开时仍会完成当前选区并打开分组命名弹窗；元素拖拽在图外松开仍保持取消语义。
- Firefox 中指针移出浏览器视口后释放会可靠取消图表与大纲交互；图表不再响应右键或中键拖拽，
  大纲拖拽也不会被其他指针覆盖或取消。
- PNG 导出的离屏画布按 `max(ceil(pixelRatio), ceil(devicePixelRatio))` 的密度渲染：倍率高于屏幕像素比时
  （例如 100% 缩放屏幕导出 2x/3x）真实渲染，不再把低分辨率位图放大；不高于屏幕像素比时保持按屏幕像素比
  渲染后缩小的观感。`ExportOptions`、`ExportResult` 与输出宽高不变。

## 2.0.0 - 2026-08-31

`tellplot@2.0.0` 已发布到 npm；受保护的 `v2.0.0` tag、GitHub Release、发布 artifact 与 SLSA
provenance 保持一致。

### Added

- 增加 schema `3.0.0` 的 2 至 4 序列 categorical comparison source/view、16 个 public types 与唯一 runtime
  projector `projectCategoricalComparison`。
- bar/column 的 screen、SVG 与 PNG 共享 source-ordered series registry、palette、legend、labels、group regions、
  annotations 和 emphasis。
- public unions 加入 v3 variant；exhaustive TypeScript consumer 必须按 migration guide 增加 schema 3 分支。
- legacy v1 waterfall、current v2 waterfall 与 scalar v2 categorical wire/runtime/persistence 保持兼容。

## 1.0.0

首个稳定版本。`tellplot@1.0.0` 已发布到 npm，GitHub Release 与受保护的 `v1.0.0` tag、发布 artifact
和 SLSA provenance 保持一致。

### Added

- 基于 AntV G2 的瀑布图、分类条形图和分类柱状图。
- 单个 `tellplot` 公共包，以及 `tellplot/core`、`tellplot/react`、`tellplot/vue` 和
  `tellplot/styles.css` 子路径。
- 框架无关 core、imperative editor、React 18/19 与 Vue 3 adapters 的私有 workspace 分层。
- 排序、递归分组、折叠、固定、注释、强调与撤销重做。
- `ViewSpec` 验证、序列化和恢复。
- SVG/PNG 导出、安全图表配置与无障碍摘要。
- ESM、CJS、TypeScript declarations 和独立样式入口。
- `createEditor`、React/Vue `ChartEditor`、判别式 `ChartConfig` 与运行时 `validateChartConfig`。
- 可序列化的数值/分组标签位置、偏移、字体、颜色与背景配置。
- 分离编辑公共图表配置和 `ViewSpec` 的亮色实时工作台。
- 基于容器宽度的 `narrow`、`compact`、`wide` 编辑器布局，不依赖 viewport 宽度。
- 可重试的稳定图表渲染错误状态，以及 imperative/React/Vue 一致的恢复通知。

### Changed

- `CommandSource` 固定为 `direct | outline | keyboard | host`；外部确定性命令使用 `host`。
- 配置统一收纳到 `config.data`、`config.appearance` 与 `config.editor`；可编辑状态使用 `view`、
  `defaultView` 和受控更新事件。
- 编辑器 runtime 与领域状态从 framework 生命周期中分离；framework adapters 只代理 create/update/destroy。
- G2/G SVG 由 `tellplot` 直接依赖，React/Vue 作为 optional peers；imperative consumer 无需安装前端框架。

### Stability

- `tellplot` 根入口及文档化子路径的 runtime exports、公共类型、schema、错误码、framework peer 与浏览器
  合同进入 1.x 兼容承诺。
- npm `latest` 指向 `1.0.0`；公开版本由 stage-only Trusted Publisher、人类 2FA approval 与受保护 tag 发布。
