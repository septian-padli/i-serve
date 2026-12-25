# R09 — Final closure and evidence

**Status:** COMPLETE for local agent verification; owner acceptance remains pending. Mandatory local gates are green against code/test candidate `c7f2a08918987b867441cf338a09405bd94aa802977f7200eed2617d371dc371`; the R08.3 benchmark caveat and residuals are recorded below.

## Delivered scope

- R08.1–R08.2 additive `bun run test:auto` scheduler: deterministic explicit selection, `--plan`, slot-aware fast/unit/integration/E2E routing, opt-in `--auto-start`, adaptive admission, host-global hard ceilings (24 workers / 24 weight units), default policy (2 workers / 10 weight units), fair bounded queueing, exact-token reservation recovery and fail-closed slot/process ownership.
- R08.3 matched measurements and policy: serialized E2E retained; default 2 workers/10 weight; explicit `--max-workers 4+` allowed on a healthy host; pressure or unavailable probe lowers admission to one worker. Raw samples are in `benchmarks.csv`; summary is in `runs/R08.3/report.md`.
- R09 closure fixes discovered by full-source validation: `2daeced` corrects the Activity replay-limit off-by-one (`playedCount < replayLimit + 1`, matching the API and Language Boost), with a focused rendering regression test; `45e014be` aligns stale E2E selectors/waits with the current UI and auth flows; `c7f2a089` synchronizes async cache/finish transitions without weakening assertions.
- R08.1/R08.2/R08.3 reports, `R09/gates.csv`, `R09/benchmarks.csv`, agent usage instructions in `AGENTS.md` and `docs/TEST_STRATEGY.md`, roadmap/state/decisions updates, and the sanitized review ZIP.

## Final gate ledger (exact rows in gates.csv)

| Gate | Result | Evidence |
| --- | --- | --- |
| Typecheck / lint / format | pass; lint 0 errors, 2 pre-existing warnings | `final-static-recheck.log` |
| Contracts verify / tests | PASS; 478 pass, 0 fail, 1,564 expect | `final-contracts-timed.log`, `final-contracts-test.log` |
| Fast suite | 1,322 pass, 0 fail, 103 files, 7.11s | `final-fast.log` |
| Full unit suite | 2,132 pass, 4 skip, 0 fail, 2,136 tests across 195 files, 133.01s | `final-unit.log` |
| Integration (t1 + t2) | t1: 57 pass, 2 skip, 0 fail, 5.68s; t2: 57 pass, 2 skip, 0 fail, 5.96s | `final-integration.log`, `final-integration-t2.log` |
| Scheduler regressions | 63 pass, 0 fail, 4,091 expect, 4 files, 0.661s | `final-scheduler.log` |
| Production build + artifact guard | build key `dbe048012829`, BUILD_ID `5xHuxu30eTHeeDZj4uUqq`, 10.758s; 8/8 artifact checks | `build-after-replay-fix.log`, `final-artifacts.log` |
| Full E2E + browser matrix | 146 passed, 0 failed, 0 skipped, 8.0m with `E2E_REQUIRE_CROSS_BROWSER=1`; includes Firefox/WebKit/Android/iPhone/iPad targets in audio verification | `final-e2e-3.log` |
| Isolated Garage / packaging | 19 pass, 0 fail, 0 skip across 4 files (real isolated Garage audio pipeline + Docker packaging checks), 12.03s | `final-packaging.log` (ambient direct invocation failure preserved as `final-packaging-ambient-failure.log`) |
| Garage storage smoke | t1/t2 round-trip objects, delete verification; 6.584s / 6.455s | `final-garage-smoke.log` |
| Evidence gate | baseline `8fc98d5` 2,067 pass / 4 skip / 0 fail; candidate `c7f2a089` 2,132 pass / 4 skip / 0 fail; 0 new failures; verdict PASS; duration 277.55s | `evidence-r09/`, `final-evidence-run.log`, `final-evidence-check.log` |
| Cleanup / standby | t1 and t2 ready PostgreSQL, Garage disabled/lazy, no leases, no run-owned servers/browsers/SMTP, doctor OK | `final-standby.log` |

## Residuals and disclosures

- R08.3 scheduler benchmarks were sampled on build key `811c46735a42`; the later product replay-limit fix and formatting do not change scheduler code or the measured pure/DB workloads. The final production build key is `dbe048012829`; raw samples and medians remain in `benchmarks.csv`.
- R08.3 E2E decision remains serialized; parallel E2E is deferred with the isolation evidence recorded in `runs/R08.3/report.md`.
- The unit wrapper reports expected negative-test stderr lines (`run-suite unit: FAILED`); results remain 2,132 pass / 0 fail.
- Direct legacy commands are outside scheduler admission; use `test:auto` for managed concurrency and existing wrappers as fallback.
- Previous failed/retry logs remain under `.tmp/ise-controller/gates/` as historical evidence; no test was skipped, no timeout was inflated, and no assertion was weakened.
