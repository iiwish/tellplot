# G003-R2B Work Graph

## Metadata

- Goal ID: `G003-R2B`
- Status: Accepted
- Last updated: 2026-08-31
- Acceptance: 用户于2026-08-31明确完成 G003-R2B目标级验收。

## T149 - Push、PR、CI 与 Merge Handoff

- Status: Accepted
- Priority: P0
- Depends on: G003-R2A local candidate；用户明确 G003-R2B authorization
- Blocks: 后续独立 public release authorization
- Parallel: false
- Conflicts with: force push、tag、release workflow、npm/GitHub release、production
- Goal: 把 exact candidate经受保护 GitHub PR/CI/review合并到 remote main，并验证 merged tree/hash parity。
- Allowed remote state: `origin/codex/g003-r2a`、一个面向 `main` 的 PR、repository允许的 merge commit。
- Validation: remote freshness、exact push、PR metadata/files/checks/reviews/mergeability、post-merge main tree和 hashes。
- Definition of Done: PR merged；fresh remote main tree等于 candidate tree；所有 public actions仍未执行。
- Packet: `.ai-platform/evidence/G003-R2B/packets/T149.yaml`
- Evidence: `.ai-platform/evidence/G003-R2B/site-docs-amendment.md`、
  `.ai-platform/evidence/G003-R2B/t149-a001-amendment.md`、
  `.ai-platform/evidence/G003-R2B/t149-a002-amendment.md`、
  `.ai-platform/evidence/G003-R2B/t149-a003-amendment.md`、
  `.ai-platform/evidence/G003-R2B/t149-a004-amendment.md`、
  `.ai-platform/evidence/T149/{summary.md,test-results.md,review.md,github-receipt.json}`。

## Goal Acceptance Gate

- Status: Accepted。
- Result: PR #7合并、final tree parity、fresh CI、post-merge main CI与冻结 release identities均通过复核；
  用户于2026-08-31明确完成 G003-R2B目标级验收。
- Residual: 两个范围外 browser flaky已记录为 reliability backlog，不阻断本目标。
- Still separate: `v2.0.0` tag、release workflow、npm stage/publish、GitHub Release与 production promotion。
