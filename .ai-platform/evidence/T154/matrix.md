# G009 批次 A 质量矩阵（2026-12-01）

分支 `feat/g009-batch-a`。浏览器为 Playwright 锁定修订；上一版矩阵使用 Node 22.20.0。

| 命令 | 结果 |
| --- | --- |
| `pnpm format:check`、`pnpm lint`、`pnpm typecheck` | 通过 |
| `pnpm test:unit` | 960 passed（87 个文件） |
| `pnpm test:e2e`（Chromium 149、Firefox 151、WebKit 26.5） | 419 passed，7 skipped，0 failed |
| `pnpm test:a11y`（三浏览器） | 48 passed |
| `pnpm test:performance` | 4 passed |
| `pnpm test:browser-previous`：previous-release（Chromium 148、Firefox 150、WebKit 26.4） | 358 passed，2 skipped，0 failed |
| `pnpm test:browser-previous`：webkit-previous-major（WebKit 18.4） | 119 passed，1 skipped，0 failed |

以上 e2e、a11y、performance 数字取自修复提交 `7b624cd` 上的运行；上一版矩阵取自其后对
`e2e/accessibility.spec.ts`、`e2e/categorical-editor.spec.ts` 与矩阵脚本的调整之后的运行。这三处调整之后没有
再重跑当前版三浏览器的完整 e2e，只对受影响用例做了 `--repeat-each=10`（90/90）。

## 跳过的用例

- 复制图片读回、真实键盘复制粘贴：只有 Chromium 能授予剪贴板读权限或不污染系统剪贴板；降级面板在三浏览器
  均有覆盖。
- WebKit 上度量请求体内容断言：Playwright 的 WebKit 取不到 `sendBeacon` 请求体；由 Chromium 与 Firefox 覆盖。
- 细节差辅判据：只在 Chromium dpr=1 标定。

## 范围调整

- 上一版矩阵排除 `online-*.spec.ts`。在线工具层适用轻量门禁（章程 0.7.0），不要求上一版浏览器；这些用例
  依赖 E2E 采集构建变量与 workspace 内的度量 contract，在矩阵的独立 fixture 中不存在。

## 未关闭的问题

- `e2e/categorical-editor.spec.ts` 的 column reorder 用例在两次完整运行中各失败一次（当前版 Chromium、上一版
  Chromium），表现为图表区 5 秒内完全空白，两次都是整轮的第一个测试。加压 `--repeat-each=20`（140/140）、
  5 次冷启动首位运行、Firefox 220 次均未复现，根因未确认。该用例及其辅助函数相对 `main` 未改动，没有证据
  指向本批次；也没能在 `main` 上实跑对照。现改为先等待图表区 `data-render-state="ready"` 再检查像素，再次
  失败时可区分“渲染未完成”与“渲染完成但未绘制”。若为前者，属于引擎渲染串行化的问题，需另开任务。
- `e2e/accessibility.spec.ts` 在 Firefox 下把测试时长预算放大为 3 倍（`test.slow`）。原因：上一版 Firefox 的
  axe 扫描单次 10–25 秒且受负载影响大，原本就贴着 30 秒预算；数据面板使工作台 DOM 从约 360 个节点增至约
  600 个，扫描耗时约为原来的 1.5 倍。断言与扫描范围未改。这是放宽超时，不是性能修复。
