# T149-A001 Clean-Source Typecheck Recovery Amendment

## Authorization

- Status: Confirmed
- Date: 2026-08-28
- User approval: 用户明确批准修改 `packages/editor/tsconfig.json`，追加本地 commit并 push到 PR #5，
  刷新 source receipt/rehearsal，并在 CI全绿后 merge。

## Exact Scope

- Allowed source file: `packages/editor/tsconfig.json`。
- Exact change: 在 `compilerOptions.paths` 增加
  `"@tellplot/editor": ["./src/index.ts"]`。
- Allowed handoff: local commit、non-force push、PR #5 checks/review、满足门禁后的 merge。
- Forbidden: tag、release workflow dispatch、npm publish/stage、GitHub Release、production promotion、force push、
  admin bypass。

## Validation Contract

- Node 22.20.0 clean-source full release rehearsal。
- Node 24.15.0 full workspace typecheck。
- Prettier、ESLint、`git diff --check`。
- Frozen artifact exact size/file/hash parity。
- Fresh `origin/main`、PR base/head、mergeability与 required CI复核。

## Stop Conditions

- 需要修改第二个 source file。
- artifact、descriptor或workflow hash变化。
- `origin/main`漂移、CI不全绿、存在 blocking review，或 merge需要 bypass/force/conflict resolution。
