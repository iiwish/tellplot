# T149-A003 Fresh Browser Contract Recovery Amendment

## Authorization

- Status: Confirmed
- Date: 2026-08-28
- Approval: 用户于 2026-08-28 明确批准按本 amendment修改两个 E2E文件、追加 commit/push，并在 fresh CI
  全绿后 merge。

## Fresh CI Evidence

- Push run `33150538098` 与 PR run `33150541333`的 Node 22/24 Quality、Ubuntu/Windows lifecycle与
  Vercel全部通过。
- 两组 Browser and package runtime matrix均失败；PR侧310 tests passed、11 failed。
- 9个跨 Chromium/Firefox/WebKit的 `e2e/showcase.spec.ts`失败均来自官网示例由3个扩展到5个后旧计数与
  filter accessible name未同步。
- Firefox compact zh-CN/en-US的 `e2e/comparison-responsive.spec.ts`在两组 run及全部重试中稳定得到196个
  painted intervals，旧 raster-density下限为200；其他 responsive矩阵通过。
- Push侧一个 WebKit focus case为 flaky并在重试通过，PR侧未复现，不构成 source amendment。

## Exact Scope

- Allowed source files:
  - `e2e/showcase.spec.ts`
  - `e2e/comparison-responsive.spec.ts`
- Exact showcase contract updates:
  - 首页图表家族数量 `3 -> 5`。
  - 首页默认示例由 waterfall更新为本期 `comparison-column`，同步 example id与 chart type断言。
  - 示例中心初始 article数量 `3 -> 5`。
  - 分类比较 filter accessible name/count `2 -> 4`，筛选后 article数量 `2 -> 4`。
  - “条形”搜索在分类比较结果中的数量 `1 -> 2`，并验证 scalar与comparison条形示例均可见；清空后恢复4。
- Exact responsive update: painted interval density下限 `200 -> 190`；保留 real Canvas、interactive intervals、
  text/legend/toolbar/tooltip/drag occlusion、overflow与accessibility全部既有断言。
- Allowed handoff: targeted three-browser E2E、full local gates/rehearsal、local commit、non-force push到 PR #5、
  fresh CI、满足全部门禁后的 merge。
- Forbidden: product source、fixture、workflow、其他 test、timeout/retry/worker、force push、admin bypass、tag、
  release workflow dispatch、npm publish/stage、GitHub Release、production promotion。

## Validation Contract

- Targeted `e2e/showcase.spec.ts`在 Chromium/Firefox/WebKit通过。
- Targeted Firefox compact zh-CN/en-US responsive matrix通过并保留 diagnostics receipt。
- Node 22.20.0 与 24.15.0 quality/release rehearsal。
- Prettier、ESLint、`git diff --check`。
- Frozen artifact、descriptor、workflow与artifact manifest hash保持不变。
- Fresh `origin/main`、PR base/head、mergeability与 required CI复核。

## Stop Conditions

- 需要修改第三个 source/test文件或任何产品行为。
- 需要提高 timeout/retry、降低其他行为/视觉/accessibility断言，或 responsive intervals低于190。
- artifact、descriptor、workflow或manifest hash变化。
- `origin/main`漂移、CI不全绿、存在 blocking review，或 merge需要 bypass/force/conflict resolution。

## Local Execution Receipt

- Exact commit: `7dfee2ef7e462c0ec5dac24c8a5365dc1dd43655`。
- Parent: `4269014952ba624c69e3376dccf3708859d3e7d3`。
- Candidate tree: `3f9785509d8f3581e37cde210a69ac9a94f825e2`。
- Targeted browser gates: showcase 15/15 passed；Firefox compact locale 2/2 passed。
- Node 24 full quality与 Node 22.20.0 isolated 12-gate release rehearsal: passed。
- Frozen release identities: unchanged。
- Remote status: exact non-force push完成；fresh push/PR CI全部成功；PR #5已合并。
- Merge commit/tree: `7fdc2dd19df225778a2e38223fbb71702308376d` /
  `3f9785509d8f3581e37cde210a69ac9a94f825e2`。
