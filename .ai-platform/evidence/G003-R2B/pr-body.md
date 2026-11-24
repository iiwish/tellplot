## Summary

- add the approved schema 3.0.0 dense 2-4 series categorical comparison contract
- render grouped bar and column comparisons with category-only editing, synchronized export, accessibility and host adapters
- surface actual-vs-budget column/bar examples across the homepage, examples gallery, website guide and getting-started documentation
- move the repository-owned current release pipeline to the reproducible `tellplot@2.0.0` candidate while preserving 1.0 lineage

## Breaking Contract

This is the approved `tellplot@2.0.0` public contract. Schema 3.0.0 comparison data is new; schema 1.0.0 and 2.0.0 runtime and persistence compatibility remain covered.

## Validation

- full local release matrix: passed
- unit/coverage: 72 files, 613 tests; statements 90.29%, branches 84.38%, functions 91.13%, lines 90.40%
- current browser 321/321; accessibility 48/48; previous Playwright 321/321; previous-major WebKit 107/107
- comparison focused Chromium/Firefox/WebKit 111/111 plus accessibility semantics 3/3
- package/framework/security/architecture/audit/rehearsal gates: passed
- website unit: 8 files / 30 tests; playground typecheck and production build; documentation code: passed
- responsive visual QA: homepage, examples and docs passed at 1440x1000 and 390x844
- frozen artifact: 597,508 bytes, 41 files, SHA-256 `44177ce56c1839748ee1558aba8e6e5660dc882cb7387193ff28f585bc263fca`

## Current CI Gate

The PR remains unmerged. Fresh Node 22/24 quality jobs currently stop at the known clean-source
`@tellplot/editor` typecheck path; the targeted one-line recovery is locally characterized but is not included without its
separate approval.

## Review Boundary

This PR performs Git handoff only. It does not create or push `v2.0.0`, dispatch the release workflow, publish to npm, create a GitHub Release, or promote production state.
