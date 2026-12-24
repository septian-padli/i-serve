# RUN 2.1 Offline Verification and Acceptance Closure Report

**Scope:** P07 AI configuration/version binding, P08 academic content readiness, P02 Conversation assessment end-to-end, P14 worker recovery/reliability.  
**Verdict:** `RUN 2.1 ENGINEERING VERIFIED OFFLINE — READY FOR PADLI OWNER ACCEPTANCE` with declared academic-source and low test limitations.  
**Domain verdicts:** `P07 VERIFIED OFFLINE`; `P08 PARTIALLY VERIFIED OFFLINE — ORIGINAL BINARY DOCX PROVENANCE BLOCKED, EXTRACTION-SNAPSHOT PARITY VERIFIED`; `P02 VERIFIED OFFLINE`; `P14 VERIFIED OFFLINE`.  
No claim is made of live provider validation, researcher approval, official CEFR certification, UAT acceptance, production readiness or owner acceptance.

## 1. Baseline, candidate and provenance

| Item | Identity |
| --- | --- |
| Repository | `septian-padli/i-serve` |
| Parent branch | `conversation-production` |
| Starting base (`BASE_SHA`) | `ecfe1960613b275b0519f89b5116705d77334f6fccaa80b6db7efe2af254af75` |
| Prior RUN 2 runtime candidate | `b153f816dde764d85885367bf3474be9d8f53ef6d8386befcda4f1e2826213d8` |
| Final tested runtime SHA | `1318f1573ac3b1b1714ee8877896e34b7b7c5232f2ccee1fcd6354fc258d20f4` |
| Production build | key `606cb573b88f`; BUILD_ID `XYVY6bzIF1NXQCLgph6VX` |
| Working tree on candidate | Clean except preserved owner `.gitignore` change and owner PNG; documentation-only commit follows |

Combined post-merge baseline G0 was not recreated as a separate historical run before implementation; that missing historical baseline is preserved as a declared limitation from RUN 2. Direct final regression and integrated acceptance were executed on the frozen candidate. No remote fetch/push/merge or production/staging access occurred.

## 2. Worktrees, harnesses and routes

- M0: `9router/opg/deepseek-v4.1-flash`, runtime session `01a2a166-e7df-712b-a263-35f3db99a34b`, `resolvedModelIsFallback:false`.
- H1/H2: authorized Orca-created child worktrees `conv-r21-browser` / `conv-r21-content` at exact `BASE_SHA`; H3 reused the parent worktree read-only. All three launched on `9router/opg/hy4-flash`, verified in OMP session metadata.
- Independent reviewers I1–I5: five fresh Orca OMP chats on `9router/opg/subq-savant-1.4-free`, all verified with `resolvedModelIsFallback:false`; sessions recorded in [review.md](review.md).
- Concurrency: M0 owned runtime integration; H1/H2/H3 performed read-only investigations while M0 managed shared test admission. Reviewers were read-only. No child branch received overlapping implementation commits; no local child merge was needed. Child worktrees remain preserved.
- Owner files and foreign worktrees (`dev-padli`, `caching-refinement`, `test-optimize`) were untouched.

## 3. Domain status

| Domain | Status | Implementation / verification | Significant limitation |
| --- | --- | --- | --- |
| P07 | `VERIFIED OFFLINE` | Sealed configuration/rubric validation; synthetic fallback only for explicit `[SYNTHETIC]` sealed content; no unrelated sealed fallback; criteria check; bilingual readiness issues | No approved real-provider configuration management UI; real provider values/validation pending |
| P08 | `PARTIALLY VERIFIED OFFLINE — SOURCE GAP` | 80 prompts/answers, 55 vocabulary entries, six weights and worked example reconciled against local `.docx.md` extraction snapshots and indices | Original binary DOCX/checklist absent; no reviewed real audio; open academic/researcher decisions |
| P02 | `VERIFIED OFFLINE` | Genuine spawned worker result in browser, 60.83 display, six dimensions, history/lecturer agreement, foreign denial, pending→terminal refresh, NE/speech policy | Low abort-event browser assertion gap; withheld/failed projections partly layered rather than one worker-browser journey |
| P14 | `VERIFIED OFFLINE` | DB-clock stale claims, heartbeat, claim release, bounded retries, speech persistence boundary, orphan sweep hardening, statistics recovery, 12 fault-injection tests | Low transaction-start `assessed_at` ordering edge; low withheld-specific reconciliation assertion gap |

## 4. P07 traceability and synthetic isolation

Publication readiness and publish validation share `validateAiConfigurationBinding` and `evaluateActivityPublicationReadiness`: configuration must exist, match activity type, be sealed, have a sealed rubric with at least one criterion, and non-synthetic content cannot bind a synthetic bundle. Missing/invalid conditions return `409 READINESS_FAILED` with `AI_CONFIGURATION_REQUIRED` / `AI_CONFIGURATION_INVALID`, localized in EN/ID and actionable (“Ask an administrator…” / “Minta administrator…”). Readiness performs no write side effect and does not create a synthetic bundle. Synthetic content with no explicit binding is marked `needsSyntheticDefault` only for explicit `[SYNTHETIC]` units; publication resolves/creates the synthetic default bundle and never reuses an unrelated sealed bundle. Sealed configuration/rubric rows remain immutable; sessions/results pin their IDs. The lecturer UI warns and disables publish when blocked but has no administrator binding control (declared limitation; real-provider management not approved).

## 5. P08 academic reconciliation

Full manifest: [academic-reconciliation.md](academic-reconciliation.md). Four scenarios (U2-C1/C2, U5-C1/C2), 20 items each, 80 total; each scenario 5 true/false, 5 short answer, 5 completion, 5 case study; 25 points maximum per conversation, 100 across the bank. Primary extraction reconciliation proves exact normalized prompt/reference-answer equality for all 80 items, plus exact 55-item vocabulary (20 U2 English-only with `meaningInIndonesian:null`; 35 U5 bilingual), six weights `15/20/15/15/15/20`, and worked example ratings parsed from source yielding 60.83/3.65/B2 through rational scorer. Unit 2 Case Study A/B criteria are documented as derived; Unit 5 criteria are supplied. Unit 2 word-count discrepancy is recorded: actual list has 8 two-word + 1 three-word entries versus the authoring note’s 13+2; `Cross-contact` hyphen ambiguity noted. Original binary DOCX files and `Checklist Kebutuhan Materi` are not locally present; only tracked `.docx.md` extraction snapshots and indices plus a local untracked module-book PDF were available. No Drive/network source access was attempted.

## 6. P02 assessment journey

Chosen path: Student registers through the real browser, opens the published synthetic Conversation fixture, finishes with completed interaction, observes pending copy while queue dispatch is disabled, then an independent dedicated worker process starts with `ASSESSMENT_RECONCILE_INTERVAL_MS=250` and processes the durable pending row. The unchanged live URL transitions to `60.833 / 100`; history and lecturer result detail show the same result; an unrelated student is denied session/result APIs and sees no score. The worker uses mock speech/evaluator adapters with valid deterministic evidence; no direct terminal result insert or bypass scoring occurred. `result-detail-view.tsx` now aborts terminal refresh on session invalidation; shared polling tests cover stop, stale response, pause/resume, retry and logout isolation. Scoring golden case is `[4,3,4,3,4,4]` → stored rational `60.833333333333`, displayed `60.83`, mean `3.65`, B2; NE/required withholding and usable-audio pronunciation policy remain enforced.

## 7. P14 recovery and statistics

- Claim compares `updated_at` against DB `now() - interval`, eliminating process/DB clock skew.
- Claim heartbeat (`staleClaimMs/3`, min 1s, unref) preserves long work; competing fresh claims are rejected; stale claims reclaim with revision guards.
- Unexpected processing errors release the claim to guarded `pending` before rethrow, enabling immediate retry; speech-provider catch covers only provider calls so DB persistence errors propagate with evidence preserved.
- Scoring exceptions produce terminal `ASSESSMENT_SCORING_FAILED` with cleanup. Statistics enqueue failures after commit are caught and recovered by reconciliation.
- Reconcile query includes `pending`, stale `processing`, and terminal `completed/withheld/failed/not_applicable` rows needing snapshot recomputation. `calculated_at` is stored from DB statement snapshot timestamp, not a later app `now()`.
- Orphan sweep has in-flight guard, rejection log and `stop()` await. No infinite retry loop or uncontrolled timer added.
- Fault injection tests (`assess-recovery.test.ts` 12 pass): missed dispatch, stale reclaim, fresh claim protection, stale failure, stale-success rejection, cache pronunciation reassessment, evidence store error, speech insert error, scoring failure, stats enqueue failure, statistics recovery, heartbeat.

## 8. Integrated journeys J01–J10

| Journey | Result | Primary evidence |
| --- | --- | --- |
| J01 successful worker result | PASS offline | Worker E2E + targeted worker tests |
| J02 insufficient evidence | PASS offline (layered) | NE/scoring and speech policy tests; dashboard projection specs |
| J03 transient provider failure | PASS offline | Bounded retry + stale guard tests |
| J04 permanent/expired failure | PASS offline | Terminal failure and `EVIDENCE_EXPIRED` tests |
| J05 version immutability | PASS offline | Sealed guard/config/result tests |
| J06 dispatch failure | PASS offline | Reconciliation tests; dispatch-disabled E2E |
| J07 post-commit failure | PASS offline | Statistics enqueue failure/recovery test |
| J08 authorization/cache consistency | PASS offline | Worker E2E plus full session/cache/output suites |
| J09 historical compatibility | PASS offline | Unit 2216 tests and historical-schema-upgrade test (no schema change) |
| J10 shared-module regression | PASS offline | Full fast/unit/integration/serialized browser gates |

## 9. Final gates

Exact rows, commands, exit codes, counts and skips are in [gates.csv](gates.csv).

- G01–G04: format, lint, typecheck, contracts/fixtures/full contract tests passed.
- G05 fast: 105 files, 1354 pass, 0 fail.
- G06 unit: 199 files, 2216 tests, 2212 pass, 4 skip, 0 fail.
- G07 integration: 7 files, 59 tests, 57 pass, 2 skip, 0 fail.
- G08 targeted: 8 files, 66 pass, 0 fail.
- G09A/G09B: genuine worker browser journey passed; full serialized Playwright 159 pass, 0 fail, 0 skip in 9.3m.
- G10: production build passed (key above) and 8 artifact checks passed.
- G11: no schema/migration change; historical compatibility test passed.
- G12: 12 recovery/fault-injection tests passed.
- G13: 9 academic parity tests passed; manifest checksums verified by independent reviewer.
- G14: offline isolation observed with mock providers, empty keys, loopback SMTP and disposable local PostgreSQL; no host-wide traffic-capture proof claimed.
- G15: final Git/evidence reconciliation completed with owner files preserved.

Skip reasons: G06 4 Garage lifecycle tests skipped because optional `dxflrs/garage:v2.6.0` image is not locally available and downloads were prohibited; unrelated to changed paths. G07 2 catalog statement-instrumentation tests skipped by existing runner condition; unaffected by P02/P14 changes.

## 10. Initial failures, corrections and retries

1. Disposable E2E DB name initially rejected by QA/E2E ownership guard (`TEST_DATABASE_URL`/`E2E_DATABASE_URL` naming); corrected to owned disposable test names before tests ran.
2. New worker E2E fixture initially created a synthetic rubric without criteria, causing an empty-scoring failure; fixed seed to create six weighted criteria before sealing; corrected expected detail label/history row selectors; rerun passed.
3. First full Playwright: 158/159; empty-search debounce timer reset pagination after filter reset. Fixed `scheduleCatalogSearch` to ignore empty input and added regression test.
4. Second full Playwright: 156/159; landing contrast sample raced header CSS transition (fixed test to await animations); vocab E2E rubric lacked criteria after criteria validation (fixed E2E seed to insert criteria for vocabulary too); WebKit audio-player click timeout passed isolated rerun (classified as environment flake, no product change).
5. Third full Playwright: 158/159; cross-tab logout auto-navigation interrupted the test’s direct goto. Fixed test to await automatic redirect before checking denied direct navigation; targeted catalog spec passed.
6. Fourth full Playwright: 159/159 passed; no retries used.
7. First final unit run: 1 failure from scheduler manifest not yet registering the new E2E spec; added manifest entry/CSV row/count reconciliation and updated assertions; final unit passed 2212.
8. Review corrections (post-candidate fixes in `5868679`): unrelated sealed fallback removed, criteria validation, claim release, speech persistence boundary, statistics snapshot watermark, orphan sweep, catalog race, worker env allowlist, primary extraction comparisons. All affected reruns and targeted E2E passed.

No expected-result substitution was used to hide a failure.

## 11. Independent reviews and corrections

Full finding/disposition table: [review.md](review.md). Five independent SubQ reviews found no HIGH unresolved material defect after corrections. Material corrections: scenario readiness bypass, unrelated synthetic fallback, empty rubric acceptance, claim/persistence recovery boundaries, statistics snapshot clock, orphan sweep lifecycle, worker environment leakage, catalog debounce race. Low/deferred items: mutable explicit `[SYNTHETIC]` title classification (accepted explicit sealed-label design), no in-product administrator binding surface, original binary DOCX provenance, low abort/withheld-specific browser test coverage, transaction-start `assessed_at` edge, historical RUN 2 gate document wording (historical record preserved; this RUN 2.1 record supersedes).

## 12. Git history and integration

Commits on `conversation-production` after `ecfe1960`:

- `0c7e751ffad77c87cdd7fbd0b9c75d1d5252c7114d15d34e6715c009c68feb8a` — initial RUN 2.1 corrections.
- `5868679dd064b063e05d0b34f58b8324e5e174df487daef5a6208f432c499d27` — independent review corrections.
- `1a50136fa7394593cb7091b9f4433aa83661f575455ae9f02db82b6414aece41` — scheduler manifest/CSV reconciliation.
- `040da74f12cbfef771e1e9ce7d136f7602f610133cc1402c43b121bbc48a43d0` — browser fixture/transition stabilization.
- `1318f1573ac3b1b1714ee8877896e34b7b7c5232f2ccee1fcd6354fc258d20f4` — cross-tab logout test stabilization.
- Documentation-only evidence commit follows the tested runtime candidate; it does not change runtime behavior.

No child branches from this run contained implementation commits (H1/H2 preserved at `BASE_SHA`; H3 was read-only), so no new `--no-ff` child merge commits were created. Prior RUN 2 child integration history remains intact.

## 13. Schema, isolation and cleanup

No schema/migration or canonical contract changed in RUN 2.1; M0 single ownership preserved. Disposable local PostgreSQL (port 5803), E2E web/realtime ports 3190/3191, worker processes and build outputs were run-owned; no foreign slot `t1`/`t2` was touched. Owner `.gitignore` and PNG remain uncommitted. Application AI calls were mocked with cleared provider keys; SMTP was loopback; worker env was explicit allowlist. No external application provider/SMTP traffic was observed in logs/process configuration; this is an observable-scope statement, not host packet capture. Run-owned disposable PostgreSQL container/databases are removed/stopped after evidence capture; no owner processes or branches were deleted.

## 14. Evidence files and remaining decisions

Tracked evidence: [report.md](report.md), [acceptance.md](acceptance.md), [gates.csv](gates.csv), [review.md](review.md), [academic-reconciliation.md](academic-reconciliation.md), [worktree-integration.md](worktree-integration.md). Full local sanitized logs are retained outside tracked source. Sensitive originals/recordings/credentials are not committed.

Researcher/product obligations remain: original binary DOCX/checklist if extraction provenance must be proven; rubric weights/cut scores/calibration; five-item Catch the Point composition/value; Unit 2 Indonesian glosses and O-06 two-word phrase/`Cross-contact` classification; Unit 5 system prompt/adaptive prompts/structured simulation guidance; transcript/retention/CSV decisions; Language Boost thresholds/retry/audio; real-provider model/credentials/regions/cost/privacy and live provider validation.

Recommended next work: Padli owner review and acceptance of this offline package; obtain Bu Eka decisions above; keep real-provider activation gated; then implement provider-configuration administration and real-provider validation in a separately approved run.
