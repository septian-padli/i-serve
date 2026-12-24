# Run 5 Worktree, Branch and Integration Provenance

## Baseline and parent

- Actual initial parent branch: `conversation-resilience` (dedicated Run 5 branch; not `conversation-production`, `dev-padli`, `main`, or another existing branch).
- Initial parent HEAD: `423cbc48931e1beb1d9b0e83d1fcf172bc3ce2cdea415e86dd94539a5f2e22ea`.
- `conversation-production` reference at start: `423cbc48931e1beb1d9b0e83d1fcf172bc3ce2cdea415e86dd94539a5f2e22ea` (same baseline).
- Local `dev-padli` reference inspected read-only: `ec702acc8c0936d5072e74e6b365e33ccc1ae39a87da22c98e9402b65b42b34e`.
- The branch name `operational-readiness` was not present/active; the owner-prepared `conversation-resilience` worktree was used and recorded unchanged.
- No push, fetch, pull, rebase, force reset, deployment or remote branch mutation was performed.

## Worktrees and child branches

| ID | Worktree | Branch | Child commit | Merge commit (into parent) | Contribution |
| --- | --- | --- | --- | --- | --- |
| WT0 | `/Users/septianpadli/orca/workspaces/i-serve/Conversation-Resilience` | `conversation-resilience` | final runtime `b7ea66514b3722a0a187e5a84b4edff4b9ace3f7983c58910661639164ff1ed8` | n/a | Orchestration, integration, review fixes, gates, evidence |
| WT1 | `/Users/septianpadli/orca/workspaces/i-serve/Run5-Media` | `ops-r5-media` | `a16a0bd5b118c59823f6b64f2a0d44c26b18d14b0b83e2db9a33b899c303e83a` | `1e2d53fcb7c2913f761a2d0880ea1f43a4b301fd82fab30668ab1b6f21eac615` | P09 audio inventory/hash/WAV/cache tooling + tests; P19 standalone emulated browser matrix + physical checklist |
| WT2 | `/Users/septianpadli/orca/workspaces/i-serve/Run5-Resilience` | `ops-r5-resilience` | `46960a972aadc0f00417192d011858d78343e1424e7236706abcc526e8716542` | `6c1d2d8278f833d7d86870fb73f27379f64f7bc6fc509ca30b2b83c6f0509479` | P13 realtime client playback/idle/mic recovery hardening + unit/gateway regression tests |
| WT3 | `/Users/septianpadli/orca/workspaces/i-serve/Run5-Auth` | `ops-r5-auth` | `0ea3b2f8078007cfb9c1c1a11ddc5bc8fb56acc301720a2a2899e9fd02f2c0ab` | `e4daee7ed7208975cd1897419bb8c2870b061b07f52ac9cf2f0ead7577075d74` | P18 offline auth lifecycle test suite and evidence |
| WT4 | `/Users/septianpadli/orca/workspaces/i-serve/Run5-Recovery` | `ops-r5-recovery` | `a20dc367030762ac0a83b70305abe06f53ddc6fdef5a87510d90f1cf7bb5a2ac` | `18a64aeabb30d670bc10c538d4e1eb8add21c98c062f0bc301fab9baa0d800e2` | P20 disposable backup/restore drill + P21 operational diagnostics tests and docs |
| WT5 | `/Users/septianpadli/orca/workspaces/i-serve/Run5-UX` | `ops-r5-ux` | `127cc0897133890f5b9e8766eb4ffc89df2b995728c2033b02cb4fae32cddf73` | `cbe0fbe39fbddf438ccf849d22b439179ded2b669472d5cf00d65a3620bdde37` | P22 localization/adoption, Dialog/Sheet/ErrorState locale support, always-mounted C09 status region + rendered tests |

## Integration corrections and fix commits (parent)

1. `73aff06d13501a6b114279913bf1e74f80427ef33269a17ac5f4865dd890c985` — fixed independent review findings I1/I2/I3: pinned browser engines and real Range assertion; playback idle re-arm and bounded mic retry/cancel; scheduler manifest classification; localized Dialog/Sheet/ErrorState and always-mounted C09 component; drill safety/sanitization; auth log/cooldown test integrity; ADR-109 and evidence updates.
2. `52098453bf0ae667025337c22bf52684277160dfbd561f8f876a7c2582e431d0` — closed residual re-review findings: removed dead connection-epoch getter, captured stdout in auth log hygiene, wrapped drill CLI failures in a sanitized report, aligned resilience/UX docs.
3. `0a02de476e7cd77c08d67a5deb2b20183537bbf45e319496b21b172e48ad2cac` — made the auth availability test independent of ambient fake Google fixtures (clears/restores `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` locally).
4. `b7ea66514b3722a0a187e5a84b4edff4b9ace3f7983c58910661639164ff1ed8` — moved the self-contained cross-engine device matrix to `scripts/verification/run-5-device-compat.pw.ts` with its standalone config so the managed Playwright worker does not launch nested engines; reconciled scheduler inventory (248 manifest entries).

## Ancestry verification (G21)

- All five child branch heads are ancestors of parent HEAD (verified with `git merge-base --is-ancestor`).
- All child worktrees remained clean at their branch head; no child worktree was deleted.
- Integration merges used `git merge --no-ff` only from designated Run 5 child branches into `conversation-resilience`.
- No merge from/to `conversation-production`, `dev-padli`, `caching-refinement`, `ui-refinement`, `main` or other branches.
- No rebase, force reset or history rewrite was performed.
