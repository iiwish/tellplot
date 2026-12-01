# T154 Summary

## Status

- Task: T154 - [引擎] PNG 真实倍率离屏渲染（G009 批次 A，TDR-027-G 选 G1）。
- Status: Needs_Review。初版提交 `769ee0b`；三层终审后的修复随后提交。
- Branch: `feat/g009-batch-a`。依赖闸门未触发，未改任何 `package.json` 或 lockfile。

## Characterization

- G2 5.4.8 的 `Chart` 没有像素比选项，`render()` 开头同步创建 G `Canvas`。
- G 未传 `devicePixelRatio` 时取 `window.devicePixelRatio`（向上取整，至少 1）；
  `Canvas2DContextService.resize` 按 `canvasConfig.devicePixelRatio` 设置 backing store；`exportPngCanvas`
  再用 `drawImage` 拉伸。
- 修复前实测 Chromium、`devicePixelRatio=1`、绘图区 672×596、导出 3x：离屏 backing store 为 672×596，
  输出为 2016×1788，即位图被放大 3 倍。Firefox 结果相同。

## Behavior

离屏 backing store 密度为 `max(1, ceil(pixelRatio), ceil(window.devicePixelRatio))`，输出宽高仍为
`round(逻辑尺寸 × pixelRatio)`。

- 请求倍率高于屏幕像素比：按请求倍率真实渲染（原修复目标）。
- 请求倍率不高于屏幕像素比：保持修复前按屏幕像素比渲染再缩小的超采样观感，高分屏上导出 1x 不会变差。
- 小数倍率（如 1.5）：按 2 渲染再缩小到 1.5x。

## Change

- `packages/editor/src/rendering/g2/exportRuntime.ts`：内部请求增加可选 `pixelRatio`，新增
  `offscreenCanvasDensity(pixelRatio, screenPixelRatio)`；在 `render()` 之后、首帧之前设置
  `canvas.getConfig().devicePixelRatio` 并调用 `canvas.resize(w, h)`；取不到 canvas 时直接失败并清理离屏
  宿主；SVG 与未设倍率的路径不受影响。注释写明依赖 G 内部对象身份，升级 G2/G 时由 e2e 的离屏源宽高断言守卫。
- `packages/editor/src/export/pngExport.ts`：传入 `options.pixelRatio`；Blob 生成后把输出 canvas 与离屏源
  canvas 的宽高清零以尽早释放内存。不设面积硬上限。
- 公共 API、取值范围、输出宽高、布局、屏幕与 SVG 路径不变；不暴露 G2 instance；不推断图形边界。
- `CHANGELOG.md` 的 `Unreleased` / Fixed 条目按密度规则书写；版本号与 release descriptor 未动。

## Tests

- 单测：密度规则表 9 例（屏幕 DPR 1、2、2.5、0.5 与 NaN）；2x 屏导出 1x 保持密度 2；resize 之后 abort 时
  `destroy` 只调用一次且宿主节点移除；连续导出 1x、3x、2x 的尺寸与密度正确、canvas 全部清零、DOM 无残留；
  输出 canvas 在编码后被释放；以及设置顺序、小数规范化、未设倍率或 SVG 不调用、缺 canvas 直接失败。
- `e2e/export.spec.ts`：通过界面 1x/2x/3x 选项、在 `deviceScaleFactor` 1 和 2 下共 6 例，主判据为离屏源
  宽高等于 `max(ceil(r), ceil(dpr)) × 逻辑宽高` 且输出宽高等于 `逻辑 × r`；透明背景 + 3x；小数 1.5x（界面
  不提供，经公共 `exportImage` 句柄驱动）。细节差辅判据只在 dpr=1 的 Chromium 上断言。
- `e2e/comparison-export.spec.ts`：2 序列和 4 序列比较图通过界面导出 3x，检查主判据。

## Review

- 规格符合性：通过。
- 代码质量：通过，4 条 Low（依赖 G 内部对象身份、无面积上限、低于屏幕像素比时的行为变化、测试边界）。
  其中行为变化已通过密度规则消除，其余以注释、测试和残余风险处理。
- QA：1 条 High 已修。原 3x 用例断言 `devicePixelRatio === 1`，而 WebKit 项目为 `deviceScaleFactor: 2`，
  在 WebKit 上必然失败；现改为对每个项目都成立的密度判据，并显式覆盖 dpr 1 和 2。Medium 项（默认 2x、
  多序列、透明加高倍率、小数倍率的真实倍率断言）已补测试。

## RED / GREEN（初版）

| 阶段  | 浏览器   | 离屏源    | layout | detail |
| ----- | -------- | --------- | ------ | ------ |
| RED   | Chromium | 672×596   | 0.50   | 0.14   |
| RED   | Firefox  | 672×596   | 0.00   | 0.02   |
| GREEN | Chromium | 2016×1788 | 0.42   | 0.90   |
| GREEN | Firefox  | 2016×1788 | 0.53   | 0.85   |

## Commands（终审修复后，Playwright 1.61.1 锁定修订）

- `e2e/export.spec.ts` 与 `e2e/comparison-export.spec.ts`，Chromium、Firefox、WebKit：97 passed，2 skipped
  （跳过的是 Firefox 与 WebKit 上只在 Chromium 标定的细节差用例）。
- `pnpm exec vitest run packages/editor`：277/277，默认并行度连续 5 次通过。
- `pnpm --filter @tellplot/editor typecheck`、改动文件的 eslint 与 prettier、`git diff --check`：通过。
- `rendering/g2` 覆盖率：96.03 / 95.17 / 98.97 / 96.09。
- 完整三浏览器 e2e、a11y、performance 与 previous 浏览器矩阵的结果见 `matrix.md`。

## 高负载 vitest 失败复核

初版报告中 1 次未复现的失败，在 5 个并发套件加 20 个 CPU 占满进程的加压下复现：失败用例为
`packages/editor/tests/package/generation-compatibility.test.ts` 中同步启动两个 `tsc` 子进程的用例，原因是
15s 超时，与导出代码无关。已为该用例设置 60s 超时并注明原因，同样加压下复测 5/5 通过。初版那次失败当时
没有记录用例名，认定为同一用例是推断。

## Performance

200 项级 fixture 上单次 `exportImage` 耗时（初版测量）：

| 倍率 | Chromium  | Firefox   |
| ---- | --------- | --------- |
| 1x   | 40–88ms   | 59–318ms  |
| 3x   | 76–98ms   | 98–307ms  |
| 4x   | 104–146ms | 133–324ms |

离屏尺寸等于绘图区，不随项目数增长。内存峰值约为 2 × 宽 × 高 × 密度² × 4 字节（3x 约 28.8MB，4x 约
51MB）；读完后立即清零两张 canvas。

## Residual Risk

- Safari 的 canvas 面积上限约 1670 万像素，4x 且绘图区大于约 1024×1024 时可能触顶。不设硬上限，以免让
  Chrome 上目前可用的大图 4x 变成失败；在线工具只提供 1x、2x、3x。
- 实现依赖 G2/G 的两点：`render()` 同步创建 canvas，以及 config 对象身份。升级时由 e2e 源宽高断言守卫。
- 细节差阈值只在 Chromium dpr=1 标定。
- 1.5x 的 e2e 用例经 React fiber ref 取公共句柄，属于测试侧耦合。
