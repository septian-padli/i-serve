# R06.0 — Review Handoff

**Branch / worktree:** `test-optimize` in existing dedicated worktree (no new worktree/clone)  
**Starting HEAD:** `f06a70d6d220c29274835b5b707d595db4fe930b2c14122cb8e426187a1a3c9d`  
**Documentation commit:** one local documentation commit containing `docs/chore/test-optimization/runs/R06.0/` and the four minimal planning updates (`roadmap.md`, `state.md`, `baseline.md`, `decisions.md`); its final SHA is recorded in `MANIFEST.md` inside `ISE-TEST-OPTIMIZATION-R06.0.zip` and in the final handoff response. No executable source or test change is committed; no push/PR/deploy.

## Exact profiling invocation count and commands

**5 targeted invocations** (no broad suites, no directory selection, no Playwright, no build, no typecheck/lint/format/contracts/evidence/Docker/Garage/provider calls). Each invocation used the existing safe wrapper `bun scripts/test/run-suite.ts unit ...` via local timing driver `.tmp/r06/run-one.ts`, which derived `TEST_DATABASE_URL` from local `DATABASE_URL` by changing only the database name to loopback test-named `iserve_r06_test` (no credentials printed) and set `R06_PROFILE=1` / `R06_EVENT_DIR=.tmp/r06/events/<inv>`.

Internal child command form (same for every invocation, with listed files and JUnit output path):

```text
bun run test:unit -- --reporter=junit --reporter-outfile=.tmp/r06/junit/<INV>.xml <explicit test files>
```

| # | Driver command (secrets/connection URLs omitted) | Expanded files | Exit | Command wall (ms) | Result (pass/fail/skip) |
|---:|---|---|---:|---:|---|
| 1 | `bun .tmp/r06/run-one.ts R06-INV-01 S1 tests/health/readiness.test.ts` | `tests/health/readiness.test.ts` | 0 | 3875.665 | 8 / 0 / 0 |
| 2 | `bun .tmp/r06/run-one.ts R06-INV-02 S2 tests/auth/invitations-routes.test.ts` | `tests/auth/invitations-routes.test.ts` | 0 | 2765.338 | 21 / 0 / 0 |
| 3 | `bun .tmp/r06/run-one.ts R06-INV-03 S3+S4 tests/banners/banners-service.test.ts tests/banners/banner-image-service.test.ts` | two banner files grouped | 0 | 7131.189 | 11 / 0 / 0 |
| 4 | `bun .tmp/r06/run-one.ts R06-INV-04 S5 tests/database/accounts-uniqueness.test.ts` | `tests/database/accounts-uniqueness.test.ts` | 0 | 835.844 | 6 / 0 / 0 |
| 5 | `bun .tmp/r06/run-one.ts R06-INV-05 S3+S4 tests/banners/banners-service.test.ts tests/banners/banner-image-service.test.ts` | repeated grouped banner files | 0 | 6821.054 | 11 / 0 / 0 |

**Total profiling command wall:** 21,429.090 ms (21.43 s) across 5 invocations; **57 executed cases / 57 pass / 0 fail / 0 skip**; unique selected declarations 46 across 5 files (11 repeated in banner repeat). Runner kept existing `--parallel=1`; worker/system had no competing timed workloads; workers were idle during invocations.

## Resource cleanup results

- Ephemeral QA databases created/dropped one per invocation: `iserve_qa_unit_mxxo4lhxo1x6_test`, `iserve_qa_unit_mxxo528ta066_test`, `iserve_qa_unit_mxxo58edimu2_test`, `iserve_qa_unit_mxxo5m4ns7sv_test`, `iserve_qa_unit_mxxo5rskgf2x_test`. Post-run `pg_database` list contains only pre-existing `iserve`, `iserve_b10_b11_e2e_test`, `iserve_b12_e2e_test`, `iserve_e2e_test`; zero owned leftovers.
- Five loopback SMTP ports `49478`, `49545`, `49562`, `49617`, `49630`: zero listeners after completion; wrapper `smtp_close` success in all runs; no leftover child/runner/application processes.
- No permanent database, template, pool, extension, server config, dependency, runner or CI change; no persistent secrets or env files created.
- Detailed cleanup evidence: `evidence/source-restoration-verification.md`, `evidence/smtp-verification.md`.

## Instrumentation restoration evidence

- Nine instrumented files restored from `.tmp/r06/originals/` copies using scoped copy only (no blanket reset/checkout/restore/stash).
- All 3,243 tracked-file SHA-256 values after restore equal the pre-edit snapshot; `git diff` and `git diff --stat` empty; `package.json` and `bun.lock` hashes byte-identical (`e2400ac...`, `2640af9...`); no `R06_PROFILE`/`r06Span`/`r06Event`/`.tmp/r06` markers remain in `scripts/ tests/ src/ e2e/`.
- Temporary sanitized instrumentation diff archived as **NOT APPLIED**: `evidence/instrumentation-not-applied.diff` (854 lines); methodology in `evidence/instrumentation-methodology.md`.
- Full 3,243-entry before/after hash lists were compared locally (zero differences); key hashes and equality result archived.

## Independent review results

| Reviewer | Assignment | Verdict | Key findings and disposition |
|---|---|---|---|
| Worker A | Migration conclusions/counts validation | **PASS** (minor notes) | Confirmed 24 first migrations (23 reset-site + 1 S2 direct), 23 replays, 47 total, 24 schema drops, CAND-029 exclusions. Noted 0.0421 is median of per-pair ratios (ratio of medians 0.0437), 122=118 literal+4 dynamic, 99 stale/33-block inference. Corrections applied in 01/04/05. |
| Worker B | Fixture/auth/banner validation | **PASS with defect** | Confirmed S2 4 accounts/4 sessions 623.344 ms, 11 banner resets/22 migrations, FK cleanup order and updated per-file counts. Defect: 76.9% reset-only mislabeled as reset+setup → fixed to 77.9% (reset-only 76.9% noted). Cautions: scope asset deletion to test-owned assets; mock storage map has no clear seam; audit orphan rows must be deleted; `ASSET_STORAGE_DRIVER` restore suggested in R06.1. Integrated into 05/06. |
| Worker C | Runner/SMTP validation | **PASS** conclusions; **CORRECTIONS_REQUIRED** docs | Owner PID/port table matches events; 7 reuse-parent decisions, zero child listeners, closes/cleanup verified; instrumentation markers absent. Corrected guard `142-179`, run-suite refs `136-137`/`138`/`201-215`, SMTP ownership end `185`, narrowed ancestor claim to immediate-parent (`owner_pid==parent_pid`), noted ancestor_count=8 depth cap and n=24 direct-migration inclusion. All applied. |
| Worker D | Architecture/options challenge | **CORRECTIONS_REQUIRED** (modeling only; dispositions unchanged) | Caught replay double-count in Option G; corrected combined banner upper bound to ~4.32 s (9 avoided reset containers + 2 remaining replays), not 4.29+190–209 ms. Raised scoped-C feasibility to HIGH with existing `tests/banners/banners-api.test.ts:148-157,183-187` cleanup precedent. Updated broad A projection (~0.38 s pre-B, ~0.22 s post-B) and split E (above F; conditional on per-file cloning+fingerprint) from F (weakest standalone). Applied in 05/06/01. |
| Worker E | Measurement/safety/accounting review | **CORRECTIONS_REQUIRED** (docs/evidence only; headline timing unchanged) | Found reconciliation delta was omitted `runner_init` (0.836/0.312/0.334/0.316/0.353 ms = exact runner_init), not rounding; fixed formula/delta 0.000 ms. Found parent `exclusive_duration_ms` repeated inclusive values; set to `UNMEASURED` for parent stages. Found S2 per-file row missed direct schema/migration; fixed per-file CSV (schema 1/11.922 ms; first migration 1/455.426 ms). Labeled n=24 first-migration aggregate including direct auth call (reset-only n=23 median 390.864 ms). Added explicit `NOT_APPLICABLE`/`UNMEASURED` coverage markers and S2-only scope for module_imports/connection_close; noted instrumentation overhead unquantified and full hash lists not archived. All applied and mechanically rechecked against raw CSVs. |

All reviewer-requested corrections were applied; no material disagreement remains. No new runtime measurement or additional expensive profiling was performed for review; reviewers ran no commands/tests/DB. Reviewer outputs archived under `evidence/reviews/`; original static Worker A–E analyses under `evidence/static-analysis/`.

## Unresolved questions and decisions needed

1. Does the owner approve R06.1 scope as **CAND-028 (banner migrate-once + scoped cleanup) + CAND-029 (remove routine double replay while retaining dedicated replay/idempotency tests)**? R06.0 does not authorize it.
2. For R06.1, confirm exclusion of `historical-schema-upgrade.test.ts:292-293` and `invitations-delivery.test.ts:420-456` deliberate replays from CAND-029, and retention of `database.test.ts:172-182`.
3. Does an approved test-only seam exist for the process-global mock storage map, or should R06.1 rely on existing `resetAssetStorageForTests` behavior and unique IDs? Owner decision needed before implementation.
4. Should prepared template DB (Option E) and persistent pool (Option F) remain deferred to R07/R08, as recommended?
5. Tiny sample (n=1/n=2) and warm-cache observations are sufficient for directional R06.1 prioritization but not a formal benchmark; any formal before/after proof should be defined in R06.1 validation.

## Remaining risks

- Modeled savings (~4.29–4.32 s banner grouped upper bound with negligible cleanup) are not realized measurements; cleanup cost and residual-data regressions must be validated after implementation.
- Warm host/PostgreSQL caches and tiny samples may differ from CI/cold environments; no p95/p99 claims.
- Instrumentation overhead was not separately quantified; all timings are observations of instrumented runs, though wrapper/database/fixture differences are large relative to expected logging overhead.
- R03 ancestor-list fallback was not exercised in these runs (all 7 decisions matched immediate parent; ancestor count 8 at depth cap); lazy ancestor lookup and depth>8/missing `ps` fallback remain future considerations.
- Preserved historical limitations: R05 WebKit intermittent timeout, mtime-based artifact freshness, artifact manifest/Next naming dependency, deferred fixture/sleep work, runtime Docker WAV proof, R03 structured TOML preflight observation, ancestor PID lookup optimization.
- No permanent database/template/pool infrastructure or application/auth/schema/runner/CI change was made; R06.0 remains measurement-only.

## Recommended next decision

Owner/the designated external reviewer (ChatGPT) reviews R06.0 reports, CSVs and ZIP. If accepted, authorize only R06.1 minimal hybrid CAND-028 + CAND-029 with targeted validation and before/after instrumentation; do not proceed to R07/R08 or implement template/pool/transaction-rollback options. If rejected or corrections requested, keep R06.0 open and do not begin R06.1.
