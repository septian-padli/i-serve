# R07.1.1 — Independent Review Record

## Delegation and model topology

- **Main orchestrator:** `9router/fr/deepseek/deepseek-v4.1-flash` (session model).
- **Tier 1 domain agents:** required `9router/opg/deepseek-v4.1-flash`. The session `task.agentModelOverrides.task` was set session-only from the effective blanket `9router/opg/subq-savant-1.4-free` to `9router/opg/deepseek-v4.1-flash` (never persisted); the first spawn attempt with explicit per-call model was rejected preflight (`Per-call model conflicts with task.agentModelOverrides`), matching prior runs, so the session-level override was used. Agent results reported resolved `9router/opg/deepseek-v4.1-flash:low` (A) and `:high` (G); no persistent model config changed, no silent substitution.
- **Tier 2 subagents:** not spawned for R07.1.1. Nested delegation is limited to depth 1 in the current OMP config; domain agents performed their own focused inspection/implementation/test drafting. No subagent was routed to a DeepSeek route.
- **Wave 1:** A (locking/ownership), B (interruption/recovery), C (Docker ownership/ports), D (Next.js build/freshness prep), E (realtime/DB/E2E prep) ran concurrently (peak concurrency 5). Wave 2: fresh independent F (safety review) and G (architecture challenge) ran concurrently with integration/runtime validation.
- **Runtime command ownership:** only the main orchestrator executed tests, typecheck, lint/Prettier, Docker/t1 commands, DB queries, signals and cleanup. Domain agents/reviewers performed static reads/edits only.

## Agent F — R07.1.1 independent safety review

Fresh task agent F, separate from A/B/C authors. Review was read-only static over the actual integrated diff/source/tests.

### Initial verdict: `CORRECTIONS_REQUIRED`

| Finding | Severity | Disposition |
|---|---|---|
| `clearRunRecord` read-then-unlink TOCTOU could delete a newer runner's record after lease handover; recovery clear also unguarded | HIGH | Fixed: run-record write/clear serialized under dedicated `runs/<slot>.guard` flock; token re-checked and unlink inside guarded critical section; runner cleanup clears token-verified record **before** releasing lease; cleanup/record failures retain lease+record. |
| Ambiguous child recovery not fail-closed: phase `child` with null child recovered; cleanup could rewrite `spawning/null` to `cleanup/null` and allow DB drop while child lives | HIGH | Fixed: `validateRunRecord` rejects `phase: 'child'` with null child; `evaluateRunRecovery` refuses null-child records except `setup`; cleanup only records `cleanup` phase when a child identity exists; tests updated to refusal/malformed expectations. |
| Flock guard timeout 2 s shorter than worst-case `ps` probes under guard; acquire inner guard timeout failed instead of retrying until outer deadline | MEDIUM | Fixed: guard default raised to 15 s (covers bounded probes; clearStaleLease one probe), lifecycle acquire passes remaining outer deadline to `withFileLock`. |
| Malformed Docker inspect ownership evidence accepted: empty arrays, non-object entries, missing Name, mismatched resource treated as absent/ok | MEDIUM | Fixed: parser fails closed on empty array/non-object/missing-or-blank Name/response missing requested resource; ownership tests updated. |
| No regression tests exercising shutdown controller/bounded grace/SIGKILL escalation; only constant assertions | MEDIUM | Fixed: extracted `scripts/test/runner-shutdown.ts` used by runner; `tests/test-env/runner-shutdown.test.ts` covers first-signal forwarding, repeated-signal idempotence + single resend + SIGKILL escalation after grace, already-exited child, rejected exit, real unresponsive subprocess killed after bounded grace. Live V3 SIGINT/SIGTERM/SIGKILL rerun after refactor. |

### Follow-up review (first corrections)

Verdict `APPROVE_WITH_CONDITIONS`: blocking findings resolved; conditions: (1) add automated cleanup-ordering coverage (DB drop → record clear → lease release, SIGINT/SIGTERM-with-child, parent SIGKILL live child), (2) stale header comment in run-suite claimed record cleared after lease release, (3) optional second timeout after SIGKILL.

Disposition: cleanup ordering extracted to `scripts/test/runner-cleanup.ts` with `tests/test-env/runner-cleanup.test.ts` covering order, child-not-gone retention, drop failure, record-clear failure, lease failure, no-DB path; header comment corrected; controller now bounds post-SIGKILL wait with `waitForExit(graceMs)`. Live V3 SIGINT/SIGTERM/SIGKILL and V4 banner rerun after these changes. Committed integration test that drives a real database through runIntegratedSuite remains a non-blocking gap (manual live V3 evidence + deterministic unit coverage recorded in `05-validation.md`/`08-known-limitations.md`).

### Final verdict: `APPROVE`

F verified cleanup ordering, bounded post-SIGKILL wait, tests in fast-suite, and found no new concurrency/token/ordering/fail-closed regression. Minor non-blocking gaps noted: cleanup unit tests use false returns rather than thrown clear/lease errors; no direct test for post-SIGKILL timeout branch or rejected exit retention through `runCleanupSequence`.

## Independent architecture challenge (Agent G) — cross-reference

Agent G reviewed R07.2-PREP independently; initial verdict `CORRECTIONS_REQUIRED`, corrections applied to R07.2-PREP docs, final follow-up verdict recorded in `../R07.2-PREP/07-independent-review.md`. G did not review R07.1.1 implementation.

## Review caveats

- F/G reviews were static read-only; runtime validation evidence was produced by the orchestrator and reviewed against source by F.
- No owner acceptance is claimed; external review remains required.
