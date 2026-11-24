# T149-A002 Generation Fixture Clean-Source Recovery Amendment

## Authorization

- Status: Confirmed
- Date: 2026-08-28
- Approval: 用户于 2026-08-28 明确批准按本 amendment执行单文件修改、追加 commit/push，并在 fresh CI
  全绿后 merge。

## Exact Scope

- Allowed source file: `packages/editor/tests/package/fixtures/tsconfig.base.json`。
- Exact change: 保持 fixture从公共 `tellplot` specifier读取类型；将该 specifier解析到 TellPlot公开的
  `src/core.ts` source façade，将 `@tellplot/core`与 `@tellplot/editor`解析到 clean workspace source，并为
  外部 AntV declarations启用 `skipLibCheck`。
- Allowed handoff: targeted RED/GREEN、完整 local rehearsal、local commit、non-force push到 PR #5、fresh CI、
  满足全部门禁后的 merge。
- Forbidden: 其他 source/test/workflow变更、force push、admin bypass、tag、release workflow dispatch、npm
  publish/stage、GitHub Release、production promotion。

## Validation Contract

- Before fixture只产生精确预期的
  `Type 'CategoricalComparisonSourceData' is not assignable to type 'never'`。
- After fixture exit 0。
- Node 22.20.0 与 24.15.0 full quality/release rehearsal。
- Prettier、ESLint、`git diff --check`。
- Frozen artifact、descriptor、workflow与artifact manifest hash保持不变。
- Fresh `origin/main`、PR base/head、mergeability与 required CI复核。

## Stop Conditions

- 需要修改第二个 additional source file或测试断言语义。
- artifact、descriptor、workflow或manifest hash变化。
- `origin/main`漂移、CI不全绿、存在 blocking review，或 merge需要 bypass/force/conflict resolution。

## Execution Note

初始 source-root解析语义正确，但在四 worker coverage竞争下超过既有 15 秒测试时限。保持同一获批文件和
fixture import/断言不变，`tellplot`改由公开 `src/core.ts` source façade提供 `SourceData`，避免无关 editor/G2
value graph进入 exhaustive-union子编译。Node 24 coverage与 Node 22 clean-source rehearsal均证明该配置在现有
时限内稳定通过。
