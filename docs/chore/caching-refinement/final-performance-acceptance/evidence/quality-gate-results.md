# Campaign Quality Gate Results (frozen HEAD 25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178)
| ID | Command | Exit | Result | Duration | Log |
|---|---|---:|---|---:|---|
| G01 | bun run typecheck | 0 | PASS, 0 errors | 26s | quality/G01-typecheck.log |
| G02 | bun run lint | 0 | PASS, 0 errors, 2 pre-existing warnings | 20s | quality/G02-lint.log |
| G03 | bun run format:check | 0 | PASS | 9s | quality/G03-format.log |
| G04 | bun run contracts:verify | 0 | PASS (10 Redocly warnings) | 5s | quality/G04-contracts-verify.log |
| G05 | bun run contracts:test | 0 | PASS 478 pass / 0 fail / 1564 expect / 5 files | 1s | quality/G05-contracts-test.log |
| G06 | bun run test:fast | 0 | PASS 1340 pass / 0 fail / 9085 expect / 103 files | 8s | quality/G06-test-fast.log |
| G06b | benchmark lane (7 files) | 0 | PASS 132 pass / 0 fail / 568 expect | <1s | quality/G06b-benchmark-lane.log |
| G07 | ISE_TEST_ENV=t1 bun run test:unit | 0 | PASS 2175 pass / 4 skip / 0 fail / 29759 expect / 195 files | 156s | quality/G07-unit-t1.log |
| G08 | ISE_TEST_ENV=t1 bun run test:integration | 0 | PASS 57 pass / 2 skip / 0 fail / 796 expect / 7 files | 8s | quality/G08-integration-t1.log |
| G09 | ISE_TEST_ENV=t2 bun run test:integration | 0 | PASS 57 pass / 2 skip / 0 fail / 796 expect / 7 files | 7s | quality/G09-integration-t2.log |
| G10 | scheduler 4-file test | 0 | PASS 63 pass / 0 fail / 4091 expect | 1s | quality/G10-scheduler.log |
| G11 | bun run build | 0 | PASS key 0e9493d5276c, BUILD_ID lej93rMCFeJrZCuNEk_UN | 32s | quality/G11-build.log |
| G12 | bun run test:artifacts | 0 | PASS 8/8 checks | <1s | quality/G12-artifacts.log |
| G13 | ISE_TEST_ENV=t1 E2E_REQUIRE_CROSS_BROWSER=1 bun run test:e2e | 0 | PASS 158 passed / 0 failed / 0 skipped | 8.4m | quality/G13-e2e.log |
| G17 | bun run test:evidence -- run --baseline B --candidate HEAD --out unit-evidence | 0 | PASS baseline 2068/0/4; candidate 2175/0/4; new failures 0 | 328s | quality/G17-evidence-run.log |
| G18 | test:evidence check ... --head | 0 | PASS newFailures=0 | 6s | quality/G18-evidence-check.log |
| R05-T | targeted R05 scale6 db-flow before/after + targeted 31/31 + focused results tests | 0 | PASS deterministic SQL dashboard 19->17, results page/filtered 5->4, deep/empty 5->5 (scale6 expected), HTTP 200; 31/31; 3/3 | - | logs/r05-*; r05/* |
| R04 | formal B vs HEAD paired R04 | 0 | PASS strict evaluator: 16/16 mandatory PASS, historical required 5/5, supplementary 3/3, integrity 16/16, applicable | 31.9m | benchmark/*; logs/r04-* |
| CB | counterbalanced catalog 8x12 + practice 4x8 | 0 | PASS 0 failed rows; catalog journey p50 +7.80%, p95 +4.37% within policy; formal n=30 remains authoritative | - | balanced/* |
