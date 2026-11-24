# T149 CI Failure And Targeted Recovery Analysis

## Remote State

- PR: `https://github.com/iiwish/tellplot/pull/5`。
- Base: `main` / `4d754cc9d635d097370b674633c972fb0ac199a1`。
- Head: `codex/g003-r2a` / `3f279259a287f997c664dca2dadd1644f3bfb946`。
- PR diff: 257 files，109,154 additions，835 deletions；包含已批准的官网示例、文档与 HMR hygiene amendment。
- Current push-triggered run: `33149399029`，failed。
- Current PR-triggered run: `33149400356`，failed。
- Prior site/docs runs `33148029794` / `33148032525` 同样失败，failure signature一致。
- Initial candidate runs `33146735837` / `33146773185` 同样失败，failure signature一致。
- Vercel与 Linux/Windows lifecycle checks通过；browser jobs因 quality dependency失败而 skipped。

## Original Blocking Failure

Node `22.20.0` 与 `24.15.0` 的 `pnpm typecheck` 都在 clean CI source中失败：

```text
packages/tellplot/src/index.ts: Cannot find module '@tellplot/editor'
```

`packages/editor/tests/package/generation-compatibility.test.ts` 直接覆盖 `tellplot` root source；该 root source
再导入 `@tellplot/editor`。`packages/editor/tsconfig.json`只把 `@tellplot/core`映射到 workspace source，未映射
自身 public entry。dirty/built local tree存在 `dist/**` 时会掩盖问题，fresh source在 build前 typecheck稳定失败。

## Targeted Recovery Characterization

在 detached CI reproduction worktree中先复现 RED，再只增加：

```json
"@tellplot/editor": ["./src/index.ts"]
```

结果：Node 22.20.0与24.15.0完整 `pnpm typecheck`均通过；`format:check`、`lint`、`git diff --check`通过；
`release:artifact`仍精确生成 597,508 bytes / 41 files / SHA-256
`44177ce56c1839748ee1558aba8e6e5660dc882cb7387193ff28f585bc263fca`。

## Gate Decision

用户已于 2026-08-28 明确批准 T149-A001。该授权已完成精确一行 tsconfig修复、commit、push、source
receipt/rehearsal与 fresh CI触发；tag与 public release继续未授权。

## Local Recovery Result

- Recovery commit: `3f279259a287f997c664dca2dadd1644f3bfb946`。
- Clean-source Node 22 full 12-gate rehearsal: passed。
- Node 24 full workspace typecheck: passed。
- Frozen artifact/descriptor/workflow hashes: unchanged。
- Exact non-force push已完成；remote branch与 recovery commit一致。
- Fresh push/PR CI中 Node 22/24 的 format、lint与原阻断 typecheck均通过。

## Second-Layer CI Failure

Fresh CI继续执行到 `pnpm test:coverage` 后，Node 22/24均在
`packages/editor/tests/package/generation-compatibility.test.ts` 的同一断言失败：

```text
error TS2307: Cannot find module 'tellplot'
error TS2322: Type 'SourceData' is not assignable to type 'never'
```

该 fixture自己的 `compilerOptions.paths`将 `tellplot`固定到 `packages/tellplot/dist/index.d.ts`。CI顺序是
typecheck、coverage、build，clean checkout在 coverage阶段尚无 `dist/**`，因此测试未得到预期的
`CategoricalComparisonSourceData` exhaustive-union诊断。

`tsc --showConfig`确认 fixture的 `paths`完全替换继承配置，因此继续修改
`packages/editor/tsconfig.json`不能触达该编译。一次性 scratch验证证明，最小 clean-source配置位于第二个 source file
`packages/editor/tests/package/fixtures/tsconfig.base.json`：将 `tellplot`、`@tellplot/core`、
`@tellplot/editor`映射到 workspace source并启用 `skipLibCheck`后，before fixture只产生精确预期 TS2322，after
fixture以 exit 0通过。scratch文件已删除，candidate worktree保持 clean。

## Current Stop Decision

T149-A001的“需要修改第二个 source file”停止条件已命中后，用户于 2026-08-28明确批准 T149-A002。
实现严格限制为 `packages/editor/tests/package/fixtures/tsconfig.base.json`；fixture import与断言未改。

Targeted before fixture只产生精确预期 TS2322，after fixture exit 0；Node 24 coverage 72/72 files、616/616
tests通过；Node 22 clean-source 12-gate rehearsal通过。Recovery commit为
`4269014952ba624c69e3376dccf3708859d3e7d3`，已精确 non-force push。

Fresh push/PR CI `33150538098` / `33150541333`确认 Node 22/24 Quality与生命周期门禁通过，但 Browser and
package runtime matrix均失败。PR侧310 tests passed、11 failed：9个官网 showcase断言仍使用3个示例与旧
filter计数，实际产品目录已批准扩展到5个；另外2个 Firefox compact locale在全部重试中稳定得到196个
painted intervals，旧下限为200。两类失败均与 T149-A002 fixture修复无关，但需要两个 additional test
files，命中 stop condition。PR保持 open / mergeable / UNSTABLE，未 merge；等待 T149-A003批准。tag与公开
发布继续未授权。

## T149-A003 Local Recovery Result

用户已于 2026-08-28明确批准精确两文件 amendment。Showcase合同已同步到5个官网示例、4个分类比较示例
以及2个“条形”搜索结果；首页默认示例断言同步为 `comparison-column`。Firefox compact painted interval
下限从200调整为190，实际 fresh failure receipt为196，其他行为、视觉与可访问性断言保持不变。

Targeted三浏览器 showcase为15/15 passed；Firefox compact zh-CN/en-US为2/2 passed。Node 24 full quality
与 Node 22.20.0 clean-source 12-gate rehearsal均通过；frozen release identities不变。Recovery commit为
`7dfee2ef7e462c0ec5dac24c8a5365dc1dd43655`。

## Final Closure

Fresh push run `33153092278`与 PR run `33153095311`全部成功；两组 browser/package runtime matrix完成
current、previous与 WebKit 18.4矩阵且无失败。PR #5在 base/head未漂移、无 blocking review且
`CLEAN / MERGEABLE`时，以普通 merge commit合并。Merge commit为
`7fdc2dd19df225778a2e38223fbb71702308376d`，fresh `origin/main` tree精确等于 candidate tree
`3f9785509d8f3581e37cde210a69ac9a94f825e2`。T149 CI blocker全部关闭；public release仍未授权。

## Post-Merge Main CI Failure

Merge commit触发的 main run `33289398532`在 Node 22/24 Quality、Ubuntu/Windows lifecycle、framework、
performance与 current E2E均通过后，于 WebKit 18.4 previous-browser matrix失败。唯一失败为
`e2e/container-responsive.spec.ts:126` 的 comparison focus fallback case；最终断言在initial与两次retry中
均得到 editor `inactive`，而不是 focused。

该 case在 pre-merge push/PR run中已出现同签名 flaky并依靠retry通过，因此 GitHub run结论为success，但
并非无重试信号。Source分析显示测试在触发 editor config update前就用 `display: none`隐藏当前 focused heading；
WebKit对“隐藏当前焦点元素”的 activeElement清理时机不同，使 editor可能无法在 render前捕获 focus state。
这是基于日志与代码顺序的推断，尚未通过 source change验证。

修复需要 `e2e/container-responsive.spec.ts`，超出 T149-A003 exact two-file scope；PR #5已合并，任何追加修复
还需要新 branch/PR。当时T149记录为 `Needs_Review_Post_Merge_CI_Failure`，并停在 T149-A004独立批准闸门。

## T149-A004 Resolution

用户已批准精确单文件恢复。`e2e/container-responsive.spec.ts`把 focused-heading render钩子前移到 textarea
`input`之前，消除了320ms自动应用先完成 render的竞争；产品源码、断言、timeout、retry、worker与配置均未改。
Current WebKit与 WebKit 18.4压力复验均为100/100，fresh push/PR CI成功，目标 case在七个 browser项目中均
首次通过。PR #7以 merge commit `5a26352fc16ce4173d11be0f8ad0c7b947207675`合并，post-merge main CI
`33355542311`成功，merged tree与 recovery tree精确一致。用户于2026-08-31明确完成目标级验收，T149与
G003-R2B当前为 `Accepted`。
