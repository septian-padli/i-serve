# Targeted Verification

Diagnostic-only validation of the conclusion and tooling. Full G01–G19 regression and final
acceptance were not rerun, per scope.

## Environment and identity

- Git start HEAD `48c9100` = `origin/caching-refinement`; clean worktree before edits.
- Worktrees at B and C installed with `bun install --frozen-lockfile`; production builds once per
  snapshot (`build-snapshot.ts`), both reported `test:artifacts: 8 check(s) passed`.
- Dedicated Postgres container recreated for this run; before DB seeded, after DB cloned from
  before; `verify-fixtures.ts` returned `identical: true` (21 tables).
- `R08_EVIDENCE_DIR` pointed outside the tracked repo; accidental fixture-manifest/parity
  writes were restored to committed versions.

## Smoke and measurement validation

- `R04_ONLY_JOURNEY=student_catalog_flow R04_REPS=1` on both snapshots: 10 rows each, all `ok`.
- Primary counterbalanced campaign: 8 blocks × 12 reps, 480 warm+cold rows per snapshot,
  0 failed rows; request/SQL counts identical between arms.
- Practice negative control: 4 blocks × 8 reps, 0 failed rows.
- Trace runner: 8 reps per snapshot, 40 step rows each, completed without harness errors;
  trace artifacts kept private.

## Code checks (run after last edit to repo)

Executed after all repository edits (temporary R04 worktrees removed first so lint/typecheck saw
only repository sources):
- `bun --config=bunfig.fast.toml --no-env-file test scripts/benchmark/r04/balanced-diagnostic.test.ts`
  — PASS: 2 tests, 5 expects, 0 fail (169 ms).
- `bunx eslint scripts/benchmark/r04/balanced-diagnostic.ts scripts/benchmark/r04/balanced-diagnostic.test.ts`
  — PASS: 0 errors/warnings.
- `bunx prettier --check` on the two new scripts — PASS.
- `bun run typecheck` — PASS (exit 0; no output).
- `bun run lint` — PASS (exit 0; 2 pre-existing warnings in `scripts/benchmark/r06/media-reuse-bench.ts`
  and `src/features/student/activity-practice.tsx`, unchanged).
- Production builds `build-snapshot.ts before|after` — both exit 0; each ran
  `test:artifacts: 8 check(s) passed`.
- `verify-fixtures.ts` — `identical: true`, 21 tables, 0 diffs.
- No full G01–G19 regression or final acceptance campaign was run in this investigation.

## Security/correctness preservation

- No production source change; authorization GET count per warm step remained 1, SQL 7.8/step,
  failed rows 0; all rows status `ok`.
- Candidate C already carries the cross-tab sync, 400 classification and denied-page hardening
  from `8cdceb2`; nothing was reverted or weakened.
- No stale/unauthorized content exposure was introduced (no cache/validation changes).
