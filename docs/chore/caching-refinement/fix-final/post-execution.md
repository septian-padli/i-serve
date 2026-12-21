# FIX-01..12 Post-Execution Report

Baseline: `d5abe91` (`d5abe91229a2bccb200deaacb865c32d217745f0edc074edb98eae4d99a9264b`).
Candidate code: `1b9a133` after `9c29a7a` freeze; documentation-only changes follow.
No push, deployment, paid provider call, or development database mutation was performed.

## Overall status

**INCOMPLETE** — most defects are fixed and verified, but two evidence gaps remain:

- FIX-08 has code and unit coverage, but no saved intent-prefetch hit/waste/abort/bytes/p95 measurement artifact.
- FIX-11 reconnect evidence has 5 observations per scenario (requirement: at least 10), and `student_practice_reuse|cold|back_to_unit` p95 increased from 53.45 ms to 72.82 ms.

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
| FIX-08 | INCOMPLETE | `808b59c`: single speculative fetch per QueryClient, dedupe, cancellation on blur/hidden/offline/unmount, Save-Data and fresh-auth guards; `intent-prefetch.test.ts` passed. Missing dedicated measured hit/waste/abort/bytes/p95 artifact. |
| FIX-09 | FIXED | `d468081`: dynamic result rows fetched on click only; no global prefetch disable. `lecturer_results_flow|warm` mean requests 6.97 → 5.03, mean bytes 7,173 → 4,889, p95 settled 900.62 → 897.13 ms; RSC prefetch was 0 in both snapshots. |
| FIX-10 | FIXED | `18164eb`, `1b9a133`: mock content supports HEAD/GET/Range 206/416; 15 cold/warm/no-reuse cycles recorded in `media-benchmark.json` with signer/wire/storage/TTS counters separated. Limitation: direct handler benchmark and in-process mock storage, not network/media-decoder RTT or Garage/R2. |
| FIX-11 | INCOMPLETE | R04 production benchmark: `back_to_results` p95 93.21 → 74.70 ms (cold) and 71.90 → 67.86 ms (warm); `back_to_unit` warm 112.54 → 95.39 ms but cold 53.45 → 72.82 ms. Reconnect has only 5 observations per snapshot; `student_catalog` offline revisit p95 after has a 4,173.94 ms outlier. |
| FIX-12 | FIXED | Closure report, checksum check, evidence inventory, cleanup, and local commits completed. Overall status remains INCOMPLETE because of FIX-08/FIX-11. |

## Verification run

| Check | Result |
|---|---|
| `bun run typecheck` | PASS |
| `bun run contracts:verify` | PASS (10 pre-existing Redocly warnings) |
| `bun run build` | PASS |
| Changed-file `eslint` + `prettier --check` | PASS |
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

- Baseline/candidate production snapshots: `d5abe91` and `9c29a7a`.
- 30 paired samples per main journey in `benchmark/raw-observations-*.csv`; aggregate in `benchmark/aggregate.json`.
- Main journey request means: `lecturer_results_flow|warm` 6.97 → 5.03; `student_catalog_flow|cold` 84 → 83.93; `student_practice_reuse|warm` 10.00 → 10.03. `student_practice_reuse|warm` mean bytes rose 11,079 → 16,994; report as residual, not hidden.
- Two R04 hard gates remain `FAIL` in both snapshots for warm catalog/practice access and SQL reduction (authorization GET mean 5 → 5; SQL mean 39 → 39, 43 → 43). These are baseline-level gates, not new FIX regressions.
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

# historical evidence integrity
python3 - <<'PY'
import hashlib, json, pathlib
m = json.load(open('docs/chore/caching-refinement/r08-evidence/historical-integrity.json'))['files']
bad = [p for p, h in m.items() if hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest() != h]
print(f'checked={len(m)} mismatches={len(bad)}')
PY
```
