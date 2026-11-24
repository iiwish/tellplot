# T149 Final Source Receipt

## Git Identity

- Branch: `codex/t149-a004-focus-restore-ordering-v2`。
- Commit: `ca6402f50bd0396af8568954d4f1f1fd7d18352f`。
- Parent: `631fbb0ab76df296a3ccaf289fe4a1f0870233da`。
- Tree: `ec575b7c8c571bab340337a6c70eab324fa9596e`。
- Subject: `test: install focus fallback hook before input`。
- Exact A004 source delta: `e2e/container-responsive.spec.ts`，10 insertions / 10 deletions。
- Full final tree listing SHA-256: `646bf44556f5abf8bf13045026b6a73cc8c0e9adaa0039c8eaceef40259ecd75`。
- Final merge Git archive SHA-256: `9b109d258a734a16f23134d3d8795204fabf66b3daa3f719c44544d7a475f5f6`。

## Freshness

- PR #7 base: `631fbb0ab76df296a3ccaf289fe4a1f0870233da`，与创建 recovery branch时的
  `origin/main`一致。
- Remote recovery branch: `ca6402f50bd0396af8568954d4f1f1fd7d18352f`，与 recovery head精确一致。
- Recovery worktree: clean，与 remote branch一致。
- Fresh `origin/main`: `5a26352fc16ce4173d11be0f8ad0c7b947207675`。

## Merge Identity

- Primary PR #5与 recovery PR #7均为 `MERGED`。
- Final merge commit: `5a26352fc16ce4173d11be0f8ad0c7b947207675`。
- Final merge parents: `631fbb0ab76df296a3ccaf289fe4a1f0870233da` 与
  `ca6402f50bd0396af8568954d4f1f1fd7d18352f`。
- Merged `origin/main` tree: `ec575b7c8c571bab340337a6c70eab324fa9596e`，与 recovery tree精确一致。
- Post-merge main CI `33355542311`: `success`。

## Frozen Release Identity

- Artifact: 597,508 bytes / 41 files / SHA-256
  `44177ce56c1839748ee1558aba8e6e5660dc882cb7387193ff28f585bc263fca`。
- Descriptor SHA-256: `729bf4a1e67d8249d1146ebf5e961f0376f059ff8aa14750127c99c565570182`。
- Workflow SHA-256: `d85da954fee1e5696ddfd6bd678f68ead50f2d4d815ecda45ca9e9d2ea53ac63`。
- Artifact manifest SHA-256: `031e164fa5530c459760afc7826a19d920c707f7f19f7697034813b107ee39a6`。

本 receipt写在 shared evidence root，不进入上述 commit tree，避免 commit hash自引用。
