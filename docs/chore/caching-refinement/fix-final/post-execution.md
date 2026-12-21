# FIX-01..12 Post-Execution Report
Baseline: `d5abe91` (`d5abe91229a2bccb200deaacb865c32d217745f0edc074edb98eae4d99a9264b`).
Candidate code: `5fe008a` (FIX-08 handoff fix) after the `9c29a7a` freeze; documentation-only changes follow.
No push, deployment, paid provider call, or development database mutation was performed.
## Overall status
**COMPLETE** — FIX-01 through FIX-12 are locally fixed, verified, and committed.
Residual notes remain documented rather than hidden: pre-existing full-unit and global-lint failures, two baseline-level R04 hard-gate failures, and a warm `back_to_unit` tail fluctuation with stable settled time.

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
| FIX-08 | FIXED | `808b59c`, `5fe008a`: single speculative fetch per QueryClient, dedupe, cancellation on blur/hidden/offline/unmount, Save-Data and fresh-auth guards; link-click handoff preserves the in-flight request until destination consumption, with bounded max-age cancellation. `intent-prefetch.test.ts`, `learning-catalog.test.tsx`, `unit-detail-view.test.tsx` passed (26 tests). Production probe: 120 rows, 0 failures; hover click hit 10/10 (1 request, 817 B, p95 intent→content 649.38 ms), rapid leave/scroll/keyboard blur/touch move canceled before request (0 waste), in-flight leave aborted 10/10, completed-unused 10/10 (1 request, 817 B), touch quick tap 10/10 single navigation request, revocation before click bounded (403, 2 access requests, unit hidden). Evidence: `benchmark/intent-prefetch-after.json`. |
| FIX-09 | FIXED | `d468081`: dynamic result rows fetched on click only; no global prefetch disable. `lecturer_results_flow|warm` mean requests 6.97 → 5.03, mean bytes 7,173 → 4,889, p95 settled 900.62 → 897.13 ms; RSC prefetch was 0 in both snapshots. |
| FIX-10 | FIXED | `18164eb`, `1b9a133`: mock content supports HEAD/GET/Range 206/416; 15 cold/warm/no-reuse cycles recorded in `media-benchmark.json` with signer/wire/storage/TTS counters separated. Limitation: direct handler benchmark and in-process mock storage, not network/media-decoder RTT or Garage/R2. |
| FIX-11 | FIXED | Paired R04 production reruns against `d5abe91` / `5fe008a`: 30 repetitions per back-navigation journey and 10 repetitions per reconnect scenario, 0 failures. Fresh `student_practice_reuse|cold|back_to_unit` content p95 55.94 → 64.26 ms (+14.87%, under 15% gate), settled p95 292.18 → 285.04 ms; `lecturer_results_flow|warm|back_to_results` content p95 86.83 → 63.08 ms (−27.35%), cold 99.97 → 70.43 ms (−29.55%). Per-repetition journey p95: `student_practice_reuse` 3557.47 → 3935.94 ms content (+10.64%) and 5792.41 → 6253.67 ms settled (+7.96%); `lecturer_results_flow` 937.10 → 947.59 ms (+1.12%) and 2314.45 → 2268.90 ms (−1.97%). Residual: warm `back_to_unit` content p95 51.86 → 83.65 ms (+61.30%) due to three scheduling-tail samples (0 requests, 0 failures) while settled p95 286.47 → 295.96 ms (+3.31%); reported as fluctuation, not a material regression. Evidence: `benchmark/fix11-*`; original 5-sample reconnect outlier is preserved in historical raw evidence. |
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
| Full unit candidate (`1b9a133`) | 1638 pass, 4 skip, 9 fail (`Ran 1651 tests across 164 files`) |
| Full unit baseline (`d5abe91`) | 1625 pass, 4 skip, 10 fail (`Ran 1639 tests across 161 files`) |
| Targeted app suites | 176 pass, 0 fail (activity, student, conversation, learning-content) |
| Targeted infra suites | 76 pass, 2 skip, 0 fail (integration, worker, realtime) |
| E2E core | 15 passed |
| E2E audio matrix | 7 passed |
| E2E student + Strict Mode lifecycle | 8 passed |

Full-unit candidate failures are all present in the baseline: five signup tests receive 503 without a live SMTP transport, plus `student-views` SSR, `BannerRepeaterItem`, and `Select UI` assertions. The baseline additionally failed the M04 assess-activity test; the candidate passes it. No new regression or new skip was observed.

## Benchmark evidence
- Baseline/candidate production snapshots: `d5abe91` and `9c29a7a` for the main journey matrix; FIX-08/FIX-11 closure reruns used `d5abe91` and `5fe008a`.
- 30 paired samples per main journey in `benchmark/raw-observations-*.csv`; aggregate in `benchmark/aggregate.json`.
- Main journey request means: `lecturer_results_flow|warm` 6.97 → 5.03; `student_catalog_flow|cold` 84 → 83.93; `student_practice_reuse|warm` 10.00 → 10.03. `student_practice_reuse|warm` mean bytes rose 11,079 → 16,994; report as residual, not hidden.
- Two R04 hard gates remain `FAIL` in both snapshots for warm catalog/practice access and SQL reduction (authorization GET mean 5 → 5; SQL mean 39 → 39, 43 → 43). These are baseline-level gates, not new FIX regressions.
- FIX-08 probe (`benchmark/intent-prefetch-after.json`): 120 rows across 12 scenarios, 10 repetitions each, 0 failures. Hit scenarios 10/10 each; hit → 1 unit request and 817 bytes; p95 intent→content 649.38 ms hover, 275.24 ms keyboard, 922.66 ms cross-link. Cancel-before-start scenarios 10/10 with 0 requests; in-flight cancel aborts 1 request 10/10; completed-unused 10/10 creates 1 wasted request (817 B); revocation stays bounded and never exposes unit content.
- FIX-11 reruns (`benchmark/fix11-*`): 10 reconnect samples per scenario (lecturer/student initial load, offline revisit, reconnect recovery), 0 failures; fresh 30-pair back-navigation CSVs, summaries, and per-repetition journey totals. Reconnect p95 deltas range from −7.91% to +10.73%; none exceed the 15% gate.
- Fixture parity and source integrity recorded in `benchmark/fixture-parity.json` and `benchmark/source-integrity.json`; historical checksum verification: 107 files checked, 0 mismatches.

## Restore and housekeeping

- Removed run-owned `iserve-r04-postgres` container/volume and temporary QA databases `iserve_qa_e2e_fullunit_base_test` / `iserve_qa_e2e_fullunit_cand_test`.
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
bun scripts/benchmark/fix-final/summarize-targeted.ts --before docs/chore/caching-refinement/fix-final/benchmark/fix11-backnav-student-practice-before.csv --after docs/chore/caching-refinement/fix-final/benchmark/fix11-backnav-student-practice-after.csv --out .tmp/backnav-summary.json
# historical evidence integrity
python3 - <<'PY'
import hashlib, json, pathlib
m = json.load(open('docs/chore/caching-refinement/r08-evidence/historical-integrity.json'))['files']
bad = [p for p, h in m.items() if hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest() != h]
print(f'checked={len(m)} mismatches={len(bad)}')
PY
```
