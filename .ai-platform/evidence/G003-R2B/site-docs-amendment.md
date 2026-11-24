# G003-R2B 官网示例与文档同步 Amendment

## Authorization

- Status: Confirmed
- Date: 2026-08-28
- User approval: 用户明确要求“请把官网示例和文档也同步更新一下”。
- Boundary: 允许在现有 `codex/g003-r2a` / PR #5 中追加官网、示例、接入文档、专项测试与本地/远程 commit；
  不包含 T149-A001 `packages/editor/tsconfig.json` 定向恢复，也不扩展 tag、publish、GitHub Release 或
  production 权限。

## Delivered Scope

- 首页默认展示 schema 3.0.0 实际/预算柱状比较，并提供五个图表家族切换。
- `/examples` 新增实际/预算柱状图与条形图，二者进入已存在的确定性 comparison fixtures。
- `/docs` 标记 TellPlot 2.0.0 与 schema 1.0/2.0/3.0，新增多序列 contract、最小配置和工作台链接。
- `docs/getting-started.md` 新增 dense 2-4 series 快速接入；`docs/README.md` 同步五个已验证示例。
- 多序列 palette 在官网与工作台复用；紧凑移动视口隐藏会相互挤压的柱顶数值，保留 Legend、Tooltip 与
  无障碍摘要。

## Verification

- Site/docs commit: `5a03bf93e37bfc6ab132b049b985c8393ddf1d8e`，parent
  `563f4ee3976ede6e5c3866d1cfef5600dbe7c34a`。
- HMR hygiene commit: `398585bf4de26c680eb2e57260cc4f4713974db0`，把纯配置构造器移出 React
  component module，消除 Vite Fast Refresh warning。
- Current tree: `d37a1fcf812e756089be7b6fd9e0ee26cb695304`。
- Remote branch parity: `origin/codex/g003-r2a` 精确等于 current head。
- Playground tests: 8 files / 30 tests passed。
- Playground typecheck and production build: passed。
- Documentation code: 4 documents / 10 fences / 1 composition passed。
- Prettier、ESLint、`git diff --check`: passed。
- Visual QA: 1440x1000 与 390x844 的首页、示例页、文档页通过；页面宽度无溢出，多序列图和文档区块
  无内容遮挡。
- Frozen package artifact保持 597,508 bytes / 41 files / SHA-256
  `44177ce56c1839748ee1558aba8e6e5660dc882cb7387193ff28f585bc263fca`。

## Gate State

PR #5 保持 open且未 merge。fresh CI仍只在已知 clean-source `@tellplot/editor` typecheck路径失败；
T149-A001继续等待独立明确批准。
