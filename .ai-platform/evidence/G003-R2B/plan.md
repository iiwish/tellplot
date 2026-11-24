# G003-R2B Push、PR、CI 与 Merge Handoff Plan

## Metadata

- Goal ID: `G003-R2B`
- Version: 1.5.0
- Status: Confirmed
- Last updated: 2026-08-31
- Approval: 用户于 2026-08-28 明确批准 `G003-R2B：push、PR、CI 与 merge handoff`。
- Inputs: TDR-026、T145 release authorization dossier、G003-R2A commit candidate与用户批准的官网示例、
  文档及 T149-A001-A004定向恢复 amendments。

## Objective

把已审计的 `codex/g003-r2a` 本地 commit candidate推送到 `origin`，创建面向 `main` 的 PR，等待并复核
required CI/review，在所有门禁通过且 remote main未漂移时使用非破坏性 merge完成 Git handoff。合并后的
remote `main` tree必须与候选 tree精确一致，release artifact/descriptor/workflow hashes保持不变。

## Execution Order

1. 再次只读 fetch `origin/main`，要求仍为 `4d754cc9d635d097370b674633c972fb0ac199a1`。
2. 验证候选 branch clean、parent/tree/message/hash receipts后，push exact branch commit。
3. 创建 PR，记录 URL/number/base/head/commit，确认没有 tag、release或production side effect。
4. 等待 required checks完成；任何 failure/cancel/skipped required check都阻断 merge。
5. 复核 PR files、review decision、mergeability、head/base identity和 frozen hashes。
6. 以 repository允许的 merge策略完成 handoff；fresh fetch后验证 remote main tree等于候选 tree。

## Stop Conditions

- `origin/main` 或 PR base漂移。
- Remote branch不是 exact candidate commit，或 push需要 force。
- PR diff出现当前已批准 recovery scope之外的文件、secret、T131、lockfile、dependency或 scope drift。
- Required CI不为 success、PR不可合并、存在 blocking review或 branch protection未满足。
- Merge会改变 candidate tree、需要 admin bypass、force、rebase改写或自动解决冲突。
- 任一步要求 tag、workflow release dispatch、npm publish、GitHub Release或production promotion。

## Boundary

本授权只完成 GitHub branch/PR/CI/merge handoff。`v2.0.0` tag、tag push、release workflow dispatch、npm stage、
2FA public approval、GitHub Release、dist-tag、registry verification与production promotion继续未授权。

## Approved Amendment

用户于 2026-08-28 明确批准把官网示例和文档同步到 TellPlot 2.0 / schema 3.0.0。执行与验证记录见
`.ai-platform/evidence/G003-R2B/site-docs-amendment.md`。该批准不覆盖 T149-A001 tsconfig定向恢复；merge
仍由 fresh CI成功门禁阻断。

## T149-A001 Approved Amendment

用户于 2026-08-28 明确批准 T149-A001 clean-source typecheck定向恢复。精确 scope、验证和禁止边界见
`.ai-platform/evidence/G003-R2B/t149-a001-amendment.md`。只有 source receipt/rehearsal、fresh CI、review、
mergeability和 remote freshness全部通过后才执行 merge。

## T149-A003 Approved Amendment

T149-A002已清除 quality/coverage阻断，fresh browser matrix继续暴露官网示例 E2E旧计数与 Firefox compact
raster-density下限的独立合同漂移。用户于 2026-08-28明确批准精确两文件 amendment，见
`.ai-platform/evidence/G003-R2B/t149-a003-amendment.md`。只有 targeted/full gates、fresh CI、review、
mergeability与 remote freshness全部通过后才执行 merge。

## T149-A002 Approved Amendment

Fresh CI已证明 T149-A001修复生效，并继续暴露 generation fixture在 build前硬依赖 `dist/index.d.ts`。该
fixture的独立 `paths`配置不会继承 `packages/editor/tsconfig.json`，因此已命中 T149-A001的第二 source file
停止条件。用户于 2026-08-28 明确批准精确单文件 amendment，见
`.ai-platform/evidence/G003-R2B/t149-a002-amendment.md`。只有 targeted/full rehearsal、fresh CI、review、
mergeability和 remote freshness全部通过后才执行 merge。

## Completion

- Final recovery head: `ca6402f50bd0396af8568954d4f1f1fd7d18352f`。
- PR #7已通过普通 merge合并；final merge commit为
  `5a26352fc16ce4173d11be0f8ad0c7b947207675`。
- Recovery与 merged `main` tree均为 `ec575b7c8c571bab340337a6c70eab324fa9596e`。
- Push CI `33337185651`、PR CI `33337187552` attempt 2与 post-merge main CI
  `33355542311`全部成功。
- T149与 G003-R2B已由用户于2026-08-31完成目标级验收，状态为 `Accepted`；public release仍未授权。
