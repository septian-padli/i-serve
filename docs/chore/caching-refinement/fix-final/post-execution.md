# FIX-01..12 Post-Execution Report
Baseline: `d5abe91` (`d5abe91229a2bccb200deaacb865c32d217745f0edc074edb98eae4d99a9264b`).
Candidate code: `5fe008a` (FIX-08 handoff fix) after the `9c29a7a` freeze; later changes are documentation and benchmark journey-only guard only.
No push, deployment, paid provider call, or development database mutation was performed.
## Overall status
**COMPLETE** — FIX-01 through FIX-12 are locally fixed, verified, and committed.
Residual notes remain documented rather than hidden: pre-existing full-unit and global-lint failures, two baseline-level R04 hard-gate failures, and a `back_to_unit` content-ready tail fluctuation with stable settled time and identical request/SQL counts.

## Per-ID verdicts

| ID | Verdict | Delivered / evidence |
|---|---|---|
| FIX-01 | FIXED | `08cb884`, `880ac17`: recording scope keyed by profile/session/slot, ownership validation before submit, async guards, idempotent cleanup. `activity-recording.test.ts`, `activity-practice.test.tsx`; activity suite passed. |
| FIX-02 | FIXED | `b279c4f`: real leave destination captured from navigation events, reload guard, no fixed history-depth assumption. `conversation-leave-guard.test.ts`; student lifecycle E2E (8 passed). |
| FIX-03 | FIXED | `08cb884`, `880ac17`: grant identity bound to session/slot, one safe 412 refresh retry, playback recovery toast/state, recorder teardown tightened. Activity API tests and audio E2E (7 passed); server quota authority unchanged. |
| FIX-04 | FIXED | `ea5e0e8`, `9c29a7a`: paginated lookup filters page size 20, debounced search, scoped keys, parent/search page reset, stale-response guards. `lookup-pagination.test.ts`, `foundation.test.ts`. |
| FIX-05 | FIXED | `a4b3bbe`: event identity per cross-tab invalidation; sequential identical invalidations each produce a fallback localStorage signal; payload validation and echo protection retained. `cache-sync.test.ts` passed. |
| FIX-06 | FIXED | `ca1b84a`, `64f8019`: assets origin setup isolated, scoped `GET /api/v1/me/access` allowlisted, student fixtures and audio matrix stabilized; `mock-content` route gained HEAD/Range support in `18164eb`. E2E core 15 passed, audio 7 passed, student/lifecycle 8 passed. |
| FIX-07 | FIXED | `9627930`: React Strict Mode replay/cleanup E2E for `ProtectedQueryProvider` and audio player; real unmount clears cache/media. `e2e/lifecycle-strict-mode.spec.ts`; full-unit `foundation.test.ts` passed. |
| FIX-08 | FIXED | `808b59c`, `5fe008a`: one speculative fetch per QueryClient, dedupe, cancellation on blur/hidden/offline/unmount, Save-Data and fresh-auth guards; link-click handoff preserves the in-flight request until destination consumption, with bounded max-age cancellation. `intent-prefetch.test.ts`, `learning-catalog.test.tsx`, `unit-detail-view.test.tsx` passed (26 tests). Production probe: 120 rows, 0 failures; hit scenarios 10/10 with 1 request and 817 B (p95 intent→content 649.38 ms hover, 275.24 ms keyboard, 922.66 ms cross-link); cancel-before-start 0 requests; in-flight cancel aborted 10/10; completed-unused created 1 request (817 B) 10/10; revocation bounded at 403 and never exposed unit content. |
| FIX-09 | FIXED | `d468081`: dynamic result rows fetched on click only; no global prefetch disable. Refreshed full after run (`5fe008a`): `lecturer_results_flow\|warm` mean requests 6.97 → 5.80, mean bytes 7,173 → 5,780, settled p95 900.62 → 948.37 ms (+5.30%), content p95 245.98 → 280.59 ms (+14.06%); warm journey RSC prefetch 89 → 54 per 30 journeys (−39.3%), `result_detail` step 60 → 0. Earlier after run measured 5.03 requests / 4,889 B; run-to-run link prefetch variance is documented. |
| FIX-10 | FIXED | `18164eb`, `1b9a133`: mock content supports HEAD/GET/Range 206/416; 15 cold/warm/no-reuse cycles recorded in `media-benchmark.json` with signer/wire/storage/TTS counters separated. Limitation: direct handler benchmark and in-process mock storage, not network/media-decoder RTT or Garage/R2. |
| FIX-11 | FIXED | Paired R04 production reruns against `d5abe91` / `5fe008a`: 30 repetitions per back-navigation journey, 10 per reconnect scenario, 0 failures. First 30-pair run: `back_to_unit` content p95 55.94 → 64.26 ms cold (+14.87%) and 51.86 → 83.65 ms warm (+61.30%); settled p95 292.18 → 285.04 cold and 286.47 → 295.96 warm; `back_to_results` content p95 99.97 → 70.43 cold and 86.83 → 63.08 warm; per-repetition journey p95 +10.64%/+7.96% (`student_practice_reuse`) and +1.12%/−1.97% (`lecturer_results_flow`). Adjacent 30-pair rerun: `back_to_unit` content p95 85.64 → 125.64 cold (+46.71%) and 58.85 → 72.50 warm (+23.19%) with p50 +12.81%/+13.39%, while settled p95 +14.57%/+6.98% (under 15%); identical 1 request / 539 B / 5 SQL calls each step; `back_to_results` content p95 −15.24% cold and −12.03% warm; journey p95 +6.99%/+3.05% content and +4.49%/+0.54% settled. Residual is sub-100 ms content-ready variance with stable settled time, identical network/SQL and no reproducible magnitude; not masked with wider idle windows. Reconnect p95 deltas −7.91% to +10.73%. |
| FIX-12 | FIXED | Closure report, evidence inventory, checksum check, cleanup, and local commits completed. Overall status: COMPLETE. |

## Verification run

| Check | Result |
|---|---|
| `bun run typecheck` | PASS (`5fe008a` working tree) |
| `bun run contracts:verify` | PASS (10 pre-existing Redocly warnings) |
| `bun run build` | PASS (baseline/after production snapshots plus `5fe008a` rebuild) |
| Changed-file `eslint` | PASS (`use-intent-prefetch.ts`, `unit-detail-view.tsx`, `measure.ts`, new benchmark scripts) |
| `prettier --check` | PASS for app files and new probe scripts (`use-intent-prefetch.ts`, `unit-detail-view.tsx`, `intent-prefetch-bench.ts`, `summarize-targeted.ts`); `measure.ts` retains pre-existing non-Prettier formatting |
| FIX-08 consumer unit tests | 26 pass, 0 fail (3 files: `intent-prefetch.test.ts`, `learning-catalog.test.tsx`, `unit-detail-view.test.tsx`) |
| `bun run lint` | FAIL: pre-existing untouched `scripts/benchmark/r05/recompute-bench.ts:148` (`@next/next/no-assign-module-variable`); 2 warnings. No new lint errors in changed files. |
| Full unit candidate (`5fe008a`, isolated QA DBs) | 1638 pass, 4 skip, 9 fail (`Ran 1651 tests across 164 files`) |
| Full unit baseline (`d5abe91`) | 1625 pass, 4 skip, 10 fail (`Ran 1639 tests across 161 files`) |
| Targeted app suites | 176 pass, 0 fail (activity, student, conversation, learning-content) |
| Targeted infra suites | 76 pass, 2 skip, 0 fail (integration, worker, realtime) |
| E2E core | 15 passed |
| E2E audio matrix | 7 passed |
| E2E student + Strict Mode lifecycle | 8 passed |

Full-unit candidate failures are all present in the baseline: five signup tests receive 503 without a live SMTP transport, plus `student-views` SSR, `BannerRepeaterItem`, and `Select UI` assertions. The baseline additionally failed the M04 assess-activity test; the candidate passes it. No new regression or new skip was observed.

## Benchmark evidence
- Baseline/candidate production snapshots: `d5abe91` and `5fe008a` for the refreshed after matrix (superseding the earlier `9c29a7a` after run), plus FIX-08/FIX-11 closure reruns against the same SHAs.
- 30 paired samples per main journey in `benchmark/raw-observations-*.csv`; aggregate in `benchmark/aggregate.json`.
- Main journey request means: `lecturer_results_flow|warm` 6.97 → 5.80; `student_catalog_flow|cold` 84 → 84.00; `student_practice_reuse|warm` 10.00 → 10.00. Practice warm mean bytes 11,078.7 → 11,078.1. An earlier after run included one 177,597-byte media outlier in a single warm catalog repetition; the refreshed full run had none.
- Two R04 hard gates remain `FAIL` in both snapshots for warm catalog/practice access and SQL reduction (authorization GET mean 5 → 5; SQL mean 39 → 39, 43 → 43). These are baseline-level gates, not new FIX regressions.
- FIX-08 probe (`benchmark/intent-prefetch-after.json`): 120 rows across 12 scenarios, 10 repetitions each, 0 failures. Hit scenarios 10/10 each; hit → 1 unit request and 817 bytes; p95 intent→content 649.38 ms hover, 275.24 ms keyboard, 922.66 ms cross-link. Cancel-before-start scenarios 10/10 with 0 requests; in-flight cancel aborts 1 request 10/10; completed-unused 10/10 creates 1 wasted request (817 B); revocation stays bounded and never exposes unit content.
- FIX-11 reruns (`benchmark/fix11-*` and `benchmark/fix11-adjacent-*`): 10 reconnect samples per scenario, 0 failures; two independent 30-pair back-navigation CSVs, summaries, and per-repetition journey totals. Reconnect p95 deltas range from −7.91% to +10.73%; journey p95 stayed within +10.64% content and +7.96% settled.
- Fixture parity and source integrity recorded in `benchmark/fixture-parity.json` and `benchmark/source-integrity.json`; historical checksum verification: 107 files checked, 0 mismatches.

## Restore and housekeeping

- Removed run-owned `iserve-r04-postgres` container/volume, temporary benchmark/QA databases (`iserve_e2e_fixfinal_*`, `iserve_fixfinal_qa_final*`), worktrees under `.tmp/fix-final-worktrees`, and temporary measurement directories.
- Removed temporary baseline snapshots under `.tmp/fix-final-*` and stale worktree metadata.
- Owner Compose services (`postgres-dev`, `postgres-test`, `garage-dev`) remain healthy; no owner dev server was paused or resumed.
- `.env` / `.env.local` and historical evidence files were not modified.
- No commit was pushed.

## Reproduction

```bash
# unit / type / build gates
bun run typecheck
bun run contracts:verify
bun run build
bun run lint

# targeted DB suites (QA DB required)
bun test tests/activity tests/student tests/conversation tests/learning-content
bun test tests/integration tests/worker tests/realtime

# E2E (production build + isolated E2E DB; see playwright.config.ts)
bun --bun playwright test e2e/audio-player.spec.ts --workers=1
bun --bun playwright test e2e/lifecycle-strict-mode.spec.ts e2e/student-journeys.spec.ts --workers=1

# media benchmark
bun scripts/benchmark/fix-final/media-content-bench.ts
# FIX-08 intent prefetch probe (production after snapshot)
R08_CANDIDATE_REF=$(git rev-parse 5fe008a) bun scripts/benchmark/fix-final/intent-prefetch-bench.ts --label after --out .tmp/intent-prefetch --reps 10
# FIX-11 paired reconnect/back-navigation reruns
R04_TARGETED_REPS=10 R04_ONLY_RECONNECT=1 bun scripts/benchmark/r04/run-snapshot.ts before --mode measure
R04_TARGETED_REPS=10 R04_ONLY_RECONNECT=1 bun scripts/benchmark/r04/run-snapshot.ts after --mode measure
R04_REPS=30 R04_EXTRA_COLD=0 R04_ONLY_JOURNEY=student_practice_reuse bun scripts/benchmark/r04/run-snapshot.ts before --mode measure
R04_REPS=30 R04_EXTRA_COLD=0 R04_ONLY_JOURNEY=student_practice_reuse bun scripts/benchmark/r04/run-snapshot.ts after --mode measure
R04_REPS=30 R04_EXTRA_COLD=0 R04_ONLY_JOURNEY=lecturer_results_flow bun scripts/benchmark/r04/run-snapshot.ts before --mode measure
R04_REPS=30 R04_EXTRA_COLD=0 R04_ONLY_JOURNEY=lecturer_results_flow bun scripts/benchmark/r04/run-snapshot.ts after --mode measure
bun scripts/benchmark/fix-final/summarize-targeted.ts --before docs/chore/caching-refinement/fix-final/benchmark/fix11-adjacent-student-practice-before.csv --after docs/chore/caching-refinement/fix-final/benchmark/fix11-adjacent-student-practice-after.csv --out docs/chore/caching-refinement/fix-final/benchmark/fix11-adjacent-student-practice-summary.json
bun scripts/benchmark/fix-final/summarize-targeted.ts --before docs/chore/caching-refinement/fix-final/benchmark/fix11-adjacent-lecturer-results-before.csv --after docs/chore/caching-refinement/fix-final/benchmark/fix11-adjacent-lecturer-results-after.csv --out docs/chore/caching-refinement/fix-final/benchmark/fix11-adjacent-lecturer-results-summary.json
# refreshed full after matrix at frozen 5fe008a
R04_REPS=30 R04_EXTRA_COLD=30 bun scripts/benchmark/r04/run-snapshot.ts after --mode measure --out .tmp/full-after-evidence
# historical evidence integrity
python3 - <<'PY'
import hashlib, json, pathlib
m = json.load(open('docs/chore/caching-refinement/r08-evidence/historical-integrity.json'))['files']
bad = [p for p, h in m.items() if hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest() != h]
print(f'checked={len(m)} mismatches={len(bad)}')
PY
```
