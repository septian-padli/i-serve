# Validation Matrix — Run 2
**Measured application candidate C:** `cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d`
**Validated source HEAD before final docs commit:** `819db6281375cc83244d4aeb84a0488a8d64848d3d8dc1f31ead29977412ab5f`
**Application/measurement equivalence C→HEAD:** no runtime application or dependency change; later commits changed tests/docs only (`src/lib/query/foundation.test.ts` Prettier-only, `e2e/audio-player.spec.ts` E2E readiness, docs). `git diff cae39ad..819db62 -- src` shows only that test-format change; `scripts/package/lock` empty.
**Validation environment:** t1/t2 ready, no leases; scheduler default concurrency 2; one serialized browser E2E lane.
**Evidence root:** `$HOME/i-serve-evidence/post-merge-closure-20261223-run2/` (logs under `gates/`).

## Mandatory quality gates
| Gate | Command | Exit | Result / evidence |
|---|---|---:|---|
| G01 | `bun run typecheck` | 0 | PASS; re-run after audio fix |
| G02 | `bun run lint` | 0 | PASS; 0 errors, 2 pre-existing warnings |
| G03 | `bun run format:check` | 0 | Initial run failed on `foundation.test.ts`; formatted, final PASS |
| G04 | `bun run contracts:verify` | 0 | PASS (10 pre-existing Redocly warnings) |
| G05 | `bun run contracts:test` | 0 | 478 pass / 0 fail / 1564 expect / 5 files |
| G06 | `bun run test:fast` | 0 | 1322 pass / 0 fail / 8923 expect / 103 files |
| G06b | `bun --config=bunfig.fast.toml --no-env-file test --parallel=1 --no-orphans scripts/benchmark/caching-closure/{evaluate,integration,measurement-pointers}.test.ts scripts/benchmark/r04/{config,cohort}.test.ts` | 0 | 123 pass / 0 fail / 530 expect / 5 files |
| G07 | `ISE_TEST_ENV=t1 bun run test:unit` | 0 | 2138 pass / 4 skip / 0 fail / 2142 tests / 195 files / 139.33 s |
| G08 | `ISE_TEST_ENV=t1 bun run test:integration` | 0 | 57 pass / 2 skip / 0 fail / 59 tests / 7 files |
| G09 | `ISE_TEST_ENV=t2 bun run test:integration` | 0 | 57 pass / 2 skip / 0 fail / 59 tests / 7 files |
| G10 | `bun test tests/test-env/scheduler-{admission,inventory,orchestrate,plan}.test.ts` | 0 | 63 pass / 0 fail / 4091 expect / 4 files |
| G11 | `bun run build` | 0 | PASS; key `11db4f55fa09`, BUILD_ID `J73EOfUmSpEg_oBJc9l0t`, 8 artifacts pass |
| G12 | `bun run test:artifacts` | 0 | 8/8 checks pass |
| G13 | `ISE_TEST_ENV=t1 E2E_REQUIRE_CROSS_BROWSER=1 bun run test:e2e` | 0 (final) | First full run: 155 pass / 1 fail (`audio-player` restricted status stuck `buffering`, 10 s poll). After fix, two intermediate targeted `test:auto` audio attempts failed on webkit timeouts while test variants were corrected; final targeted `test:auto` audio PASS (29.6 s after tightening poll window); full rerun **156 pass / 0 fail / 0 skipped**, 7.9 min. Failed attempts preserved in `gates/` and `.tmp/e2e-runs/` (not committed) |
| G14 | `ISE_TEST_ENV=t1 bun run test:unit -- tests/garage tests/verification` | 0 | 19 pass / 0 fail / 86 expect / 4 files |
| G15 | `bun run test:env:storage-smoke t1` | 0 | round-trip object key OK |
| G16 | `bun run test:env:storage-smoke t2` | 0 | round-trip object key OK |
| G17 | `S3_ACCESS_MODE=presigned env -u ISE_TEST_ENV TEST_DATABASE_URL=… bun run test:evidence -- run --baseline bb7e2df --candidate 819db62 --out $EVID` | 0 | baseline **2068 pass / 4 skip / 0 fail**; candidate **2138 pass / 4 skip / 0 fail**; new failures 0; verdict PASS (274 s) |
| G18 | `bun run test:evidence -- check --dir $EVID --baseline bb7e2df --candidate 819db62` | 0 | PASS; newFailures=0 |
| G19 | t1/t2 status, doctor, lease and cleanup verification | 0 | Verified at run close: both slots ready, no leases, no benchmark containers/processes; log `gates/G19-cleanup.log`, machine-readable `gates/gate-results.json`; see `10-final-verdict.md` |

## F1 — actual paired R04 B→C measurement
Gate command/exit manifest for this run: `$HOME/i-serve-evidence/post-merge-closure-20261223-run2/gates/gate-results.json`.
| Item | Value |
|---|---|
| Baseline / candidate | B `bb7e2df…` / C `cae39ad…` |
| Command | `R08_BASELINE_REF=B R08_CANDIDATE_REF=C R04_REPS=30 R04_EXTRA_COLD=30 R04_TARGETED_REPS=5 bun scripts/benchmark/r04/run-benchmark.ts` |
| Raw observations | 1655 valid / 0 failed before; 1655 valid / 0 failed after |
| Cohort | `r04-cohort-v1:bc6bc3b6cd7d04de782882ed3c0b757939faf455795f76e255aff80351f84e8a`, comparable=true |
| Fixture parity | identical: true, 21 tables, 0 diffs |
| Targeted scenarios | 31/31 passed (5 reps) |
| Source integrity | PASS; both snapshots clean, before workaround restored byte-for-byte |
| Evaluator | strict **UNRESOLVED**; historical 5/5 required PASS; 16 mandatory regressions 14 PASS + 2 INVESTIGATE; supplementary 3/3 PASS; evidence integrity PASS |

## R05 — actual isolated replacement campaign
| Item | Value |
|---|---|
| Baseline / candidate | R05 baseline `f4e7c91…` / C `cae39ad…` |
| Browser snapshot run | 1175 valid / 0 failed rows each; 20 reps + 30 extra cold + 5 targeted |
| Seed / scale | scales 6, 100, 1000 seeded; before/after scale checksums identical; workload student/session counts identical (3/16, 102/300, 1002/3000) |
| DB-flow | `db-flow-bench.ts before|after 6,100,1000` exit 0; 36 flow comparisons HTTP 200, failures 0 |
| Recompute | 20 reps each; mean 16.053→8.672 ms; SQL 13→3; rows 2397→290; shared blocks 8321.4→323.0; semantic checksums identical (6/6 tables) |
| EXPLAIN | `capture-plans` before/after exit 0; representative plans recorded in `plans-before.json` / `plans-after.json` |
| Targeted probes | 31/31 pass (5 reps) after |
| Historical D02 | preserved; new replacement outputs private, historical files untouched |
| Integrity | snapshots clean, lockfile identical; `verify-integrity.ts` returns INVESTIGATE only because legacy `historical-integrity.json` is absent in harness; independent SHA256SUMS recorded |

## TEST-03 command classification (unchanged)
| Command | Classification |
|---|---|
| `bun run test:fast` | Safe additive allowlist; no DB/Docker/network |
| `bun run test:auto` | Scheduler-managed admission/slots/leases |
| `bun run test:unit` / `test:integration` / `test:e2e` | Slot-aware legacy runners; lease-required when `ISE_TEST_ENV` set |
| `bun scripts/test/preflight.ts` | Standalone diagnostic; suite wrappers invoke it |
| `bun run test:evidence` | Approved closure/freeze evidence gate only |
| `bun run build` / `test:artifacts` | Exclusive build boundary |
| `scripts/benchmark/r04`, `r05` | Exclusive isolated benchmark lane |
