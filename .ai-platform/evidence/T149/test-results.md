# T149 Test Results

## Targeted Recovery

- Detached clean-source RED：Node 22/24在 `packages/tellplot/src/index.ts` 报
  `Cannot find module '@tellplot/editor'`。
- Exact one-line path mapping GREEN：Node 22.20.0 与 24.15.0 workspace typecheck均通过。
- Targeted process-heavy tests串行复核：2 files / 16 tests passed。

## Full Isolated Rehearsal

- 第一次并行发起的 rehearsal在 unit阶段出现 4 个 process-timeout失败：3 个 5 秒 child-process调用返回空输出，
  1 个 generation compatibility超过15秒；没有 assertion或类型合同回归。
- 定向串行复跑上述测试：16/16 passed，31.49秒。
- 随后单独串行重跑完整 `pnpm release:rehearse`：passed。
- Isolated source files: 465。
- Isolated unit matrix: 72 files / 616 tests passed。
- Frozen install、dependency security、architecture、release audit、build、typecheck、package、React/Vue/DOM
  framework matrix、artifact refresh与artifact parity全部通过。

## Local Gates

- Node 24.15.0 full workspace typecheck: passed。
- Prettier、ESLint、`git diff --check`: passed。
- `release:artifact`: exact frozen artifact parity passed。

## Residual Gate

## Fresh GitHub CI

- Push run `33149399029` 与 PR run `33149400356`均确认 Node 22/24 format、lint、typecheck通过；T149-A001
  已清除原 clean-source typecheck failure。
- Ubuntu/Windows process lifecycle与 Vercel通过。
- Node 22/24均在 coverage的 generation compatibility fixture失败：clean checkout在 build前没有
  `packages/tellplot/dist/index.d.ts`。
- CI矩阵结果：71/72 test files、615/616 tests passed；browser/package runtime matrix因 quality dependency
  skipped。

## Targeted Second-Layer Analysis

- `tsc --showConfig`确认 fixture自身 `paths`只包含 `tellplot -> dist/index.d.ts`，不会继承
  `packages/editor/tsconfig.json`的 paths。
- 临时 scratch配置把 `tellplot`与其 core/editor内部入口映射到 workspace source并启用 `skipLibCheck`：before
  fixture只产生精确预期 TS2322；after fixture exit 0。
- scratch配置已删除，candidate worktree clean；未产生未授权 source变更。

## Residual Gate

## T149-A002 Local Validation

- Exact source delta仅为 `packages/editor/tests/package/fixtures/tsconfig.base.json`。
- Before fixture仅产生精确预期的 `CategoricalComparisonSourceData` TS2322；after fixture exit 0。
- Targeted generation compatibility：1 file / 5 tests passed。
- Node 24 full quality：format、lint、typecheck、coverage 72/72 files与616/616 tests、build、package通过。
- Node 22.20.0 isolated clean-source rehearsal：465 source files、全部12 gates通过；unit 72/72 files、616/616
  tests，package与 DOM/React 18/React 19/Vue 3 framework matrix通过。
- Artifact保持 597,508 bytes / 41 files / SHA-256
  `44177ce56c1839748ee1558aba8e6e5660dc882cb7387193ff28f585bc263fca`；descriptor、workflow与manifest hashes
  不变。

## Residual Gate

## T149-A002 Fresh CI

- Exact commit已 non-force push；local/remote head均为 `4269014952ba624c69e3376dccf3708859d3e7d3`。
- Push `33150538098` / PR `33150541333`：Node 22/24 Quality、Ubuntu/Windows lifecycle与 Vercel通过。
- 两组 Browser and package runtime matrix失败。PR侧310 passed / 11 failed：9个 showcase旧计数/筛选合同，2个
  Firefox compact raster-density下限；failure signature在两组 run一致。
- Push侧 WebKit focus case一次 flaky但重试通过，PR侧未复现；不作为 source recovery范围。

## Residual Gate

Fresh CI需要修改两个 additional E2E files，T149-A002 stop condition已命中。等待 T149-A003独立批准；
PR保持 open且不得 merge。

## T149-A003 Local Validation

- Exact source delta仅为 `e2e/showcase.spec.ts` 与 `e2e/comparison-responsive.spec.ts`。
- `e2e/showcase.spec.ts` targeted Chromium/Firefox/WebKit：15/15 passed。
- Firefox compact zh-CN/en-US responsive targeted matrix：2/2 passed；保留 real Canvas、interactive intervals、
  overflow、toolbar、tooltip、drag occlusion与 accessibility断言。
- Node 24 full quality：format、lint、typecheck、coverage 72/72 files与616/616 tests、build、package通过。
- Node 22.20.0 isolated clean-source rehearsal：465 source files、全部12 gates通过；unit 72/72 files、616/616
  tests，package与 DOM/React 18/React 19/Vue 3 framework matrix通过。
- `git diff --check`通过；candidate commit后 worktree clean。
- Artifact保持 597,508 bytes / 41 files / SHA-256
  `44177ce56c1839748ee1558aba8e6e5660dc882cb7387193ff28f585bc263fca`；descriptor、workflow与manifest hashes
  不变。

## T149-A003 Residual Gate

Closed。Exact non-force push、fresh GitHub CI与 merge tree parity全部通过。

## T149-A003 Fresh CI And Merge

- Push run `33153092278`：success；PR run `33153095311`：success；两者 head均为
  `7dfee2ef7e462c0ec5dac24c8a5365dc1dd43655`。
- 两组 Node 22.20.0 / 24.15.0 Quality、Ubuntu 24.04 / Windows 2025 lifecycle、browser/package runtime
  matrix与 Vercel全部成功。
- Push browser job：performance 4 passed、current E2E 321 passed；previous browser 320 passed / 1 flaky；
  WebKit 18.4为104 passed / 3 flaky。
- PR browser job：performance 4 passed、current E2E 321 passed、previous browser 321 passed；WebKit 18.4为
  106 passed / 1 flaky。
- PR在 merge前为 `CLEAN / MERGEABLE`，无 blocking review；base/head与批准身份一致。
- Merge commit `7fdc2dd19df225778a2e38223fbb71702308376d`；fresh `origin/main` tree与 candidate tree均为
  `3f9785509d8f3581e37cde210a69ac9a94f825e2`。
- 未创建 tag、未触发 release workflow、未创建 GitHub Release、未执行 npm publish；npm `latest`仍为
  `1.0.0`。

## Post-Merge Main CI

- Main push run `33289398532`基于 merge commit
  `7fdc2dd19df225778a2e38223fbb71702308376d`。
- Node 22/24 Quality、Ubuntu/Windows lifecycle、framework matrix、performance与 current E2E通过。
- `test:browser-previous`在 WebKit 18.4的
  `comparison focus fallback follows visible responsive surfaces only`失败；initial + 2 retries均在
  `e2e/container-responsive.spec.ts:280`得到 editor `inactive`而非 focused。结果为106 passed / 1 failed。
- 同一 case在 candidate push/PR成功 run中已经分别作为 flaky重试后通过，因此 main failure不来自 merge tree
  漂移；merged tree仍与 candidate tree精确相同。
- 该恢复需要修改 A003 scope之外的第三个 E2E文件并创建新的 PR；当前停在 T149-A004 approval gate。

## T149-A004 Local Validation

- Exact source delta仅为 `e2e/container-responsive.spec.ts`；所有 focus fallback断言与最终
  `await expect(editor).toBeFocused()`保持不变。
- Current WebKit targeted stress：100/100 passed。
- Playwright 1.52.0 / WebKit 18.4 targeted stress：100/100 passed；运行时为 Node 22.20.0。
- Current Chromium/Firefox/WebKit targeted matrix：3/3 passed。
- `pnpm format:check`、`pnpm lint`与 `git diff --check`通过。
- 一次本地完整 previous-browser matrix在额外并发压力下被范围外
  `interaction-cancel.spec.ts`的 `page.goto` 30秒超时终止；目标 case在执行到的 current/previous项目中通过，
  且独立 WebKit 18.4压力矩阵已完成100/100。
- Artifact保持597,508 bytes / SHA-256
  `44177ce56c1839748ee1558aba8e6e5660dc882cb7387193ff28f585bc263fca`；descriptor、workflow与manifest
  hashes不变。

## T149-A004 Fresh CI And Merge

- Recovery head `ca6402f50bd0396af8568954d4f1f1fd7d18352f`；tree
  `ec575b7c8c571bab340337a6c70eab324fa9596e`。
- Push CI `33337185651`全部成功；目标 case在 current Chromium/Firefox/WebKit、previous
  Chromium/Firefox/WebKit与 previous-major WebKit 18.4均首次通过。
- PR CI `33337187552`初次因范围外 compact zh-CN responsive case失败；目标 case全部首次通过。普通 failed-job
  rerun attempt 2全部成功，目标 case再次在七个项目中首次通过且没有 retry。
- PR #7在 merge前为 `CLEAN / MERGEABLE`，base/head与批准 identity一致，无 blocking review。
- Merge commit `5a26352fc16ce4173d11be0f8ad0c7b947207675`；fresh `origin/main` tree与 recovery tree均为
  `ec575b7c8c571bab340337a6c70eab324fa9596e`。

## Final Post-Merge Main CI

- Main push run `33355542311`结论为success；Node 22/24 Quality、Ubuntu/Windows lifecycle、framework matrix、
  performance、current E2E与 previous-browser matrix全部成功。
- Current E2E：321 passed；previous browser：320 passed / 1范围外 flaky；WebKit 18.4：106 passed /
  1范围外 flaky。目标 focus case在七个 browser项目中均首次通过。
- Vercel Production deployment `6174786787`成功，source commit为 final merge commit；没有手动 promotion。
- 未创建 tag、未触发 release workflow、未创建 GitHub Release、未执行 npm publish；npm `latest`仍为
  `1.0.0`。
