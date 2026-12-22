# R07.2.1 — Independent Review
Two fresh independent domain-agent sessions (`task`, OPG DeepSeek) reviewed the actual diffs read-only; reviewers did not run commands or edit files. Verdicts below distinguish initial findings and re-review after corrections.

## Agent G — fixture and coverage review
Initial verdict: **CORRECTIONS_REQUIRED**
1. HIGH — `e2e/remediation.spec.ts` classified browser-only; test requires `vocab_focus` session from dashboard seed. Fixed: map -> `['browser','dashboard']`.
2. HIGH — `e2e/aa-dashboard-results.spec.ts` classified dashboard-only; pagination expects `Page 1 of 2` requiring extra browser-seeded sessions. Fixed: map -> `['browser','dashboard']`.
3. MEDIUM — map test locked wrong entries and missed drift/edge cases. Fixed: corrected assertions; added existing-unlisted spec, `./`/absolute paths, `--` separator, invalid shard, missing flag value, unknown flag, separate `--project chromium`, ignored subset override.
4. LOW — profile env semantics inconsistent between managed/direct and subset override could downgrade CLI needs. Fixed: direct Playwright/global setup only read profile when `ISE_E2E_MANAGED === '1'` (always full otherwise); managed override only honored for explicit `full`; parser trims.
5. MEDIUM — no runtime evidence for problematic/realtime/full profiles. Addressed: realtime-only navigation-locale passed; explicit full-profile banner passed; corrected remediation test passed; route-matrix+r01-access-api passed. `aa-dashboard-results` line 500 failure reproduced under full profile (pre-existing/independent) and tracked.
Re-review verdict: **APPROVE_WITH_CONDITIONS**
- Verified fixes 1–4; condition: track/confirm aa-dashboard-results pre-existing failure (done: reproduced full and selective, documented in 01/04); Low: run realtime-only successfully (done, 1 passed); Low: map remains manual and lacks automatic drift check (recorded as residual risk).

## Agent H — recovery and ownership review
Initial verdict: **CORRECTIONS_REQUIRED**
1. HIGH — port probe failed open on timeout/non-ECONNREFUSED errors. Fixed: `isTcpPortOpen` accepts only `ECONNREFUSED` as closed; timeout/other errors reject. Normal cleanup `waitForManagedPortsClosed` retries probe failures and returns false at deadline; recovery refuses.
2. MEDIUM — environment generation check fail-open if metadata missing/unreadable; lifecycle did not pass verified generation. Fixed: E2E evaluation requires current generation; recovery refuses missing/malformed metadata; lifecycle passes verified `metadata.generation`.
3. MEDIUM — closed-port scan cannot prove no descendant survived; no quiet confirmation. Fixed: recovery requires 125 ms quiet confirmation; normal cleanup requires 50 ms quiet window across two scans; residual non-listening/slow-boot descendant limitation documented.
4. LOW — probe-failure refusal omitted owner identity. Fixed: probe failures use `recoveryRefusalError` with stale lease/child pid+startTime, phase/database, record path.
5. LOW — R07.2 docs stale about stale-recovery port checks. Addressed: R07.2.1 reports document new behavior; historical R07.2 evidence preserved.
6. LOW — layer inversion (`run-record` importing `test/e2e-managed`). Fixed: moved `isTcpPortOpen`/`probeManagedPorts` to `scripts/test-env/ports.ts`; `e2e-managed` re-exports; `run-record` imports test-env ports.
7. LOW — coverage gaps. Fixed: added probe throw refusal with identity, missing/malformed metadata refusal, quiet confirmation, verified-metadata default path, generation requirement, and default `isTcpPortOpen` open/refused/invalid classification tests.
Re-review verdict: **APPROVE_WITH_CONDITIONS**
- Verified fixes 1,2,4,6,7; remaining conditions: (1) normal cleanup quiet confirmation — implemented after re-review (`waitForManagedPortsClosed` 50 ms quiet window) and verified in V1; (2) document 125 ms heuristic residual risk — done; (3) land R07.2.1 docs superseding stale R07.2 note — done in this report set; (4) add default probe classification unit test — done (`tests/test-env/e2e-managed.test.ts`).
- Open risk recorded: forced `DROP DATABASE` can still terminate sessions of any undetected non-listening descendant; foreign listeners block recovery until operator verification; legacy E2E records without `environmentGeneration` require explicit cleanup.

## Disposition
No material review finding remains unresolved in code; the only open functional observation is the pre-existing `aa-dashboard-results` line 500 failure reproduced under full setup, documented and left untouched as out-of-scope. Independent reviewers did not rerun runtime validation; orchestrator validation evidence is in `04-validation.md`. No owner acceptance claimed.
