# S4 - Security and Database Impact (R05)

Campaign: FINAL-PERFORMANCE-ACCEPTANCE (2026-12-23)
Repository: `/Users/septianpadli/MyData/SoftwareDev/i-serve-ui-refinement`
Frozen HEAD: `25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178` (tree `6e0c203200cc701e1ce9739a36f348d6d224f9ca1baa795cb794a3ece036ce47`)
Baseline B: `bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f` (tree `2ee33409d1ba...`)
Measured candidate C: `cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d` (tree `afce72c5864d...`)
Previous measured F: `13d7f482a89a69a1d98a39a5a5c85d5d588d8d8c2d3df109d67428c60dd8d1c7` (tree `6e93444a40a8...`)
Mode: READ-ONLY. No tests, builds, benchmarks or servers were run. This report was produced from Git objects, source, and preserved private run2 evidence.

## 1. Provenance that was checked

- `git merge-base --is-ancestor`: B is an ancestor of HEAD (YES) and C is an ancestor of HEAD (YES). B vs HEAD is therefore a same-lineage comparison, not a cross-branch splice.
- C is a descendant of validated source `819db6281375cc83244d4aeb84a0488a8d64848d3d8dc1f31ead29977412ab5f`: run2 `source-integrity.json` records main HEAD `819db62` and `trackedDiffAgainstAfterRef` containing only `docs/chore/caching-refinement/post-merge-closure/*` documentation. C therefore moves HEAD identity, not the measured runtime.
- Run2 R05 actually measured: `measurement-execution.json` shows before commit `f4e7c914...` (the R04-complete R05 baseline, not B) and after commit `cae39ad...` (C). `environment.json` records repository head `819db62`, `beforeRef`/`afterRef` f4e7c91/cae39ad, identical lockfile SHA-256 for head/before/after (`2640af91...`), mock AI/storage, loopback SMTP port 1, realtime not started, and dedicated loopback Postgres 5550 (`iserve-r05-postgres`).
- Harness defaults live in `scripts/benchmark/r05/lib.ts:10-17`; the run environment overrode resolved refs to f4e7c91 and C, as recorded above.

## 2. Existing defensive security tests (file references)

| Area | Tests | What they prove |
|---|---|---|
| Access validation / authorization | `tests/integration/access-api.test.ts:467-824` | Unauthenticated and inactive callers denied without caching; Student and Lecturer scopes; mixed permitted/denied/unknown/unpublished/disabled identifiers; Lecturer may see other Students' results while Student ownership stays opaque; combined vs separate requests match; revision changes with availability; malformed, oversized and over-limit groups rejected; shared content rows loaded once; opaque revisions match the pre-refactor implementation; catalog page-scoped revision. |
| Cache isolation and batching | `src/lib/query/access-batch-context.test.ts:16-20`, `src/lib/query/access-batch.test.ts:82-741` | Account, role, session, navigation and trigger contexts never share a key or batch; deterministic dedupe/sort; URL cap splitting without dropping identifiers; malformed or missing snapshots rejected; mixed permitted/denied never false-grants; abort of one subscriber cannot poison another; previous-visit abort cannot apply a late response to the next visit; bounded queue/concurrency. |
| Prefetch and polling safety | `src/lib/query/intent-prefetch.test.ts:18-171`, `src/lib/query/assessment-polling.test.ts:106-363` | Hidden tabs, offline, save-data, reduced-data and slow networks skipped; expired prefetched data discarded; failed prefetch removed; polling dedupes, aborts on unmount, stops on terminal status, honors Retry-After, and stops on session invalidation. |
| Invalidation / stale content | `e2e/r01-caching.spec.ts:53-169` | Warm navigation still runs mandatory access validation; validation failure hides cached restricted content and recovers without refetch; logout/account switch never leak the previous cache; Lecturer availability change invalidates the warm Student unit revision. |
| Session isolation and guards | `e2e/fh14-session-isolation.spec.ts:66-179`, `e2e/auth-guards.spec.ts:52-210`, `tests/auth/auth.test.ts:248-758` | Cross-tab logout; delayed previous-account response cannot overwrite the next account; failed sign-in cleanup; offline protected content hidden. Anonymous redirect; both role directions denied, including deep routes; inactive Student denied and recovers; identity without profile fails closed. Seven-day session / 24-hour refresh / no cookie cache; cookie namespace isolation; secure flag from URL scheme; body caps; forged role ignored; untrusted origin rejected; logout invalidates; unapproved identity mutation endpoints blocked. |
| Realtime | `tests/realtime/gateway.test.ts:462,2520,2839` | Bad origin, missing cookie, wrong owner, ticket replay and timeout rejected; stale objective compare-and-set cannot overwrite newer state; cancel purges evidence; connection-epoch takeover supersedes; max duration enforced. |
| Content confidentiality | `tests/learning-content/student-answer-key-confidentiality.test.ts`, `tests/learning-content/units-scenarios-api.test.ts:160-745` | Answer keys never exposed in public/Student projections or pre-submission session responses; role boundaries; draft/publish/redaction lifecycle. |
| Synthetic isolation | R05 `environment.json`; `scripts/benchmark/r05/lib.ts:130-160` | Mock AI modes, mock storage, loopback SMTP stub, dedicated loopback test databases, repository guard rejecting non-test names / non-loopback hosts / `DATABASE_URL` equality. |

## 3. Database/query changes B->HEAD and C->HEAD relevant to R05

B->HEAD spans the whole caching refinement (245 files, +92212/-1075 per `git diff --stat bb7e2df 25a04e0`) plus later conversation work. C->HEAD is 74 files, +41252/-254. R05-relevant C->HEAD changes:

- `src/features/learning-content/readiness.ts` (+8): readiness now also reports `verifiedFactDependencyIssues(...)` for conversation configs. Callers are readiness/write paths (`src/features/learning-content/activity-config-service.ts:1518`, `scenario-service.ts:934,982`, `unit-service.ts:858,900`), not the dashboard/results read queries.
- `src/features/learning-content/activity-config-service.ts`: normalizes `closing` and `verifiedFactKeys` into objective rules and rejects invalid conversation verification dependencies with 422 on config writes.
- `src/features/learning-content/verified-fact-dependencies.ts` (new), `src/contracts/dto/configuration.ts`, generated API types and `docs/contracts/*` conversation schemas/fixtures: contract surface for the above.
- Conversation runtime: `objective-evaluator.ts` (+591), `session-runtime.ts` (+484), `session-lifecycle.ts` (+110), `prompt-assembler.ts`, `realtime-client.ts`, `realtime/server.ts` (+8), `gemini-live-adapter.ts`, `mock-live-adapter.ts`, new `objective-tool.ts`/`pcm.ts`.
  - `session-lifecycle.ts` adds an `UPDATE app.conversation_sessions ... WHERE objective_outcomes = expected` compare-and-set with `objective_schema_version`, and session activation now selects `objectiveSchemaVersion` (same query, extra column).
  - `realtime/server.ts` adds `beforeActivate` supersede of a previous runtime for the same session.
- Seeding: `e2e/support/seed-practice.ts` (+50, conversation simulation facts/events/objective rules including `closing`), `scripts/database/fixtures/unit-02-taking-order.ts`, `unit-05-handling-complaint.ts`, `scripts/database/seed-content.ts`.
- Not changed C->HEAD: `scripts/benchmark/r05/**`, production `src/lib/query/**` (only `foundation.test.ts` formatting), dashboard/results/access route trees, `src/worker/**`, `tests/results/**`, `tests/integration/access-api.test.ts`, `docs/DATABASE.md` schema documentation. The R05 `source-integrity.json` also records harness script hashes for the measured run.

Consequence: read-path R05 objectives are insulated, but conversation activation/writes and readiness validation changed, so practice-start and concurrency behavior cannot be assumed byte-identical.

## 4. Targeted R05 verification scope for HEAD

Deterministic R05 objectives from run2 at C (scale 1000 unless noted): dashboard SQL 19->17; results page/filtered 5->4 at all scales; results deep 5->5 at scale 6 and 5->4 at 100/1000; empty-deep 5->5 retained; recompute SQL 13->3, rows 2397->290, shared blocks 8321.4->323.0, exec 7.844->5.072 ms, wall 16.053->8.672 ms; six statistics-table semantic checksums identical; 36/36 flow comparisons HTTP 200 with 0 failures. Browser rows: 1175 valid / 0 failed per side; targeted probes 31/31 (5 reps). Scale fixture checksums matched before/after at 100 and 1000 (deterministic seed 20261220 in `scripts/benchmark/r05/seed-scale.ts`).

Classification for frozen HEAD:

| Class | Scope | Reason |
|---|---|---|
| REUSE_VALID | Deterministic read-path objectives: dashboard SQL, results page/filtered/deep SQL, recompute SQL/rows/blocks/timings, six semantic checksums, 36/36 flow status, scale fixture determinism | After snapshot is exactly C. Measured read/query modules and `scripts/benchmark/r05/**` are unchanged C->HEAD. Schema/index unchanged. |
| REUSE_PARTIAL | All latency p50/p95/RPS, EXPLAIN buffers, the three latency-watch step rows, catalog/practice access+SQL counts | Same host/container and single fixed-order run; C->HEAD changed readiness and conversation runtime. Latency is diagnostic only, never a standalone regression proof. |
| RERUN_REQUIRED | Targeted browser probes (catalog/practice/history/auth freshness, 31 probes) | C->HEAD changed catalog readiness, conversation activation/persistence and seeded conversation config. |
| RERUN_REQUIRED | R03-style concurrency recheck (4-worker RPS plus gateway concurrency) | New objective CAS write path and realtime supersede behavior; gateway tests themselves changed (+2011/-... lines). |
| RERUN_REQUIRED | Full E2E / integration / contract verification before claiming HEAD fully accepted | P01.2 gates (157 E2E, 57 integration) covered runtime `621627a`, not HEAD; HEAD merged later conversation commits and contract schema changes. |
| NOT_APPLICABLE_WITH_REASON | Historical `docs/chore/caching-refinement/r05-evidence/` aggregate; F1 R04 latency findings | Historical R05 remains UNVERIFIED under D02; R04/F1 measurements are a different benchmark and do not substitute for R05. |
| BLOCKED | Strict frozen-protocol R04 F1 acceptance at HEAD | Owner disposition of the two `INVESTIGATE` checks is pending (post-merge-closure 09/10 NO-GO). Not an R05 blocker. |

Minimal recommended commands for HEAD (not executed here; isolated DB/slot required):

```bash
cd /Users/septianpadli/MyData/SoftwareDev/i-serve-ui-refinement
# 1. targeted read-path and access tests (t1 slot)
bun run test:auto -- --max-workers 2 tests/results/dashboard-aggregates-api.test.ts \
  tests/results/results-statistics-api.test.ts tests/results/lecturer-results-search.test.ts \
  tests/results/export-security.test.ts
ISE_TEST_ENV=t1 bun run test:integration -- tests/integration/access-api.test.ts
# 2. R05 targeted browser probes at HEAD (dedicated iserve-r05-postgres:5550)
bun scripts/benchmark/r05/ensure-postgres.ts
bun scripts/benchmark/r05/build-snapshot.ts after
bun scripts/benchmark/r05/init-db.ts after
bun scripts/benchmark/r05/run-snapshot.ts after --mode seed
bun scripts/benchmark/r05/seed-scale.ts after
bun scripts/benchmark/r05/seed-workload.ts after
R05_TARGETED_REPS=5 bun scripts/benchmark/r05/run-snapshot.ts after --mode targeted
# 3. concurrency recheck
bun run test:auto -- --max-workers 1 tests/realtime/gateway.test.ts
bun run test:integration
# 4. merged-conversation regression before accepting HEAD
bun run contracts:verify && bun run contracts:test
bun run test:e2e
```

## 5. Does run2 R05 on C apply to HEAD?

Yes for the deterministic R05 objectives, partially for latency, and not yet for browser/concurrency acceptance.
Evidence: run2's after worktree was C (`measurement-execution.json`), C is an ancestor of HEAD, and C->HEAD leaves the R05 harness and the measured read/query modules unchanged (section 3). The database schema/index and Postgres version used by R05 are unchanged in that range. The profile fixtures are regenerated from HEAD code and their scale checksums are deterministic, so a HEAD run would reproduce the same scale data fingerprint.

The limits are real: C->HEAD adds objective compare-and-set writes, realtime supersede, and conversation verification readiness, and it changes conversation seed JSON. Those touch practice-start/conversation paths and the browser probes, so the 31/31 targeted result and RPS numbers must be re-established at HEAD. Latency deltas from run2 are not decision-grade in either direction (single host, fixed B->C order, known p95 noise).

## 6. Broader verification needs

1. Owner disposition of the two F1 `INVESTIGATE` checks, or authorization for a corrected candidate/measurement. Until then the campaign remains NO-GO for strict performance acceptance (post-merge-closure `09-residuals.md`, `10-final-verdict.md`).
2. HEAD-level regression: the P01.2 full E2E (157/157) and integration (57 pass/2 skip) ran at `621627a`; HEAD includes later merges (`d91de07`, `fe071bc`, `25a04e0`). Re-run contracts, integration and E2E at HEAD or carry an explicit partial-reuse classification.
3. R05 targeted probes and concurrency recheck as in section 4.
4. Keep historical R05 aggregate UNVERIFIED (D02) and keep the inherited R02/R04 hardGate FAILs attributed to the baseline, not to this candidate.

## 7. Evidence limits

- No test, build, benchmark, server or offensive test was run in this task, per the READ-ONLY instruction.
- Deterministic comparisons come from preserved run2 private evidence, not a fresh HEAD measurement; the recommended commands are the way to confirm them.
- The run was single-host (Apple M1 Pro), fixed-order, with realtime not started for the R05 REST scenarios; concurrency and browser behavior are only partially covered.
- This review did not re-read all 1175 raw R05 rows or the full run2 reviewer corpus; it relied on the aggregate, execution, environment, source-integrity and committed closure documents.
- Tree IDs were read with `git rev-parse`. C's exact content relative to `819db62` is taken from `source-integrity.json` (documentation-only diff); that file's main diff was partially truncated when read.
