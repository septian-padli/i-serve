# RUN 4 Engineering Report

## 1. Outcome

- Base parent: `423cbc48931e1beb1d9b0e83d1fcf172bc3ce2cdea415e86dd94539a5f2e22ea` (`conversation-production`, clean, remote HEAD matched at preflight).
- Implemented P10 server-side research consent ledger + fail-closed real-session gates; P11 synthetic CSV export allowlist/headers/audit hardening and boundary tests; P16 student result-state projection tests; P17 lecturer monitoring independent reconciliation tests; added ADR-108 and DATABASE §15.
- All decoded evidence below was produced offline against loopback disposable PostgreSQL (`iserve-qa-pg` on `127.0.0.1:5610`, `postgres:18.3-trixie`), mock AI/speech/TTS, mock storage, loopback SMTP stub and isolated ephemeral databases. Owner `.env`/dev DB/foreign `t1`/`t2` slots untouched.
- Verdict: **RUN 4 PARTIALLY VERIFIED OFFLINE** (core server/DB invariants verified; dedicated browser/cross-domain gaps remain; real academic/privacy decisions open).

## 2. Changed implementation

| Area | Files |
| --- | --- |
| P10 consent schema/migration | `src/infrastructure/database/schema/consent.ts`, `index.ts`, `drizzle/0019_research_consents.sql`, `drizzle/meta/0019_snapshot.json`, `_journal.json` |
| P10 consent policy/enforcement | `src/features/privacy/research-consent.ts`; consent gate after existing policy/rubric gate in `src/features/conversation/session-lifecycle.ts`, `src/features/activity/activity-lifecycle.ts`, `src/features/vocab-focus/vocab-lifecycle.ts` |
| P11 export | `src/app/api/v1/results/export/route.ts` (privacy-safe audit metadata, `nosniff`), `src/features/results/lecturer-results.ts` (`SYNTHETIC_EXPORT_COLUMNS`, `rowCount`) |
| Tests | `tests/privacy/research-consent.test.ts` (5 pass), `tests/privacy/research-consent-lifecycle.test.ts` (2 pass, incl. migration trigger + real conversation gate), `tests/results/export-security.test.ts` (8 pass, expanded boundaries/headers), `tests/results/lecturer-monitoring-reconciliation.test.ts` (5 pass, 89 asserts), `tests/results/student-results-states.test.ts` (2 pass, 59 asserts) |
| Updated existing tests for new consent requirement | `tests/activity/b04-catch-the-point.test.ts`, `tests/vocab-focus/vocab-api.test.ts`, `tests/results/results-statistics-api.test.ts`, `tests/database/database.test.ts` (catalog), `tests/conversation/helpers/sealed-fixture.ts` (additive optional rubric approval for isolated gate test) |
| Test scheduler/manifest | `scripts/test/fast-suite.ts`, `scripts/test/auto-suite.ts`, `tests/test-env/scheduler-inventory.test.ts`, `docs/chore/test-optimization/runs/R08.0/02-test-classification.csv` (221→225 rows; manifest 241→245 entries) |
| Authoritative docs | `docs/DATABASE.md` §15, `docs/DECISIONS.md` ADR-108 |

## 3. Behavior summary

### P10
- `app.research_consents` is append-only (`granted`/`withdrawn`, scope `protected_processing`, policy version, recorder, timestamps); DB trigger rejects UPDATE/DELETE; FK restrict to `user_profiles`.
- Pure evaluator takes latest record for subject/scope/current policy version; missing config (`RESEARCH_CONSENT_POLICY_VERSION`), missing/stale/withdrawn/other-scope/malformed records fail closed.
- Real conversation/activity/vocab creation now requires existing privacy+approved-rubric gates **and** active recorded consent. Synthetic sessions unchanged (server-owned provenance).
- No historical consent backfilled; no real consent wording/retention policy invented (O-07 remains OPEN).

### P11
- `ENABLE_SYNTHETIC_CSV_EXPORT` still default-off; synthetic-only authoritative query unchanged; cap 5,000 rows exact, 5,001 returns `413 PAYLOAD_TOO_LARGE`.
- Explicit column allowlist exported; headers include `no-store`, `nosniff`, request id, attachment filename.
- Formula-neutralization and CSV quoting round-tripped through a real parser; Unicode and empty/one-row/5000/5001 boundaries verified.
- Audit log records only outcome/status/code/format/rowCount; no export contents, names or pseudonym values.
- Real export remains disabled; dictionary/decision list recorded in `csv-data-dictionary.md`.

### P16
- Independent DB test verifies completed genuine `0`, scored value, withheld/failed/not-applicable/pending null finalScore, version pin presence, cross-account 404, history summary (6 total, 2 scored, 2 pendingOrWithheld, 2 failedOrCancelled) and history/detail agreement.

### P17
- Independent SQL expectations reconcile total counts, each assessment status filter, genuine zero inclusion, combined unit/scenario/activity/date filters, literal `%`/`_` search escaping, deterministic `created_at DESC, id DESC` ordering, pagination beyond range, malformed query 422s, and monitoring-to-synthetic-export count/value consistency.

## 4. Verification gates

| Gate | Command (scope) | Result | Metrics | Limitation |
| --- | --- | --- | --- | --- |
| G00 | git rev-parse/status/remote; disposable QA PG start | PASS | clean base; remote matched | none |
| G01 | `bun run format:check` | PASS | all matched files formatted | — |
| G02 | `bun run lint` | PASS | 0 errors, 10 pre-existing warnings | warnings unchanged |
| G03 | `bun run typecheck` | PASS | exit 0 | — |
| G04 | `bun run contracts:verify` | PASS | valid OpenAPI, 10 baseline warnings | no contract changes |
| G05 | `bun run test:fast` | PASS | 1360 pass, 0 fail, 106 files, 8.78s | latency from prior 1355 (+5 new) |
| G06 | `bun scripts/test/run-suite.ts unit` with isolated QA DB | PASS | 2314 pass, 4 skip, 0 fail, 216 files, 171.98s | required synthetic `GOOGLE_CLIENT_ID/SECRET` env for existing Google route tests; without it 4 pre-existing tests fail |
| G07 | `bun scripts/test/run-suite.ts integration` with isolated QA DB | PASS | 57 pass, 2 skip, 0 fail, 7 files, 9.86s | — |
| G12 | `tests/privacy/research-consent{,-lifecycle}.test.ts` | PASS | 5 + 2 pass, 0 fail | — |
| G13 | `tests/results/export-security.test.ts` | PASS | 8 pass, 0 fail | — |
| G14 | `tests/results/student-results-states.test.ts` | PASS | 2 pass, 0 fail, 59 expects | — |
| G15 | `tests/results/lecturer-monitoring-reconciliation.test.ts` | PASS | 5 pass, 0 fail, 89 expects | — |
| G19 | `e2e/run-3-1-browser.spec.ts` (build `16502bccac4d`) | PASS | 1 pass, 27.6s | targeted only |
| G20 | full serialized Playwright (`run-suite.ts e2e`) | PASS on rerun | first run 156 pass/3 fail/1 skip (Google E2E tests lacked OAuth env); targeted `sign-in-methods` with synthetic OAuth env 10 pass; full rerun **160 pass, 0 fail, 0 skip, 10.3m**, exit 0 | synthetic OAuth env required for existing Google E2E; build key `16502bccac4d` |
| G23 | scheduler inventory test | PASS | 9 pass | classification updated |
| G18 | independent review | PARTIAL | one LOW finding R4-LOW-01, deferred with justification; broad review attempts timed out | see `review.md` |
| G24–G26 | commit integrity/evidence completeness | PASS pre-commit | docs complete | final commit/push SHA in final delivery response |

Exact machine-readable rows in [gates.csv](gates.csv).

## 5. Initial failures, root causes and corrections (this run)

1. `tests/privacy/research-consent-lifecycle.test.ts` initially timed out/failed: (a) used literal env property name instead of constant lookup, leaving policy version unset; (b) attempted to UPDATE a sealed rubric fixture (trigger correctly rejected); (c) grant/withdraw timestamps ordered incorrectly. Fixed by bracket env access, added additive fixture `approvedAt`/`approvalReference` applied in same pre-seal UPDATE, and set deterministic decision timestamps.
2. `tests/results/lecturer-monitoring-reconciliation.test.ts` failed on missing started/ended timestamps, deferred subtype triggers, slug length, and pending assessment `assessed_at`; fixed transaction-wrapped subtype inserts, terminal timestamps, 32-char slug suffix, and null `assessed_at` for pending; then 5/5 pass.
3. Export boundary test duplicate `conversation_sessions` insert on second bulk batch: added `ON CONFLICT DO NOTHING`; exact 5000/5001 pass.
4. Existing real-session tests (`b04`, `vocab-api`, `results-statistics-api`) failed after P10 gating added because they only set `ISERVE_PRIVACY_APPROVED`; updated with explicit synthetic test consent and policy-version env (plus verified multi-layer fail-closed order in `vocab-api`). Catalog test updated for new table.
5. Scheduler manifest reconciliation: added 4 new test files to classification CSV (225 rows) and manifest (245 entries); marked env-writing privacy pure test as `env_override`/`conservative_serial`; moved DB tests to exclusive manifest group. 9/9 scheduler tests pass.
6. Full unit initially had 4 Google OAuth route failures due empty local `GOOGLE_CLIENT_ID/SECRET` env (pre-existing environment dependency); reran with synthetic local OAuth env and all pass. First full Playwright run similarly failed 3 `sign-in-methods.spec.ts` Google tests; targeted retry with synthetic OAuth env passed 10/10 and full rerun passed 160/160.

## 6. Remaining work / handover

- Open engineering gaps and researcher/privacy decisions are itemized in [remaining-work.md](remaining-work.md) and [academic-and-privacy-decisions.md](academic-and-privacy-decisions.md).
- No production deployment, real provider call, real participant processing, real export or branch outside `conversation-production` was pushed/performed.
- Delivery status (commit/push/remote verification) is reported in the final response; no follow-up documentation commit is created solely for the push SHA.
