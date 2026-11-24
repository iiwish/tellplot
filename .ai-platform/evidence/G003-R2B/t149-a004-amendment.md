# T149-A004 WebKit Focus Contract Recovery Amendment

## Authorization

- Status: Confirmed
- Date: 2026-08-30
- Approval: 用户于 2026-08-30 明确批准 T149-A004 WebKit focus contract 定向恢复。

## Trigger

- PR #5在两组 fresh CI结论为success后按批准合并。
- Merge-triggered main run `33289398532`的 browser/package job失败。
- 唯一失败是 WebKit 18.4 previous-major项目中的
  `comparison focus fallback follows visible responsive surfaces only`；initial与两次retry均在
  `e2e/container-responsive.spec.ts:280`得到 editor `inactive`。
- 同一 case在 pre-merge push/PR runs中已作为 flaky依靠retry通过，证明现有合同不具确定性。

## Characterization

测试 helper先派发 textarea `input`并等待 `requestAnimationFrame`，之后才安装 focused-heading隐藏钩子。
`LiveChartEditor`在 `input`后同时安排320ms自动应用；旧 WebKit在 CI负载下可能先执行自动应用，使目标 config
在钩子安装前完成 render。随后手动应用相同 config不会产生第二次有效 render，因此钩子没有机会执行，heading
保持可见且 focused，最终 editor root为 `inactive`。A004把同一 render钩子前移到 `input`之前，消除自动应用与
钩子安装之间的竞争；没有改变产品源码、focus断言、timeout、retry或 worker配置。

## Proposed Exact Scope

- Allowed source file: `e2e/container-responsive.spec.ts`。
- 保留所有既有 focus fallback断言与最终 `await expect(editor).toBeFocused()`。
- 只让 focused-heading隐藏规则在 config render开始后生效，例如绑定到本次 update产生的 editor height状态，
  确保 editor先 capture focused heading，再使 heading不可聚焦并验证 root fallback。
- 禁止修改 product source、timeout、retry、worker、Playwright config、断言目标或其他测试文件。

## Proposed Git Handoff

- 从 exact merged main `7fdc2dd19df225778a2e38223fbb71702308376d`创建新 `codex/` branch。
- 单文件 Conventional Commit、non-force push、新 PR、fresh push/PR CI。
- 只有 fresh CI无 failed required job且 main未漂移时才 merge；merge后等待 main CI完成。
- 禁止 direct push main、force/admin bypass、tag、release workflow、npm publish与 GitHub Release。

## Validation Contract

- Targeted current WebKit与 WebKit 18.4 previous-major focus case重复运行无 flaky。
- `pnpm format:check`、`pnpm lint`、`git diff --check`。
- Fresh push/PR CI与 post-merge main CI全部成功。
- Frozen artifact、descriptor、workflow与manifest identities保持不变。

## Stop Conditions

- 需要 product source或第二个 source/test file。
- 需要提高 timeout/retry、降低 focus assertion或绕过 WebKit 18.4。
- `origin/main`漂移，或任何 release identity变化。
- 新 PR需要 conflict resolution、force或admin bypass。

## Execution Receipt

- Exact source delta: `e2e/container-responsive.spec.ts`。
- Recovery head: `ca6402f50bd0396af8568954d4f1f1fd7d18352f`；tree
  `ec575b7c8c571bab340337a6c70eab324fa9596e`。
- Current WebKit与 WebKit 18.4 targeted stress均为100/100；current Chromium/Firefox/WebKit为3/3。
- Push CI `33337185651`成功；PR CI `33337187552` attempt 2成功，目标 case在 current、previous与
  previous-major WebKit全部首次通过。
- PR #7以 merge commit `5a26352fc16ce4173d11be0f8ad0c7b947207675`合并；merged main tree与
  recovery tree精确一致。
- Post-merge main CI `33355542311`成功；目标 case在七个 browser项目中继续全部首次通过。
- Frozen artifact、descriptor、workflow与manifest identities不变；public release actions均未执行。
