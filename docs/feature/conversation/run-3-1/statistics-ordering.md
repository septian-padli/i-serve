# RUN 3.1 H2 — R3.1-02 R21-05 statistics ordering correction

**Worktree:** `conv-r31-statistics` (base `e9d94b36`) | **Harness:** local disposable PostgreSQL 18.3, all AI/storage modes mock, no real providers or network.
**Scope:** additive revision-based freshness marker plus shared transaction-scoped advisory lock; no existing table altered, no academic rule changed.

## Defect and baseline (T01, T03)

`processAssessConversationJob` and sibling worker handlers stamped `assessment_results.assessed_at` with transaction-start `now()`. A statistics recompute starting after that timestamp but before the worker commit saw a snapshot without the terminal result and wrote `calculated_at` (statement timestamp) later than the eventual `assessed_at`. Reconciliation checked `calculated_at >= assessed_at`, concluded the aggregate was fresh, and never re-enqueued statistics; the terminal result was permanently missing from every statistics grain.

Baseline evidence from `tests/run-3-residuals/r21-05-assessed-at-ordering.test.ts` (H5 characterization, before the fix): with an uncommitted `withheld` terminal result whose `assessed_at` was 2 seconds behind the statistics snapshot, `calculated_at > assessed_at`, `withheld` was absent from `status_counts`, and `reconciled.enqueuedStatistics === 0`. That failing behavior is preserved as a comment in the test's `REGRESSION GUARD`, and its assertions now assert corrected behavior (`applied_revision < statistics_revision`, enqueue attempted and recorded as `failed` when the test boss rejects).

## Mechanism (T04, T17)

Freshness is a commit-ordered sequence number, not an application wall clock:

- Additive sequence `app.assessment_statistics_revision_seq` (`bigint`, non-transactional).
- `assessment_results.statistics_revision` + `statistics_revision_at` (nullable, paired by `assessment_results_statistics_revision_chk`: both null or both non-null, positive revision, `assessed_at` present). Index on `statistics_revision`.
- All six statistics tables get `applied_revision bigint NOT NULL DEFAULT 0` with `>= 0` check.
- `terminalAssessmentStatisticsRevision` in `src/features/statistics/statistics-service.ts` is spread into every terminal `assessment_results` write in `assess-conversation.ts`, `assess-activity.ts`, `assess-vocab.ts`, and `scripts/database/seed-assessments.ts`.
- `queryGroupedAggregateSources` computes `applied_revision = max(statistics_revision)` visible to the **same MVCC snapshot** as `source AS MATERIALIZED` and persists it with all six grains in one statement.
- `reconcileConversationAssessments` checks `applied_revision >= statistics_revision` per grain instead of `calculated_at >= assessed_at` and orders by `statistics_revision`.

Why this is immune to ordering and clock skew: an uncommitted write can consume revision `k` while a concurrent statistics snapshot sees only committed revisions `< k` and records `applied_revision < k`. The committed terminal row carries `k`, so reconciliation always sees a lower `applied_revision` on at least one grain regardless of `assessed_at`, `calculated_at`, timestamp ties, sub-millisecond DB precision, or application clock skew. Because `max()` is evaluated in the same statement/snapshot as the source rows, a later commit can never be credited to an earlier snapshot.

### M0 out-of-order commit guarantee (advisory lock)

Sequence allocation order is not commit order: T1 could update row R1 with `statistics_revision = 1` (uncommitted), T2 update R2 with revision 2 and commit, statistics recompute record `applied_revision = 2`, then T1 commit R1 with revision 1 and be permanently skipped. To close this, every terminal assessment write transaction and `recomputeStatisticsForSession` acquire the same transaction-scoped PostgreSQL advisory lock `pg_advisory_xact_lock(STATISTICS_ORDERING_LOCK_KEY)` (`7_319_482_611`) at transaction start, before reading rows, allocating revisions, or taking the aggregate snapshot, and hold it until commit. The lock makes revision allocation order equal to commit order and makes each statistics snapshot see all previously committed terminal revisions. Provider calls happen outside these DB-only transactions, so the lock is never held across external work.

## Transaction guarantees, performance, recovery (T20)

- **Atomicity:** terminal status, scores, `assessed_at`, and `statistics_revision` are written in the worker's existing transaction; if that transaction rolls back, the revision gap is harmless (sequence values are never required to be contiguous). All six aggregate upserts happen in one SQL statement with the snapshot's `applied_revision`, so no grain can be half-updated.
- **Lock scope and bounded waits:** the shared `pg_advisory_xact_lock` is transaction-scoped, released automatically on COMMIT/ROLLBACK (including worker crash/connection loss), and serializes only the short DB-only terminal commit and statistics snapshot sections. No application-level lock or unbounded wait is introduced; PostgreSQL's normal lock queue applies. Lock acquisition order is fixed (advisory lock first, then row locks), avoiding deadlock with other handlers. Tests use deterministic barriers with explicit 10 s / 30 s timeouts, never sleeps or unbounded waits.
- **Performance:** terminal commits across workers serialize on one advisory lock for the duration of a short DB-only transaction; statistics snapshots serialize with them. This is a global lock on a low-volume research workload (assessment completions and statistics recomputes), not on provider calls or session interactions. There is also one `max(statistics_revision)` aggregate over the indexed `statistics_revision` column in the already-existing grouped recompute statement; six new `bigint` columns with default 0; one b-tree index on `assessment_results.statistics_revision`. No change to the source-row materialization shape.
- **Recovery (P14 preserved):** failed statistics enqueue is still retried by `reconcileConversationAssessments`, now driven by `applied_revision` rather than wall-clock comparison. Pending/stale-processing assessment claims still go through `enqueueAssessConversation` with `processing_revision` guards unchanged. `pg-boss` `singletonKey: stats:<sessionId>` prevents duplicate recompute jobs; recompute itself is idempotent.

## Migration

`drizzle/0017_statistics_ordering_revision.sql` is isolated and additive only: creates the sequence, adds nullable columns to `assessment_results`, adds `applied_revision` to six statistics tables, adds one index and check constraints. No unrelated table is modified. If H1 also generates `0017`, integration renumbering resolves the collision. `drizzle/meta/0017_snapshot.json` and `drizzle/meta/_journal.json` correspond to this migration.

## Verification

`tests/run-3-residuals/r21-05-statistics-ordering-h2.test.ts` uses three independent DB pools (`statsDb`, `assessmentSql`, `sharedSql`) plus dedicated single-connection pool pairs for concurrent writers, with promise-driven deterministic barriers (10 s arrival timeout; no sleeps) covering:

- T01/T02/T03/T04/T06/T14/T15: uncommitted terminal result with `assessed_at` behind `calculated_at`; enqueue failure detected; recompute reflects the `withheld` result exactly once; repeated reconciliation idempotent.
- T07/T18/T15: two independent connections contend on `STATISTICS_ORDERING_LOCK_KEY`. A `pg_stat_activity` barrier confirms connB is blocked on the advisory lock while connA holds it and commits revision 1 first, then connB commits revision 2. Each student's aggregate has exactly one `completed` and one score; repeated reconciliation is idempotent. This proves the M0 out-of-order commit counterexample cannot occur under the lock.
- T08/T09/T10/T11/T12/T13/T16/T17/T18: real worker terminal write, `withheld`/`failed`/`not_applicable`, stale worker replay (`already_terminal`), repeated statistics recompute, timestamp tie equal to `calculated_at`, enqueue failure/recovery via reconciliation detection.

Commands (env: disposable local PG on `127.0.0.1:5610`, mock AI/storage, `BETTER_AUTH_SECRET` set for `test:integration`):

| Command                                                                                                                                                                                                                                              | Exit | Result                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ---------------------------- |
| `bun run typecheck`                                                                                                                                                                                                                                  | 0    | clean                        |
| `bunx prettier --check <10 changed TS files>`                                                                                                                                                                                                        | 0    | clean                        |
| `bun run test:integration -- tests/run-3-residuals/r21-05-assessed-at-ordering.test.ts tests/run-3-residuals/r21-05-statistics-ordering-h2.test.ts`                                                                                                  | 0    | 5 pass, 0 fail, 46 expects   |
| `bun run test:integration -- tests/run-3-residuals/r21-05-assessed-at-ordering.test.ts tests/run-3-residuals/r21-05-statistics-ordering-h2.test.ts tests/run-3-residuals/r21-03-04-withheld-statistics.test.ts tests/worker/assess-recovery.test.ts` | 0    | 19 pass, 0 fail, 147 expects |
| `bun run test:integration -- tests/results/results-statistics-api.test.ts tests/results/dashboard-aggregates-api.test.ts`                                                                                                                            | 0    | 11 pass, 0 fail, 272 expects |
| `bun test --concurrency=1 tests/database/database.test.ts`                                                                                                                                                                                           | 0    | 42 pass, 0 fail, 246 expects |
| `bun run test:integration -- tests/statistics tests/worker tests/run-3-residuals`                                                                                                                                                                    | 0    | 29 pass, 0 fail, 250 expects |

## Limitations

- Direct `bun test` without `BETTER_AUTH_SECRET` / SMTP preload fails `signUp` with 503 (test harness setup, unrelated to this change); the `test:integration` wrapper supplies the required environment.
- No real AI providers, production build, Playwright, or `t1`/`t2` shared slots were used.
- Benchmark seed scripts under `scripts/benchmark/` still insert historical synthetic terminal rows without `statistics_revision`; they do not drive reconciliation except through explicit `recomputeStatisticsForSession` calls, which still compute correct aggregates, but their stats rows remain at `applied_revision = 0`.
