# RUN 3.1 Worktrees, Branches and Integration

Base parent: `e9d94b36a9ea74b292b68c92a192f4c9cf2b13570b682dd49c706f3d5945bb28` (`conversation-production`, before Run 3.1).

| Worktree | Branch | Harness | Model | Child commits | Owned contribution |
| --- | --- | --- | --- | --- | --- |
| `i-serve` (WT0) | `conversation-production` | M0 | `9router/fr/deepseek/deepseek-v4.1-flash` (inherited; deviation recorded) | integration + corrections | schema coordination, migration renumbering, scheduler manifest, M02/E2E fixture adaptation, final gates and evidence |
| `i-serve-r31-synthetic` (WT1) | `conv-r31-synthetic` | H1 | `9router/opg/hy4-flash` | `ca7ee6e` | server-owned synthetic provenance table, policy gate, publication carry-forward, migration/backfill, seeds and tests |
| `i-serve-r31-statistics` (WT2) | `conv-r31-statistics` | H2 | `9router/opg/hy4-flash` | `5c9bdad`, `6734ec3`, `38f8c2e`, `e2875a4` | commit-ordered statistics revision, advisory lock serialization, terminal-state matrix, concurrency barrier tests |
| `i-serve-r31-boolean` (WT3) | `conv-r31-boolean` | H3 | `9router/opg/hy4-flash` | `8e011f3` | strict Boolean answer-key normalization, 20-item inventory/parity, malformed/ambiguous fixtures |
| `i-serve-r31-assessment` (WT4) | `conv-r31-assessment` | H4 | `9router/opg/hy4-flash` | `865adf9` | DB-backed P05 concurrency/retry/policy tests and P12 replay/snapshot/contextual tests |
| `i-serve-r31-browser` (WT5) | `conv-r31-browser` | H5 | `9router/opg/hy4-flash` | none | session over-explored without commit; worktree left intact, not integrated |
| `i-serve-r31-browser-rec` (WT5-RECOVERY) | `conv-r31-browser-rec` | H5-RECOVERY | `9router/opg/hy4-flash` | `ae5776a` (committed by M0 recovery from H5R worktree files) | targeted browser result/lecturer/foreign-denial journey (`e2e/run-3-1-browser.spec.ts`, `e2e/support/run-3-1-h5r.ts`) |

## Integration merge commits (on `conversation-production`)

| Order | Merge / commit | Child or scope |
| --- | --- | --- |
| 1 | `8ceec8e` | H3 `conv-r31-boolean` (`--no-ff`) |
| 2 | `8691a87` | H4 `conv-r31-assessment` (`--no-ff`) |
| 3 | `22b9311` | H2 `conv-r31-statistics` (`--no-ff`) |
| 4 | `2bb47c0` | H1 `conv-r31-synthetic` (`--no-ff`; migration collision resolved by renumbering H1 0017 to 0018) |
| 5 | `169469a` | H5-RECOVERY `conv-r31-browser-rec` (`--no-ff`) |
| 6 | `56fe2cf` | M0 integration corrections: core PostgreSQL `sha256` backfill, scheduler classification, P12 env cleanup, M02 seeded AI bundle bindings, H5R helper typecheck/format |
| 7 | `eb38949` | M0: trusted E2E seed provenance registration (including dashboard post-version-bump tuple) |
| 8 | `a499a158b7` | M0: adapt E2E specs/fixtures to explicit sealed AI bundles and trusted provenance (initial full Playwright 3 failures fixed) |
| 9 | `f09689e` | Final H2 test-only commits `38f8c2e` + `e2875a4` merged; conflict in H2 T07 test resolved in favor of H2's barrier-before-advisory-lock version; targeted H2 3 pass |

## Conflict and integration resolutions

- **Migration collision:** H1 and H2 both created `0017_*`. H2's `0017_statistics_ordering_revision.sql` remains 0017; H1's migration became `0018_synthetic_provenance.sql`, journal and snapshot renumbered, and Drizzle schema metadata reconciled.
- **Backfill portability:** H1's backfill used `digest(..., 'sha256')`, which requires `pgcrypto`; PostgreSQL 18 provides core `sha256(bytea)`. Replaced with `encode(sha256(convert_to(..., 'UTF8')), 'hex')`. Verified by fresh migration runs.
- **Scheduler manifest:** H2/H4/Run 3.1 new test files and the H5R e2e spec were classified in `scripts/test/auto-suite.ts`, `scripts/test/e2e-fixtures.ts` and `tests/test-env/scheduler-inventory.test.ts`.
- **M02 API tests:** after trusted provenance replaced title-based synthetic auto-publication, the tests bind a sealed AI bundle with rubric criteria to the draft version before publish and refresh ETag. Shared `createSealedAiBundle` now inserts a rubric criterion before sealing.
- **E2E fixtures:** trusted server-side seeds register provenance for published configurations; dashboard fixture registers the new tuple after its historical unit-version bump. Existing lecturer UI E2E fixtures were updated to bind sealed AI configurations/trusted provenance rather than relying on `[SYNTHETIC]` titles.
- **Child status:** H5 original worktree produced no commit; H5R recovery files were committed on its branch and merged. H1/H5/H5R sessions were not used for further mutation after integration. All historical worktrees are preserved.

## Ancestry verification

`git merge-base --is-ancestor` confirms `8e011f3` (H3), `865adf9` (H4), `e2875a4` (H2 final), `ca7ee6e` (H1) and `ae5776a` (H5R) are ancestors of the final integrated tree after merge `f09689e` (verified during G21; see `gates.csv`).
