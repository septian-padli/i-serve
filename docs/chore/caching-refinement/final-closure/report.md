# FH-15 → FH-20 Final Closure Report

**Status:** READY FOR DEV-PADLI REVIEW (local verification only; no production readiness claim). No push, deploy, PR, or merge into `dev-padli` was performed.

## 1. Frozen inputs

| Role | SHA |
|---|---|
| Baseline B | `bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f` |
| Test-optimize T | `3428888ae8f0ebdb6fcae9b9dde900251b129a2da86ac89050991749fbcb841f` |
| Common ancestor M | `8fc98d5b505b0bead0558340b4c5590db6499761d8da88e5c235edcd78afa20c` |
| R09 tested code | `c7f2a08918987b867441cf338a09405bd94aa802977f7200eed2617d371dc371` |
| Merge commit (parents B, T) | `282c5c49e08c35f3b043a3309ff79af081e07d7cbdfcb8b304fa772395a4597f` |
| Final candidate F | `13d7f482a89a69a1d98a39a5a5c85d5d588d8d8c2d3df109d67428c60dd8d1c7` |
| Candidate tree | `6e93444a40a813d1b95a3fbce43c876332ee56670d01a285a5a83402fd66aeb6` |
| `dev-padli` observed (destination only) | `56d4ef00e335d082ecc33d2dbe5388819af8f0b2620e2dca2cf5d966696ae13a` |

Toolchain: Bun `1.3.14`, Node `v26.13.0`, Next `16.5.1`, Playwright `1.65.2`, Chromium `159.0.8154.6`. `bun.lock` SHA-256 `2640af9116199d29e823642530d97f2899ba0df4605b79004735a63fbdc942ae` (identical at B, F, and both benchmark snapshots).

## 2. Integration, salvage, evidence

- **FH-15 merge:** clean `--no-ff` merge `282c5c49` with first parent B and second parent T. The 8 overlapping paths merged without conflicts: R04 config/cohort/identity preserved together, `publishSessionEnded` preserved, scoped cache eviction preserved, contracts README identical. 15 caching commits + 14 testing commits confirmed from M.
- **Salvage dispositions:**
  - `393905d` abort guard: **ALREADY_INTEGRATED** (`7f51495`, regression test present); URL-state part superseded by `d3bebd8`.
  - `393905d` catalog projection gate: **NOT_APPLIED — reverted in `13d7f48`** after measured warm catalog access GET `5 → 6` (+20%) and SQL `39 → 42` (+7.7%); keeping it would violate the mandatory D02 contract.
  - `ad45d3f` late revalidation: **REIMPLEMENTED** in `d64b2db` (`validationSettled` + `query.dataUpdatedAt`).
  - `dad740a` pre-fetch availability validation: **REIMPLEMENTED** in `d64b2db` for unit and scenario reads (`validateBeforeFetch`), with caller wiring.
- **Archives:** 17 root ZIPs verified byte-equal, readable, SHA-256 inventoried, copied to `$HOME/i-serve-evidence/fh15-fh20-20261223-run1/archives` (0700/0600), and removed from the tracked tree in `2e08f18`; anchored ignore rules added. No current script depends on them.
- **FH-13:** redundant admin banner list reads reproduced before fix (initial 1; discard 2; retry 2; delete 3) and removed in `786ba71` (one authorized refresh per necessary refresh; counts 1 for all four paths). Test `e2e/fh13-banner-refresh.spec.ts` covers delete, discard, retry and initial load while preserving draft/ETag/order/expansion/error behavior and authorization validation.
- **FH-14:** `e2e/fh14-session-isolation.spec.ts` covers cross-tab logout, delayed old-account response after account switch, failed sign-in cleanup marker, offline/denial recovery and server-authoritative expiry. No assertion weakening.
- **FH-19 implementation:** `450cd3a` + `208599d` run `validateR04CohortMetadata` on mandatory current R04 checks, independently recompute canonical cohort identity from conditions, reject absent/contradictory identity even with matching checksums, and detect mutated scale/repetitions. Gated to the production `fh06.1-v1` contract so historical-only records keep their original schema. Benchmark lane: **118 pass / 0 fail** across 5 files.

## 3. Quality gates on F

All commands were separate invocations; detailed rows are in `ledger.md`.

| Gate | Result | Key evidence |
|---|---|---|
| G01–G03 static | PASS | typecheck 0 errors; lint 0 errors / 2 pre-existing warnings; format clean |
| G04–G05 contracts | PASS | verify PASS; contract tests 478 pass |
| G06 fast + benchmark lane | PASS | fast 1322 pass / 103 files; benchmark lane 118 pass / 5 files |
| G07 unit (t1) | PASS | 2133 pass, 4 documented skips, 0 fail, 2137 tests / 195 files |
| G08/G09 integration t1/t2 | PASS | 57 pass / 2 skip / 0 fail each |
| G10 scheduler | PASS | 63 pass / 0 fail / 4091 expects |
| G11/G12 build + artifacts | PASS | key `0ed04fc38e54`, BUILD_ID `b9w1AgtNRi6xMRUaEuRmi`; 8/8 checks |
| G13 E2E cross-browser | PASS | 154 passed, 0 failed, 0 skipped, 8.0m (chromium + firefox/webkit/android/iphone/ipad engines) |
| G14 Garage/packaging | PASS | 19 pass / 0 fail across 4 files |
| G15/G16 storage smoke | PASS | t1 and t2 round-trip object keys verified |
| G17/G18 evidence run/check | PASS | baseline 2068/0/4, candidate 2133/0/4, new failures 0; check PASS `--head` |
| G19 standby/cleanup | PASS | t1/t2 ready, doctor OK, leases none, Garage lazy; R04 container and snapshots removed |

E2E on F had two transient `audio-player` cross-browser failures; both failing tests passed in isolation (`G13-diagnose-audio.log`, `G13-diagnose-webkit.log`, known historical audio flake pattern), then the full suite passed 154/154.

## 4. Matched benchmark (FH-18) and strict acceptance (FH-19)

Exclusive paired run: `R04_REPS=30`, `R04_EXTRA_COLD=30`, `R04_TARGETED_REPS=5`; B vs F built with identical lockfile/protocol on isolated snapshots; fixture parity identical (21 tables); each snapshot 1655 rows / 1655 valid / 0 failed; targeted scenarios 31/31. Run duration: before 16m05s, after 16m06s.

Cohort: `r04-cohort-v1:350224569426e7c1a63b018d5927ccc057da094a2951a3d5b58c2b033b5c1123` (comparable, both IDs match). Before/after commits match B/F.

| Mandatory check | B → F | Delta | Verdict |
|---|---:|---:|---|
| warm catalog content-ready p50 | 501.16 → 487.08 ms | −2.81% | PASS |
| warm catalog content-ready p95 | 1313.40 → 1310.47 ms | −0.22% | PASS |
| warm practice content-ready p50 | 456.38 → 442.88 ms | −2.96% | PASS |
| warm practice content-ready p95 | 1259.37 → 1299.88 ms | +3.22% | PASS |
| warm catalog access GET | 5 → 5 | 0% | PASS |
| warm catalog SQL | 39 → 39 | 0% | PASS |
| warm practice access GET | 5 → 5 | 0% | PASS |
| warm practice SQL | 43 → 43 | 0% | PASS |
| cold catalog SQL | 31 → 31 | 0% | PASS |

R04 hard gates: cold catalog data GET `2 → 2`; warm fresh data GET `0 → 0`; authorization GET cold `2 → 2`, warm `1 → 1`; cold total SQL `31 → 31` reduction 0 (baseline B is already optimized; the historical R02 `67 → 31` achievement remains accepted only under D01).

Strict evaluation (`benchmark-evaluation.json`): `strictVerdict: PASS`; contract `fh06.1-v1` PASS (0 issues); evidence integrity PASS (13 checks); candidate APPLICABLE; mandatory regression 16/16 PASS (0 fail/0 unresolved/0 investigate); historical required 5/5 PASS with D01 owner disposition and original `PASS`; five FIX baseline-reset records remain visible as `HISTORICAL_ONLY` FAIL. D02 historical limitations remain: `9c29a7a` vs `5fe008a` provenance and the R05 aggregate remain `UNVERIFIED`; no current R05 aggregate was fabricated. Current DB/query/request coverage is provided by the matched R04 telemetry, fixture parity and focused integration/E2E gates; the historical R05 gap is recorded as unresolved, not retroactively passed.

### Failed attempts and invalidations (preserved privately)
1. **Attempt 1 (F=`2bdcfd4`):** 1655 valid rows/snapshot; failed mandatory access GET and SQL checks caused by the salvage catalog projection gate (`5 → 6`, `39 → 42`; practice `5 → 6`, `43 → 46`). Reverted in `13d7f48`; measurements not reused.
2. **Attempt 2 (F=`13d7f48`):** access/SQL passed, but latency checks were `INVESTIGATE` (catalog p95 +53%, practice p50 +135%). Identical baseline B produced materially different latency distributions vs attempt 1 (practice p50 713.72 → 477.75; p95 1284.14 → 1940.32), documenting unstable measurement conditions for latency; rerun was required and evidence preserved. No threshold or assertion was weakened.
3. **Invalid partial run:** a stale `R04_ONLY_JOURNEY=student_catalog_flow` in the shell environment produced only 300 rows/snapshot. It was discarded, DBs were re-seeded/cloned cleanly, and the variable was explicitly unset for the accepted run.
4. **Baseline snapshot build:** B contains three pre-existing type errors in `scripts/benchmark/caching-closure/*.test.ts`; only those type annotations were applied temporarily to build the B snapshot, then restored byte-for-byte before measurement/integrity verification. Application source and lockfile were unchanged.
5. **Evidence runner:** slot binding rejected snapshot cwd with `ISE_TEST_ENV=t1`; an initial attempt without slot binding failed one Garage audio test because `.env.local` sets `S3_ACCESS_MODE=proxy`. Accepted run used `TEST_DATABASE_URL` from t1 maintenance DB and `S3_ACCESS_MODE=presigned`, with `ISE_TEST_ENV` unset; both snapshots valid, 0 fail.

## 5. Retained risks and limits

- Latency p50/p95 are sensitive to random slow-step alignment (prefetch timing); attempt 3 passed within policy, but the historical R02 note about non-reproduced warm spikes remains relevant. Do not treat a future INVESTIGATE as waived.
- Serial E2E retained; parallel E2E remains unproven. Managed scheduler defaults (2 workers/10 weight, ceilings 24/24) are unchanged; direct legacy commands are outside admission.
- Historical R05 aggregate remains `UNVERIFIED`; D01/D02 limitations are preserved. Historical evidence checksums remain unchanged; 11 historical benchmark scripts differ only by a Prettier formatting commit and are verified by deterministic formatting-equivalence proof (`scripts/benchmark/r04/historical-formatting-equivalence.json`).
- Snapshot B build needed the temporary type-only workaround above; this is a pre-existing baseline defect to address separately.
- Bootstrap/sample accounts and fixtures remain synthetic; no paid provider or real participant data used.

## 6. Evidence locations and recovery

- Tracked closure artifacts: `docs/chore/caching-refinement/final-closure/` (this report, `ledger.md`, `review-notes.md`, `state.md`, `evidence-index.md`, `benchmark-inputs.json`, `benchmark-evaluation.json`, sanitized summary evidence in `evidence/`).
- Local-only raw observations, full logs, gate logs, failed attempts, and archive inventory: `$HOME/i-serve-evidence/fh15-fh20-20261223-run1/` with `SHA256SUMS` (private 0700/0600).
- Recovery for re-evaluation: restore the archived benchmark evidence under the worktree root (ignored `.tmp/.../bench/evidence/`) or re-run the documented R04 harness; evaluator command:
  `bun scripts/benchmark/caching-closure/evaluate.ts --root <worktree> --input docs/chore/caching-refinement/final-closure/benchmark-inputs.json --expected-candidate 13d7f482a89a69a1d98a39a5a5c85d5d588d8d8c2d3df109d67428c60dd8d1c7`.
- Documentation-only closure commit is recorded in the final response; it was not measured. `git diff --name-only F HEAD` must remain docs-only and the tree clean.
