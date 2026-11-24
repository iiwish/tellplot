# T148 Post-Commit Receipt

## Git Identity

- Branch: `codex/g003-r2a`。
- Commit: `563f4ee3976ede6e5c3866d1cfef5600dbe7c34a`。
- Parent: `4d754cc9d635d097370b674633c972fb0ac199a1`，与 fresh `origin/main`一致。
- Tree: `a762c6349fa35841f3c2d459378c5ad255e75ad0`。
- Subject: `feat!: add multi-series categorical comparisons`。
- Diff: 248 paths，108,799 insertions，736 deletions。
- Candidate worktree: clean，branch ahead of `origin/main` by 1 local commit。

本 receipt在 commit object生成后写入 shared evidence root，因此不属于上述 commit；这避免把 commit hash写入其
自身 tree导致自引用。候选身份以本地 branch ref和 Git object database为准。

## Frozen Receipts From Commit

- Artifact SHA-256:
  `44177ce56c1839748ee1558aba8e6e5660dc882cb7387193ff28f585bc263fca`。
- Descriptor SHA-256:
  `729bf4a1e67d8249d1146ebf5e961f0376f059ff8aa14750127c99c565570182`。
- Workflow SHA-256:
  `d85da954fee1e5696ddfd6bd678f68ead50f2d4d815ecda45ca9e9d2ea53ac63`。
- Commit whitespace check: passed。

## Shared And Remote Boundary

- Shared `main` HEAD: `cd90ddf3d27bb323c994b5ba01735a4972c46f48`，未变。
- Shared index SHA-256:
  `3f83dab964030f0816078e1ff7312e063fd8920167c0fa3c610d972b7cc69fd8`，未变。
- Local `origin/main`: `4d754cc9d635d097370b674633c972fb0ac199a1`。
- Tags digest: `df3da4009d06f9e18edd60c65294ea418fe18644ed37312b60b91388694b8e08`，未变。
- Push、PR、merge、tag、workflow dispatch 与 public release actions: not run / not authorized。

## Artifact Validation

- Feature 015 delivery validator: passed。
- Feature 016 delivery validator: passed。
- 通用 validator 的 `--task-id T146` 查找范围仅覆盖 `.ai-platform/specs/*/packets`，不能识别本阶段为保持
  T143 frozen source不变而存放在 `.ai-platform/evidence/G003-R2A/packets` 的 authorization package；该调用
  返回 task-not-found和缺少默认 `diff.patch`。本阶段按已确认 T145 Approval 1自包含计划执行，packet格式由
  Prettier解析，required evidence与自定义 allowlist/hash验证均已通过；此工具限制不代表 source或commit失败。
