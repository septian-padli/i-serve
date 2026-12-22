# FH-15 → FH-20 Gate Ledger

Candidate F: `13d7f482a89a69a1d98a39a5a5c85d5d588d8d8c2d3df109d67428c60dd8d1c7`
Baseline B: `bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f`
All rows below were executed against F after the last source edit. Private log copies: `$HOME/i-serve-evidence/fh15-fh20-20261223-run1/gates/` and `.tmp/fh15-fh20-run1/gates/`.

| ID | Obligation | Command (effective environment) | Exit | Counts / result | Duration | Proof |
|---|---|---|---:|---|---:|---|
| G01 | Typecheck | `bun run typecheck` | 0 | 0 errors | ~4s | `G01-typecheck.log` |
| G02 | Lint | `bun run lint` | 0 | 0 errors; 2 pre-existing warnings | ~19s | `G02-lint.log` |
| G03 | Formatting | `bun run format:check` | 0 | all matched files formatted | ~8s | `G03-format.log` |
| G04 | Contracts | `bun run contracts:verify` | 0 | schema/parity/types/Redocly PASS (10 warnings in Redocly output) | ~4s | `G04-contracts-verify.log` |
| G05 | Contract tests | `bun run contracts:test` | 0 | 478 pass, 0 fail, 1564 expect, 5 files | ~1s | `G05-contracts-test.log` |
| G06 | Fast suite | `bun run test:fast` | 0 | 1322 pass, 0 fail, 8923 expect, 103 files | 6.9s | `G06-test-fast.log` |
| G06b | Benchmark lane (standalone) | `bun --config=bunfig.fast.toml --no-env-file test --parallel=1 --no-orphans scripts/benchmark/caching-closure/{evaluate,integration,measurement-pointers}.test.ts scripts/benchmark/r04/{config,cohort}.test.ts` | 0 | 118 pass, 0 fail, 513 expect, 5 files | 0.2s | `G06b-benchmark-lane.log` |
| G07 | Full unit suite t1 | `ISE_TEST_ENV=t1 bun run test:unit` | 0 | 2133 pass, 4 skip, 0 fail, 2137 tests, 195 files, 29412 expect | 124.5s | `G07-unit-t1.log` |
| G08 | Integration t1 | `ISE_TEST_ENV=t1 bun run test:integration` | 0 | 57 pass, 2 skip, 0 fail, 59 tests, 7 files | 5.9s | `G08-integration-t1.log` |
| G09 | Integration t2 | `ISE_TEST_ENV=t2 bun run test:integration` | 0 | 57 pass, 2 skip, 0 fail, 59 tests, 7 files | 5.8s | `G09-integration-t2.log` |
| G10 | Scheduler regressions | `bun test tests/test-env/scheduler-{admission,inventory,orchestrate,plan}.test.ts` | 0 | 63 pass, 0 fail, 4091 expect, 4 files | 0.5s | `G10-scheduler.log` |
| G11 | Production build | `bun run build` | 0 | key `0ed04fc38e54`, BUILD_ID `b9w1AgtNRi6xMRUaEuRmi`, 8/8 artifact checks | 12.3s | `G11-build.log` |
| G12 | Artifact integrity | `bun run test:artifacts` | 0 | 8 check(s) passed | included | `G12-artifacts.log` |
| G13 | Full E2E + cross-browser | `ISE_TEST_ENV=t1 E2E_REQUIRE_CROSS_BROWSER=1 bun run test:e2e` | 0 | 154 passed, 0 failed, 0 skipped; 8.0m; browser engines firefox/webkit/android/iphone/ipad present | 8.0m | `G13-e2e.log`; flake isolates `G13-diagnose-audio.log`, `G13-diagnose-webkit.log` |
| G14 | Garage + packaging | `ISE_TEST_ENV=t1 bun run test:unit -- tests/garage tests/verification` with isolated t1 Garage active | 0 | 19 pass, 0 fail, 86 expect, 4 files | 11.7s | `G14-garage-tests.log` |
| G15 | Storage smoke t1 | `bun run test:env:storage-smoke t1` | 0 | round-trip object key returned | ~6s | `G15-storage-smoke-t1.log` |
| G16 | Storage smoke t2 | `bun run test:env:storage-smoke t2` | 0 | round-trip object key returned | ~6s | `G16-storage-smoke-t2.log` |
| G17 | Repository evidence run | `S3_ACCESS_MODE=presigned env -u ISE_TEST_ENV TEST_DATABASE_URL=<t1 maintenance DB> bun run test:evidence -- run --baseline B --candidate F --out <EVID>` | 0 | baseline 2068 pass/4 skip/0 fail; candidate 2133/4/0; new failures 0; verdict PASS | 260.4s | `G17-evidence-run.log`, private `unit-evidence/` |
| G18 | Evidence manifest check | `bun run test:evidence -- check --dir <EVID> --baseline B --candidate F --head` | 0 | PASS, newFailures=0 (confirmed after final source state) | ~5s | `G18-evidence-check.log`, `G18-evidence-check-final.log` |
| G19 | Standby/cleanup | `test-env down/up + doctor/status` t1/t2; R04 container stopped; snapshot worktrees removed | 0 | t1/t2 ready, doctor OK, leases none, Garage lazy/disabled, no orphan app/browser/SMTP processes | ~15s | `G19-*.log` |

## FH-18 benchmark ledger

| Item | Value |
|---|---|
| Command | `R04_REPS=30 R04_EXTRA_COLD=30 R04_TARGETED_REPS=5 R08_BASELINE_REF=B R08_CANDIDATE_REF=F R04_CANDIDATE_REF=F bun scripts/benchmark/r04/run-benchmark.ts` (with dedicated R08 roots/evidence dirs) |
| Snapshots | before B build `pKIegBqdSyb2-z4gt93ii`; after F build `1mI8hgTgYAqocvh9QwI2T` |
| Observations | 1655 rows / 1655 valid / 0 failed per snapshot; 30 main reps per journey; 30 extra cold; targets 5 |
| Targeted scenarios | `run-snapshot.ts after --mode targeted` → 31/31 passed |
| Aggregate | `aggregate.ts` exit 0; cohort `r04-cohort-v1:350224569426e7c1a63b018d5927ccc057da094a2951a3d5b58c2b033b5c1123`; comparable true |
| Timing | before 16m05s; after 16m06s (total ~32m12s) |
| Acceptance | `evaluate.ts --root <wt2> --input docs/.../final-closure/benchmark-inputs.json --expected-candidate F` → strict PASS; 16/16 mandatory PASS; historical required 5/5 PASS with D01; historical FAIL 5 visible; integrity PASS 13 checks |
| Integrity | `verify-integrity.ts` verdict clean; historical 107 checked, 0 mismatches/missing, 11 formatting equivalences proved; snapshot tracked status empty |

## Equivalence and environment notes

- Scheduler `test:auto` does not select `scripts/*.test.ts` (confirmed `--plan` rejects the path); the benchmark lane is retained as the mandatory standalone command above under `bunfig.fast.toml` DB-free preload.
- Evidence runner snapshots have a different worktree path than the slot-bound worktree; G17 was run with `ISE_TEST_ENV` unset and an explicit t1 maintenance `TEST_DATABASE_URL`, plus `S3_ACCESS_MODE=presigned` to override the local `.env.local` proxy setting that otherwise makes an isolated Garage test fetch `localhost:3000`.
- Baseline snapshot B required temporary type-only annotations in `scripts/benchmark/caching-closure/{evaluate,integration}.test.ts` to satisfy Next typecheck; those files were restored to B bytes before measurement and verify-integrity confirmed clean tracked status.
