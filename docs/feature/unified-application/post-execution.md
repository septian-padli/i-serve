# UA execution record
**OFFLINE IMPLEMENTATION COMPLETE.** Live, staging, paid-provider and participant gates remain NOT RUN. This record reflects actual evidence from the unified-application run on branch `unified-application`; task status lives in the [implementation plan](implementation-plan.md).

## Candidate and scope
| Field | Value |
|---|---|
| Date, timezone and operator | 2026-12-24–25 WIB; OMP main orchestrator on local `septian-padli/i-serve` checkout |
| Repository, branch and starting SHA | `septian-padli/i-serve`, `unified-application`, aligned HEAD `74b901ab4a3477eb607599bcb0be30a0cde1890bd31faf1cd3a9091b2a859174` (already includes the `dev` docs cleanup commit) |
| Baseline reconciliation refs | B0 `08bb44b5f64bc88374aa3fe6f111695a02845943079a86793c52a4a91a037137`; B1 `8bf9cec14c26adc6ba9294d77cbe78c7b05be06d9d926a57688ac3cd705d842f` |
| Validated code SHA | `9a9232f7fc9a2ae4500b04ca3e6b7e4d31d17e334d96af35e7f2e8507d891c27` (last source change; test-only fixture commits `77f56cf`, `9a9232f` follow it) |
| Validated regression tree SHA | `91343b1535` (adds the final monitoring expectation env fallback and documentation updates; source code identical to the validated code SHA) |
| Final documentation SHA | Recorded as the branch tip after this record and plan updates are committed (documentation-only follow-up) |
| Included UA IDs, changed modules and commits | UA-00–UA-09 complete; UA-10 offline preparation complete. Work covered shared policy/eligibility, provider identity and deployment preflight, seed profiles/guard, trusted session/worker policy, scoring parity and withheld outcomes, reporting/export filtering, statistics refresh/reconciliation, bilingual UI label cleanup and internal QA disclosure. Shipped `feat(unified): implement unified application offline scope` (`9551982`), lead merges (`fe4b7bd`, `389893b`, `a4e7113`, `46c0b3b`, `e1e83ae`, `5e198f3`), helper fixups (`1389df0`, `32712ca`, `a471546`), and corrections (`e1169c5`, `091cd28`, `09cb7dc`, `77f56cf`, `9a9232f`) |
| Decision records, contract changes and compatibility | ADR-112 (evidence policy, provider identity, result DTO narrowing); ADR-113 (offline enforcement clarifications). Additive migration `0021_ai_usage_provider_identity.sql` only widens the `ai_usage_records.provider` check allowlist; no eligibility schema migration was needed. `ResultProvenance` removed provider/model diagnostics; API spec, canonical schemas, generated api-types and parity cases reconciled |
| Provider profiles, seed profiles and environment isolation | `AI_PROVIDER_MODE` plus per-capability overrides with mock/real fail-closed resolution; deployment profile `local|ci|demo|client` with strict client/production preflight; seed profiles `mock` (QA fixtures) and `live` (baseline/bootstrap only). All verification used deterministic mock/offline providers; no live AI calls |
| Migration and rollback evidence | Additive check-constraint migration applied in isolated test databases. Code-only rollback remains compatible; no data reset or destructive rollback was executed. No participant data existed in test targets |

## Verification
Counts are from commands run on the final validated code SHA after the last source edit. Offline-only dependencies were used; no live provider, staging target or participant data was touched.

| Scope | Status | Command / evidence | Pass / fail / skip | Finding and retest |
|---|---|---|---|---|
| V01–V03 · Provider resolution and preflight | PASS | `tests/infrastructure/ai-config.test.ts`, `provider-identity.test.ts`, `deploy-ai-preflight.test.ts`; `bun run test:unit` | Pass | Strict real mode now rejects missing credentials in preflight; mock override rejected for client/production while local/ci/demo allowed |
| V04–V06 · Seed safety | PASS | `tests/database/seed-profile.test.ts`, `seed-profile-guard.test.ts`, `full-seed-integrity.test.ts` (conditional skip) | Pass, 4 conditional skips | Mock seed idempotent; live profile produces baseline/bootstrap only; conflicts/ownership guard refuses clobbering edits |
| V07–V09 · Provenance, consent and revocation | PASS | `tests/policy/evidence-policy.test.ts`, `tests/privacy/worker-consent-policy.test.ts`, `consent-api-db.test.ts`, `tests/results/reporting-eligibility.test.ts` | Pass | SQL contradictions align with evidence-origin classification; workers re-check policy before every provider call; consent decisions refresh terminal statistics |
| V10–V12 · Assessment, retries and withheld outcomes | PASS | `tests/assessment/scoring-parity.test.ts`, `withheld-outcomes.test.ts`, `tests/activity/p04-mixed-answer-assessment.test.ts`, `tests/worker/assess-recovery.test.ts` | Pass | Activity/conversation usage attempts and bounded retries covered with doubles; stale claims do not purge evidence or overwrite terminal results |
| V13–V16 · Reporting, statistics, export and compatibility | PASS | `tests/results/reporting-eligibility.test.ts`, `lecturer-monitoring-r41.test.ts`, `lecturer-monitoring-filters-r41.test.ts`, `export-security.test.ts`, `tests/statistics/statistics-service.test.ts` | Pass | Eligibility applied before projection/pagination/aggregation/export; CSV allowlist and 5,000-row/413 boundary preserved; no eligibility migration |
| V17–V18 · Bilingual UI, history and QA disclosure | PASS | `src/features/**/*.test.tsx`, `e2e/unified-qa-disclosure.spec.ts`, complete offline E2E suite | Pass | Technical synthetic labels stripped from ordinary results/dashboard; internal QA disclosure appears at entry; sign-out confirmation and locale flows verified |
| V19 · Offline regression and production build | PASS | `bun run typecheck`; `bun run lint`; `bun run contracts:verify`; `bun run build`; `bun run test:artifacts`; `bun run test:fast`; `bun run test:unit`; `bun run test:integration`; offline E2E | See suite table | Build + 8 artifact checks pass; all offline suites green except documented conditional skips |
| V20–V22 · Staging, live and participant gates | NOT RUN | Requires external authorization, credentials, target access, budgets and researcher/client approval | — | Offline preparation complete; no deployment, live AI call or participant processing performed |

### Suite counts
| Suite | Result | Notes |
|---|---|---|
| `bun run typecheck` | PASS | `tsc --noEmit` exit 0 |
| `bun run lint` | PASS | exit 0 (existing warnings only, no errors) |
| `bun run contracts:verify` | PASS | API contract drift/parity checks exit 0 |
| `bun run build` + `bun run test:artifacts` | PASS | 8 artifact checks passed; fresh production build key recorded in `.tmp/ua-run/state/gate-artifacts.log` |
| `bun run test:fast` | PASS | 1614 pass, 0 fail, 0 skip across 133 files |
| `bun run test:unit` | PASS | 2735 pass, 4 skip, 0 fail across 264 files (2739 tests, 254.62s) |
| `bun run test:integration` | PASS | 57 pass, 2 skip, 0 fail across 7 files (59 tests, 6.96s) |
| Offline E2E (`run-suite.ts e2e`) | PASS | 179 pass, 0 fail, 0 skip (10.2m) on validated regression tree `91343b1535`; prior full-run failures were fixed and re-run |
| Conditional skips | 4 unit + 2 integration observations (4 unique tests) | Unit suite runs `tests`, so its 4 skips are 2 tests in `tests/database/full-seed-integrity.test.ts` skipped by the `SEED_INTEGRITY_QA=1` guard plus the same 2 statement-instrumentation tests in `tests/integration/catalog-api.test.ts`. Integration suite repeats those 2 catalog skips. No unexplained skips |

### First failures and retest trail
1. Full unit initially exposed 2 failures: statistics reconciliation kept enqueuing for ineligible legacy rows and a realtime URL assertion assumed no ambient `REALTIME_PUBLIC_URL`. Fixed reconciliation eligibility + global statistics revision preservation, and test expectation derived from configured base; retested green.
2. Full E2E initially produced 13 failures. Root causes and fixes:
   - Sign-out helper/tests ignored the existing confirmation dialog; helper and journeys updated to activate the dialog confirm (keyboard activation retained on mobile).
   - Result provenance and monitoring expectations exposed `[SYNTHETIC]` titles; display labels now strip internal markers and expectation SQL mirrors display sanitization.
   - Dashboard/statistics queries joined rubric versions through the session AI bundle instead of the assessment's pinned rubric version, collapsing separate score series; both queries restored to `assessment_results.rubric_version_id`.
   - Monitoring expected SQL did not mirror E2E server privacy/consent policy or contradictory-provenance rules; expectations aligned with the server policy and later test fixtures use a non-synthetic approved participant fixture.
   - Restricted audio playback poll window was racy; polling interval tightened.
3. Unit recovery test regressed after reconciliation filtering; fixed by including ineligible terminal sessions only when aggregate rows exist and preserving applied revision on empty aggregates; retested 17/17.
4. Independent review findings (below) were fixed and re-verified with targeted tests, then full unit/integration/E2E.

### Conditional skip limitations
- `tests/database/full-seed-integrity.test.ts` refuses to collect unless `SEED_INTEGRITY_QA=1`, `COMPOSE_PROJECT_NAME=iserve-seed-qa`, a matching `DATABASE_URL` and a full-seeded isolated dataset are present. No `iserve-seed-qa` containers or volumes exist in the current local environment, and the guard deliberately refuses the shared test slots; the two corruption tests were therefore not re-run. Historical isolated evidence and the alternative `db:seed:verify` checks remain documented in `docs/chore/full-local-database-seeder/final-verification.md`.
- The two N+1 guards in `tests/integration/catalog-api.test.ts` require `pg_stat_statements` preloaded by PostgreSQL. The test-env Postgres defines the extension as available but not in `shared_preload_libraries`; enabling it would require changing shared test infrastructure, so the guards remain environment-conditional. No source or test change was made to force them to pass.
### Staging privacy-policy recomputation requirement
Deployment-level policy changes do not automatically backfill stored statistics. Setting `ISERVE_PRIVACY_APPROVED`, `RESEARCH_CONSENT_POLICY_VERSION`, the policy text pair or changing a rubric approval that eligibility depends on can change which terminal results are reportable while aggregate revisions stay unchanged. Before staging serves reporting after such a change, the operator must recompute affected terminal sessions through the existing `recomputeStatisticsForSession` / `recompute-statistics` worker path and verify revisions and reporting visibility. Consent POST already refreshes that student's terminal sessions; no deploy-time backfill exists. This is an operational prerequisite, not privacy/research approval.
### Independent review and disposition
The prescribed `9router/opg/hy4-flash` reviewer sessions were attempted repeatedly (five bounded/narrow prompts); each session timed out without producing a report. Review was completed with independent read-only specialist agents instead (route deviation recorded here): a code reviewer and a security reviewer reviewed the frozen candidate and diffs against baseline.

| Reviewer | Finding | Disposition |
|---|---|---|
| Reviewer R1 (P1) | Persisted statistics did not refresh on consent withdrawal/grant because aggregates were only recomputed on session terminal writes | Fixed: consent POST recomputes the student's terminal sessions; empty aggregate recomputation preserves global revision. Remaining operational note: changing deployment-level privacy policy variables requires operator-triggered recomputation during staging preparation |
| Reviewer R1 (P2) | Reconciliation skipped ineligible policy-withheld results, so failed enqueue repair could leave stored aggregates stale | Fixed: reconciliation considers ineligible terminal results when existing aggregate rows are present; global revision preservation prevents empty-row loops. Re-tested recovery suite |
| Reviewer R1 (P3) | SQL eligibility missed participant-marked sessions with an authorized synthetic provenance tuple | Fixed: SQL contradiction rule now matches `classifyEvidenceOrigin`; added participant-marked contradiction fixture and assertion |
| Reviewer R2 (High) | Activity worker checked processing policy once before all provider calls; withdrawal mid-processing could still send data | Fixed: shared `assertProcessingPolicyAllowed` re-checks immediately before every speech segment and evaluator attempt in activity and conversation workers; denial commits withheld without further calls |
| Reviewer R2 (Medium) | Failure branches purged evidence even when a stale worker lost the claim | Fixed: failure branches check ownership and set purge only when the terminal write succeeds; stale workers return `already_terminal` |
| Reviewer R2 (Medium) | Deployment preflight accepted the production real-mode example without credentials; custom env parser mishandled quoted values with trailing comments/blank profiles | Fixed: strict real mode requires provider credentials, parser handles quoted comments, blank profile fails closed; tests added |
| Reviewer R2 (Low) | Preflight logs echoed raw deployment profile input values | Fixed: only allowlisted profile labels are logged |

No unresolved high/medium finding remains from the offline review. All remaining limitations are external approvals or live-environment gates listed below.

## External decisions and handoff
| Decision | Current disposition | Approver and dated evidence |
|---|---|---|
| Offline engineering acceptance | PASS for offline scope | Recorded in this file; tested code SHA `9a9232f7fc9a2ae4500b04ca3e6b7e4d31d17e334d96af35e7f2e8507d891c27` |
| Independent live validation | NOT RUN | Requires operator credentials, budgets and authorized live validation scope |
| Client staging access | NOT RUN | Requires authorized staging target, verified access/recovery, approved test scope and successful live journey |
| Participant UAT | NOT RUN | Requires researcher approval and authorized participants |
| Production release | NOT RUN | Requires separate release and privacy/academic approvals |

### Remaining external blockers
- Academic owner approval of scoring/retry/calibration/release rules for real participants.
- Research/privacy approval of participant processing purpose, transfer, retention/withdrawal and research export (participant CSV export stays disabled; synthetic-only preview remains isolated).
- Operator decisions for staging target, provider credentials/budgets, recovery rehearsal and live validation; V20–V22 were not executed.

### Worktrees and recovery
- Primary checkout remains on `unified-application`; backup ref `refs/backup/ua-original` preserves the aligned starting SHA.
- Child branches `ua/20261224-ua01/a`–`f` and lead commits are preserved. Worktrees `a`–`e` were clean and integrated and were removed without force. Worktree `../i-serve-wt-f` held only an experimental README table-reflow edit from the earlier lead worker; it was archived to `.tmp/ua-run/state/wt-f-readme.diff`, rejected as non-semantic and malformed (unescaped pipe in a table cell), and its worktree is removed after verification. Branch refs remain.
- Local test slots are released after verification; no service, browser, Docker slot or temporary database from this run remains owned.

### Indonesian handover
Ruang lingkup offline UA-00 sampai UA-09 sudah diimplementasikan dan diregresi penuh di branch `unified-application` pada SHA kode teruji `9a9232f7fc` (tree regresi `91343b1535`). Seluruh suite offline utama lulus: unit 2735 pass/4 skip/0 fail, integration 57 pass/2 skip/0 fail, E2E offline 179 pass/0 fail/0 skip, build+8 artifact checks, contracts, typecheck, lint, dan fast 1614 pass/0 fail. Temuan reviewer independen sudah diperbaiki dan diuji ulang. Yang tersisa hanya keputusan dan eksekusi eksternal: persetujuan akademik, privasi/ekspor riset, staging, provider live berbayar, UAT, dan rilis produksi (V20–V22 belum dijalankan). Tidak ada push, deploy, atau panggilan AI live; merge dilakukan hanya secara lokal ke `dev` sesuai otorisasi owner.

**Final branches:** `unified-application` and `dev` (local fast-forward) · **Validated code SHA:** `9a9232f7fc9a2ae4500b04ca3e6b7e4d31d17e334d96af35e7f2e8507d891c27` · **Validated regression tree:** `91343b1535` · **Next authorized action:** obtain staging/live approvals before V20–V22.
