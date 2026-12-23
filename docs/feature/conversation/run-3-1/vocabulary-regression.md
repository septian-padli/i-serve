# P05 Vocabulary Assessment — RUN 3.1 H4 Regression Evidence

> Scope: R3.1-04 P05-A15 / P05-A19 engineering hardening and H5-I2-07 lock-contention
> characterization. Synthetic fixtures only. A09 real-participant scoring policy remains
> unapproved; no real-provider calls, no persistent transcripts, no new AI generation.

## 1. Transaction/lock behavior under concurrency (I2-07)

`submitVocabAttempt` (`src/features/vocab-focus/vocab-lifecycle.ts`) acquires
`SELECT ... FROM app.practice_sessions WHERE slug = ... AND student_id = ... FOR UPDATE`
and `SELECT 1 FROM app.vocab_session_items WHERE id = ... FOR UPDATE` inside one
transaction, then invokes `speechAdapter.assessSegment(...)` before releasing those locks.

- **Correctness**: bounded. DB-backed two-connection barrier tests show two simultaneous
  attempts on the same item cannot exceed `maxAcademicAttempts`, cannot double-count
  academic attempts, cannot overwrite append-only history, and preserve idempotency-key
  replay. Limit enforcement happens under the session/item lock; there is no overshoot.
- **Contention**: confirmed. The second connection blocks on the session row lock until the
  first provider call finishes and commits. This serializes submissions for one session
  for the duration of the speech provider call (characterized with a deterministic fake
  delay; see `tests/vocab-focus/p05-hardening.test.ts`).
- **Disposition**: DEFERRED_WITH_JUSTIFICATION (same as RUN 3 H5-I2-07). A safe fix requires
  a short reservation plus provider call outside the transaction and a commit-time
  reconciliation of attempt limits, history and idempotency. That is a broader transactional
  redesign than the P05 hardening scope permits; no unsafe reservation redesign invented.

## 2. Regression coverage (DB-backed)

The suite `tests/vocab-focus/p05-hardening.test.ts` exercises real PostgreSQL rows and two
independent `DatabaseClient` connections:

| Area | Cases |
|---|---|
| Concurrency / idempotency | two simultaneous distinct-key submissions at one barrier; concurrent identical-key replay; append-only attempt history and `academic_attempt_no` uniqueness |
| Lock-across-provider contention | deterministic delayed fake adapter; measured serialization of second connection |
| Retry boundaries | below `retryThreshold`, exactly `retryThreshold`, between `retryThreshold` and `minimumScore`, exactly `minimumScore`, above `minimumScore`; exhaustion through `maxAcademicAttempts` |
| Policy fail-closed | malformed persisted policy, unsupported version, invalid threshold combinations, missing sealed columns; worker marks `failed` with `ACADEMIC_POLICY_INVALID`, submit returns `409 ACADEMIC_POLICY_REQUIRED` |
| Withholding / synthetic authorization | non-synthetic session withholds (`finalScore: null`, no feedback usage row); synthetic authorized policy aggregates and releases provisional score with no CEFR level |
| Evidence classification | provider technical failure and insufficient audio vs learner performance (`itemScore: null`, `academicAttemptNo: null`) |
| Aggregation / rounding | configured `aggregation` and half-up `roundingDecimals` applied to the persisted `selected_attempt_id` score per item; full item-history aggregation is **not** implemented in `processAssessVocabJob` (see §4) |
| Projections | student result DTO and lecturer result detail for both synthetic and withheld real sessions |
## 3. Verification commands and results
Environment: `DATABASE_URL=postgres://iserve:iserve@127.0.0.1:5610/iserve_r31_dev`, `TEST_DATABASE_URL=postgres://iserve:iserve@127.0.0.1:5610/iserve_qa_h4_r31_test`, mock AI/TTS/speech/evaluator modes, `NODE_ENV=test`, `ASSET_STORAGE_DRIVER=mock`.
- `bun test tests/vocab-focus/p05-hardening.test.ts` — 9 pass, 0 fail, 131 `expect()` calls.
- `bun test --concurrency=1 tests/vocab-focus/p05-policy.test.ts tests/vocab-focus/vocab-api.test.ts tests/vocab-focus/assess-vocab.test.ts` — 14 pass, 0 fail, 133 `expect()` calls.
- `bun run typecheck` — exit 0 (no errors).
- `bun run format:check` — all matched files use Prettier code style (after `bun run format`).
## 4. Limitations
- All speech and feedback values come from mock adapters; no real speech provider or A09
  academic scoring formula is validated.
- **Deferred worker aggregation limitation**: `processAssessVocabJob` (`src/worker/handlers/assess-vocab.ts`)
  builds `scorableValues` only from `vocab_session_items.selected_attempt_id`, so configured
  `aggregation` modes (`best`, `first`, `latest`, `average`) round the selected item score
  rather than aggregating the full academic attempt history for that item. This is a bounded
  synthetic-only provisional scoring behavior; the academic A09 aggregation formula remains
  unapproved. Future action: after A09 approval, decide whether final aggregation operates on
  selected attempt scores or full attempt history and update the worker accordingly. No
  redesign invented here.
- `e2e/vocab-focus-b05.spec.ts` accepts pending/withheld/null assessment status and does not
  assert a dedicated withheld terminal in the browser (P05-A19 coverage gap persists).
- Confidential research data and real participant audio are never used.
