# T154 Summary

## Status

- Task: T154 - [引擎] PNG 真实倍率离屏渲染（G009 批次 A，TDR-027-G 选 G1）。
- Status: Needs_Review（定向验证完成；WebKit、previous 浏览器矩阵与三层终审尚未完成）。
- Branch: `feat/g009-batch-a`。
- 依赖闸门未触发，未改任何 `package.json` 或 lockfile。

## Characterization

G2 5.4.8 的 `Chart` 没有像素比选项，`render()` 开头同步创建 G `Canvas`。G 未传 `devicePixelRatio` 时取
`window.devicePixelRatio`（向上取整，至少 1），`Canvas2DContextService.resize` 按
`canvasConfig.devicePixelRatio` 设置 backing store；`exportPngCanvas` 再用 `drawImage` 拉伸。

实测 Chromium、`devicePixelRatio=1`、绘图区 672×596、导出 3x：离屏 backing store 为 672×596，输出为
2016×1788，即位图被放大 3 倍。Firefox 结果相同。

## Change

- `packages/editor/src/rendering/g2/exportRuntime.ts`：内部请求增加可选 `pixelRatio`；在 `render()` 之后、
  首帧之前设置 `canvas.getConfig().devicePixelRatio = max(1, ceil(r))` 并 `canvas.resize(w, h)`；取不到
  canvas 时 fail closed 并清理离屏宿主；SVG 与未设倍率的路径不受影响。
- `packages/editor/src/export/pngExport.ts`：传入 `options.pixelRatio`。
- 公共 API、取值范围、输出宽高、布局、屏幕与 SVG 路径不变；不暴露 G2 instance；不推断图形边界。
- 测试：`e2e/export.spec.ts` 新增 3x 用例；`export-runtime.test.ts` 新增 3 个单测（设置顺序、小数规范化、
  未设倍率或 SVG 不调用、缺 canvas 直接失败）；`comparison-export.test.ts` 与 `runtime/editor.test.ts` 的
  G2 mock 补上离屏 canvas 配置。
- `CHANGELOG.md` 的 `Unreleased` / Fixed 增加一条；版本号与 release descriptor 未动。

## RED / GREEN

主判据：离屏源 canvas 宽高等于输出宽高。辅判据：layout < 2，detail > 0.4（平均通道差，0-255）。

| 阶段  | 浏览器   | 离屏源    | layout | detail |
| ----- | -------- | --------- | ------ | ------ |
| RED   | Chromium | 672×596   | 0.50   | 0.14   |
| RED   | Firefox  | 672×596   | 0.00   | 0.02   |
| GREEN | Chromium | 2016×1788 | 0.42   | 0.90   |
| GREEN | Firefox  | 2016×1788 | 0.53   | 0.85   |

## Commands

- `pnpm exec vitest run packages/editor`：265/265，连续 5 次通过；另有 1 次在高并行负载下出现 1 个失败，
  未能复现，未定位到具体用例。
- `rendering/g2` 覆盖率不低于 95%。
- `pnpm --filter @tellplot/editor typecheck`、改动文件的 eslint 与 prettier、`git diff --check`：通过。
- `e2e/export.spec.ts` 与 `e2e/comparison-export.spec.ts`，Chromium 与 Firefox：46 passed。
- `quickstart` 与 `categorical-editor`，Chromium：7 passed。
- WebKit：未运行。本机缺少 Playwright 1.61.1 对应的浏览器修订；Chromium 与 Firefox 是通过
  `PLAYWRIGHT_BROWSERS_PATH` 符号链接复用本机较新的修订运行的，不是 1.61.1 锁定的修订。

## Performance

200 项级 fixture 上单次 `exportImage` 耗时：

| 倍率 | Chromium  | Firefox   |
| ---- | --------- | --------- |
| 1x   | 40–88ms   | 59–318ms  |
| 3x   | 76–98ms   | 98–307ms  |
| 4x   | 104–146ms | 133–324ms |

离屏尺寸等于绘图区，不随项目数增长。内存峰值约为 2 × 宽 × 高 × r² × 4 字节（3x 约 28.8MB，4x 约 51MB）。

## Residual Risk

- WebKit 与 previous 浏览器矩阵未验证，需要安装对应浏览器或在 CI 中运行。
- Safari 的 canvas 面积上限在 4x 且绘图区较大时可能触顶。
- 实现依赖 G2/G 创建 canvas 的时序，升级 G2 时需复核。
- 辅判据阈值依赖渲染内容。
- 3x 的 e2e 用例经 React fiber ref 取 handle，T155 加入菜单倍率后应改为 UI 驱动。
- 1 次未复现的 vitest 高负载失败。
