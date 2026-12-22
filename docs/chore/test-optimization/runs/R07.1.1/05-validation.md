# R07.1.1 — Validation

**Scope:** targeted hardening validation only. Full `test:unit`, `test:integration`, `test:e2e`, full `test:fast`, Playwright, production builds, Next.js/realtime startup, contracts verification, evidence gate, image builds, package installs, Docker pulls/prunes and historical benchmark suites were not run. Orchestrator owned all runtime commands; domain agents and reviewers executed no runtime commands.

## V0 — Resource and ownership baseline

Captured before t1 creation on 2026-12-22 (Asia/Jakarta):

- Branch `test-optimize`, HEAD `175debdb04ec293fe84f6fe3f741f5056e2899dd7d07507c446af82c029633c7`; working tree had only pre-existing review ZIPs untracked.
- t1 status: `classification: absent`, `lease: none`; state root `~/.local/state/i-serve-test-env` existed (0700) with empty `leases/` and `locks/`; no t1 containers, volumes, networks, metadata or secrets.
- Pre-existing developer containers remained unchanged and healthy: `iserve-foundation-postgres-dev-1` (5434, ~84 MiB), `iserve-foundation-garage-dev-1` (3900/3903, ~31 MiB), `iserve-ui-refinement-postgres-dev-1` (5534, ~171 MiB), `iserve-ui-refinement-postgres-test-1` (5533, ~288 MiB), `iserve-ui-refinement-garage-dev-1` (3910/3913, ~34 MiB). Other stopped containers/images were untouched.
- Active listeners: only existing developer/Docker/tool listeners (5434, 3900, 3903, 5533, 5534, 3910, 3913); no 5600–5799 or test app/realtime listeners.
- Host: macOS arm64, 8 logical CPU / 16 GiB; vm_stat free ~116 MiB (7411 pages × 16 KiB); swap 3077.94 MiB used / 4096 MiB total / 1018.06 MiB free; root disk 36 GiB available (93% used); Docker allocation 3.825 GiB.
- No developer database was queried or mutated; no pre-existing resource was reset.

## V1 — Focused pure regression

| Invocation | Result |
|---|---|
| `bun test tests/test-env` after initial integration | 137 pass / 0 fail / 554 expect across 15 files (2.53 s wall) |
| `bun run test:fast -- tests/test-env/compose.test.ts tests/test-env/locking-concurrency.test.ts tests/test-env/runner-recovery.test.ts tests/test-env/lifecycle.test.ts tests/test-env/locking.test.ts tests/test-env/lease.test.ts tests/test-env/ownership.test.ts` | 89 pass / 0 fail / 390 expect across 7 files (1.86 s tool time); fast allowlist verified |
| `bun test tests/test-env` after review corrections and shutdown-controller tests | **143 pass / 0 fail / 587 expect across 16 files** (2.07 s wall) |
| `bun test tests/test-env` after cleanup-helper extraction and final tests | **149 pass / 0 fail / 610 expect across 17 files** (1.64 s) |
| `bun test tests/test-env/runner-shutdown.test.ts` | 6 pass / 0 fail / 19 expect (195 ms) including a real unresponsive child killed after bounded grace |

Coverage highlights: cross-process lifecycle lock mutual exclusion, stale-lock reclamation races, old-handle release with wrong token, lease CAS clearing, malformed metadata fail-closed, structured/malformed Docker port parsing, missing/foreign/mismatched ownership evidence, run-record guard/CAS and recovery decision matrix, malformed/ambiguous record refusal, bounded child shutdown/repeated signals/KILL escalation.

Failures/corrections during V1:
- Typecheck found `sleep()` in `locking.ts` missing its returned promise; fixed.
- Our review-fix changed child-phase validation; four tests still used `cleanup`/`child` with null child or a mismatched fallback resource name; tests were updated to the new fail-closed expectations (explicitly no weakening).
- Shutdown-controller test initially expected a repeated SIGTERM to be forwarded instead of the original SIGINT, and signalled the real child before its handler registered; corrected expectation to re-forward the original signal once and added deterministic child readiness before signalling.

## V2 — Single t1 startup

`bun run test:env:up t1` exited 0 in **7.05 s**: generation `3f2ad37f`, environment `iserve-testenv-t1-fd4ffe57-3f2ad37f`, PostgreSQL `127.0.0.1:5600->5432/tcp`, Garage disabled (lazy), no lease. `status` showed `ready`; `doctor` returned ok with ownership/labels, loopback bindings, secrets parity and PostgreSQL identity `7721907099271270443`; structured `docker inspect` returned the expected loopback binding. The same t1 instance was reused for all later live validations; no second `up`, no Garage start, no reset during testing.

## V3 — Controlled interruption and recovery

A temporary disposable probe test (`tests/v3-interrupt-probe.test.ts`, removed after validation) wrote its PID, SMTP port and ephemeral DB name after startup and held for 30 s. A temporary harness (removed after validation) invoked `bun scripts/test/run-suite.ts unit ...` with `ISE_TEST_ENV=t1` so the runner PID and direct child were explicitly known, and signalled only that runner PID.

| Scenario | Observed result |
|---|---|
| SIGINT while active | Runner exit `130`; runner gone; direct child dead; disposable DB (final run `iserve_qa_unit_mxxxm8o53nip_test` / rerun `iserve_qa_unit_mxxx...`) dropped; SMTP listener closed; lease `none`; run record `null`. |
| SIGTERM while active | Runner exit `143`; runner gone; direct child dead; disposable DB dropped; SMTP closed; lease `none`; run record `null`. |
| SIGKILL while active | Runner exit `137`/signal `SIGKILL`; runner gone; direct child **alive**; SMTP closed with parent; disposable DB (final rerun `iserve_qa_unit_mxxxri4tyypm_test`) **remained**; lease `stale`; run record retained with phase `child` and child PID/startTime. |
| Next runner while orphan child alive | Exit `1`; fail-closed diagnostic named recorded child pid/startTime, stale lease owner, run record path and left lease/record/DB unchanged; old DB still present. |
| Stop verified orphan child, then next runner | Child stopped after verified PID/startTime; next runner exited `0`, recovered/dropped old DB (`oldDatabasePresent:false`), ran `tests/test-env/config.test.ts` (6 pass), cleared lease (`none`) and run record (`null`). |
| Repeated SIGINT/SIGTERM/SIGINT while active (inline repeat script) | Exit `130`; single cleanup; direct child dead; old DB dropped; lease `none`; run record `null`. |
| SIGINT during early setup (very soon after spawn) | Exit `130`; lease `none`; run record `null`; no disposable DB left; no resources created. |

V3 was rerun after the shutdown-controller refactor; results were identical. The user-visible runner logs were sanitized; no secrets printed. No OMP process, shell, shared process group, developer service or unrelated PID was signalled. Only the verified disposable probe child was stopped after recording the SIGKILL post-crash state.

## V4 — Targeted database regression

`ISE_TEST_ENV=t1 bun run test:unit -- tests/banners/banners-service.test.ts tests/banners/banner-image-service.test.ts`:

- Pre-refactor run: **11 pass / 0 fail / 58 expect**, 2.724 s tool wall (Bun internal 1.93 s), ephemeral DB `iserve_qa_unit_mxxx9qnf33qp_test`; dropped; lease none.
- Final post-review-cleanup-helper run: **11 pass / 0 fail / 58 expect**, **2.541 s** tool wall (Bun internal 1.86 s), ephemeral DB `iserve_qa_unit_mxxxryo3ncpo_test`; dropped; status `ready`, lease none; mock storage/SMTP behavior retained. Earlier post-refactor run took 2.504 s.

No test failures or skips; no unrelated DB suite run.

## V5 — Lightweight overhead attribution

Temporary script measured each component against running t1; results in `06-overhead-measurements.csv`. Directly measured medians: lifecycle lock acquire+release 3.735 ms (includes `ps` process identity), lease acquire+release 3.692 ms, metadata+secrets registry read 0.050 ms, `verifyOwnership` (Docker inspection) 166.507 ms, `verifyPostgresReady` identity 6.259 ms, `acquireRunnerContext`+release 265.412 ms. Final V4 total invocation 2.541 s (child Bun tests 1.86 s internal; earlier post-refactor 2.504 s). `acquireRunnerContext` includes ownership inspection, PG identity and lease; those are not additive with the separate component rows. Historical R06.1 2.678 s and R07.1 3.102 s observations are under different conditions and are not used to claim a regression or speedup. No permanent instrumentation was added.

## V6 — Static validation

| Check | Result |
|---|---|
| `bun run typecheck` | 0 errors (final after code edits) |
| Targeted ESLint (`scripts/test-env`, `scripts/test/run-suite.ts`, `scripts/test/runner-shutdown.ts`, `scripts/test/test-env-runner.ts`, `scripts/test/fast-suite.ts`, `tests/test-env`) | 0 errors, 0 warnings after removing unused test variable |
| Targeted Prettier check | Changed files formatted and pass |
| `git diff --check` | Pass (final run after all changes) |

Final static checks are rerun after documentation edits; any failure is recorded below.

## V7 — Final cleanup

Final cleanup restored the initial t1 absent state:

- `bun run test:env:reset t1 --confirm` exited 0 (`changed`); repeat `bun run test:env:down t1` exited 0 (`unchanged`); `status t1` reported `classification: absent`, `lease: none` (exit 1 expected for absent).
- Removed run-created `locks/t1.guard`, `leases/t1.guard`, `runs/` guard/record artifacts; state root remains 0700 with only empty `locks/` and `leases/` directories, matching the initial baseline.
- Docker audit: zero containers, volumes or networks with label `com.iserve.test-env.owner=1`; no listeners on 5600–5799; no probe/runner processes remain (`pgrep` empty).
- Developer containers unchanged and healthy: foundation postgres 5434, foundation garage 3900/3903, ui-refinement postgres 5534/5533, garage 3910/3913. No developer resource was started, stopped, reset or mutated.
- No temporary validation probe/harness or instrumentation remains in the tree (`tests/v3-interrupt-probe.test.ts` and `/tmp` harnesses deleted).

## Not run / not claimed

Full suites, Playwright, production build/artifacts, Next/realtime/E2E standby, Garage storage smoke, t2/t3, Docker image builds or pulls, broad contracts/evidence gates and historical benchmark reruns were not run. R07.2 application infrastructure was not implemented.
