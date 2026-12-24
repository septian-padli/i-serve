# RUN 2.1 Worktree and Integration Record

## Starting state and freeze

- Repository: `septian-padli/i-serve`
- Parent branch/worktree: `conversation-production` (existing main worktree)
- Verified starting base (`BASE_SHA`): `ecfe1960613b275b0519f89b5116705d77334f6fccaa80b6db7efe2af254af75`
- Verified prior RUN 2 runtime candidate: `b153f816dde764d85885367bf3474be9d8f53ef6d8386befcda4f1e2826213d8`
- Previous common integration baseline: `25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178`
- No external Git synchronization, push, remote merge or branch deletion was performed.

## Child worktrees and harnesses

Two Orca-created child worktrees started exactly at `BASE_SHA`; the parent worktree was reused for H3/M0 with disjoint read-only review responsibilities. Implementation edits were made centrally by M0 in the parent worktree; H1/H2/H3 performed read-only domain analysis and were never given overlapping write scopes.

| Harness | Worktree / branch | Starting HEAD | Runtime route | Role and outcome |
| --- | --- | --- | --- | --- |
| M0 | parent `conversation-production` | `ecfe1960` | `9router/opg/deepseek-v4.1-flash` | Orchestration, implementation, tests, candidate commits and evidence |
| H1 | `RUN2.1-Browser-QA` / `conv-r21-browser` | `ecfe1960` | `9router/opg/hy4-flash` | Read-only browser result/refresh/authorization review; found no material gap blocking R2.1-01/02 |
| H2 | `RUN2.1-Academic` / `conv-r21-content` | `ecfe1960` | `9router/opg/hy4-flash` | Read-only academic/readiness review; identified scenario readiness bypass and manifest gaps; fixes recorded in review.md |
| H3 | parent worktree (read-only) | `ecfe1960` | `9router/opg/hy4-flash` | Read-only worker recovery/clock review; identified stale-claim clock skew; fixed |

Harness routes were verified from OMP session metadata (`model_change` records with `resolvedModelIsFallback:false`). The H1/H2 child branches have no RUN 2.1 commits and remain preserved at `ecfe1960`; no descendant merge was required or performed. H3 made no parent edits and therefore no parent commit was required. There were no unresolved ownership conflicts.

## Independent reviewer harnesses

Five fresh independent Orca OMP chats used the authorized SubQ route `9router/opg/subq-savant-1.4-free` with `resolvedModelIsFallback:false` in runtime session metadata:

- I1: `c07cb42b-36aa-4b22-99f1-f596e903388a`
- I2: `3f264ac1-e2b5-4375-8b52-a0cba8a81dac`
- I3: `b6f25c9c-af2a-4bfd-84d9-09d43d0e45d4`
- I4: `fc8dc3e6-ed23-425e-b058-813f076c8952`
- I5: `46c4bcc9-d4da-4c2d-a6c5-c550890f6742`

All were read-only: no edits, commits, pushes, network operations or heavy test execution by reviewers. Findings and correction dispositions are recorded in [review.md](review.md).

## Integration commits

| Commit | Purpose |
| --- | --- |
| `0c7e751ffad77c87cdd7fbd0b9c75d1d5252c7114d15d34e6715c009c68feb8a` | Initial RUN 2.1 correction candidate: browser journey, readiness publication checks, primary-source parity, clock/statistics/recovery changes |
| `5868679dd064b063e05d0b34f58b8324e5e174df487daef5a6208f432c499d27` | Independent review corrections: synthetic fallback removal, rubric criteria validation, claim release, speech persistence boundary, worker env isolation, catalog debounce, strengthening tests |
| `1a50136fa7394593cb7091b9f4433aa83661f575455ae9f02db82b6414aece41` | Scheduler manifest/CSV reconciliation for the new browser journey spec |
| `040da74f12cbfef771e1e9ce7d136f7602f610133cc1402c43b121bbc48a43d0` | Browser transition/seed fixture stabilization for full Playwright |
| `1318f1573ac3b1b1714ee8877896e34b7b7c5232f2ccee1fcd6354fc258d20f4` | Cross-tab logout test race stabilization |

Final runtime candidate: `1318f1573ac3b1b1714ee8877896e34b7b7c5232f2ccee1fcd6354fc258d20f4` (runtime application tree same as `5868679`; later commits change tests/fixtures only). Documentation-only commit follows after gate execution and does not alter runtime behavior.

## Safety and cleanup boundaries

- Owner worktree file `.gitignore` and untracked `orca-paste-1797994161988-6025c22a-2d70-43b0-acbc-bf926734bc5b.png` were preserved and never staged.
- No changes were made to `dev-padli`, `caching-refinement`, `test-optimize` or unrelated/foreign worktrees. The foreign `ui-refinement` worktrees were left untouched.
- Disposable local PostgreSQL container/databases were used only for this run; no production or staging DB was accessed.
- All Playwright, worker and build processes were run offline with explicit mock AI, SMTP loopback and disposable isolated database settings.
