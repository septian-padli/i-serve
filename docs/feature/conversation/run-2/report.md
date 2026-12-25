# RUN 2 — Conversation and Assessment Offline End-to-End Completion

> **Runtime candidate tested:** `b153f816dde764d85885367bf3474be9d8f53ef6d8386befcda4f1e2826213d8`
> **Starting base:** `25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178`
> **Documentation HEAD:** the commit containing this report (a documentation-only commit after the runtime candidate; not included in the SHA above).
> **Verdict:** `ENGINEERING_VERIFIED_OFFLINE_WITH_DECLARED_LIMITATIONS` for P07/P08/P02/P14; browser E2E (`P02-A16`) and independent re-review closure remain to be completed before owner acceptance.
> **Owner-approved decisions:** 1A, 2A, 3A, 4A, 5A, 6A. Only Padli grants owner acceptance.

## 1. Executive conclusion

RUN 2 closed the concrete offline engineering gaps found in the merged baseline:

- **P07:** publish-time AI configuration binding now validates sealed configuration/rubric metadata; only explicitly `[SYNTHETIC]` content may inherit the synthetic default bundle, and real content cannot silently bind a synthetic bundle.
- **P08:** the 80 source-keyed Catch the Point items, 55 vocabulary entries and verified simulation facts match the tracked academic index; a sanitized source manifest and unresolved researcher decision list were added. No academic content was invented or silently changed.
- **P02:** pronunciation ratings now require valid speech evidence with a pronunciation score; otherwise pronunciation is withheld as `ne` and aggregate score/CEFR remain null. This corrects the previous behavior where `technical_failed` speech still produced a completed score.
- **P14:** durable pending conversations are reconciled when dispatch is missed; stale processing claims are reclaimed only after a threshold; fresh claims and newer-claim evidence are protected; post-commit statistics enqueue failures recover from stored aggregate state; duplicate delivery does not create duplicate logical results.

Full offline non-browser regression passed on the frozen candidate (fast 1347, unit 2194 pass/4 skip, integration 57 pass/2 skip, contracts 478, production build with 8 artifact checks). **Browser E2E was not run**; the independent reviewer's material findings were fixed and recorded in [review.md](review.md). Those are the material remaining limitations for the maximum verdict.

## 2. Identities

| Item | Value |
|---|---|
| Repository | `septian-padli/i-serve` |
| Parent branch/worktree | `conversation-production` (existing parent worktree) |
| Starting BASE_SHA | `25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178` |
| Frozen runtime candidate | `b153f816dde764d85885367bf3474be9d8f53ef6d8386befcda4f1e2826213d8` |
| Final documentation HEAD | commit after the runtime candidate; reported in the final handover |
| Combined baseline | Previous P01.2 evidence is historical only; this run re-ran applicable combined gates on the merged baseline after integrating child work. |

## 3. Harnesses, routes and concurrency

- **M0:** verified runtime `9router/opg/deepseek-v4.1-flash` from OMP session metadata (`resolvedModelIsFallback:false`). The earlier unauthorized FR route was not used.
- **Additional harnesses:** not launched. Work was flattened under M0 as permitted when nested delegation is unavailable; no unauthorized model route was used for coding work.
- **Independent review:** one read-only Orca OMP chat reviewer was launched on `9router/opg/subq-savant-1.4-free` against the parent worktree; see [review.md](review.md) for its verified session/route and disposition.
- **Concurrency:** one M0, sequential local integration, DB tests serialized against one disposable PostgreSQL 18.3 container on loopback `5803`. Foreign `t1`/`t2` slots were left untouched.

## 4. Baseline and worktree provisioning

- Four Orca-managed child worktrees were created from exact `BASE_SHA` with isolated Git worktrees and unique branches: `conv-p07-config`, `conv-p08-content`, `conv-p02-assessment`, `conv-p14-recovery`.
- No dependency install, setup hook or network operation ran in children. Verification ran after local `--no-ff` merges into `conversation-production`.
- Owner changes in the parent (`.gitignore` modification and untracked screenshot PNG) were preserved and never staged.
- Full details: [worktree-integration.md](worktree-integration.md).

## 5. Domain status

| Domain | Status | Implementation | Evidence | Remaining limitation |
|---|---|---|---|---|
| P07 | `FIXED_AND_VERIFIED_OFFLINE` | Sealed AI config/rubric validation; synthetic fallback restricted to `[SYNTHETIC]` content; explicit non-synthetic bundle required | `ai-config-publication.test.ts` 5 pass; `contracts:verify` / unit / fast suites | Real-provider model/credential validation remains `PENDING_REAL_PROVIDER_VALIDATION`; host-wide secret scan not performed |
| P08 | `VERIFIED_EXISTING_BEHAVIOR` (source-backed) | 80 items / 4 scenarios / 55 vocabulary entries remain source-faithful; manifest + parity test added | `academic-parity.test.ts` 3 pass; seed and metadata tests 21 pass | Original DOCX not locally present for re-extraction; researcher O-01/O-03/O-04/O-06 decisions open |
| P02 | `FIXED_AND_VERIFIED_OFFLINE` (browser pending) | Pronunciation `ne` without valid speech evidence; exact rational scoring/NE/feedback persistence unchanged | `speech-pronunciation-policy.test.ts` 4 pass; `assess-conversation.test.ts` 5 pass; unit/fast/integration pass | Browser-visible worker-produced result `P02-A16` not executed |
| P14 | `FIXED_AND_VERIFIED_OFFLINE` | Reconciliation of pending/stale processing; fresh-claim guard; stale-failure purge guard; statistics recovery | `assess-recovery.test.ts` 5 pass; `assess-conversation.test.ts` 5 pass; full unit integration pass | No distributed exactly-once claim; delivery remains at-least-once with revision-guarded logical result |

## 6. P07 configuration traceability and synthetic isolation

- Publication (`publishActivityConfig`) now:
  1. Resolves the parent unit version title; `[SYNTHETIC]` is the only content class allowed to call `resolveOrEnsureSyntheticAiConfig` when no explicit configuration is bound.
  2. Rejects missing configuration on non-synthetic content with `409 READINESS_FAILED` and `AI_CONFIGURATION_REQUIRED`.
  3. Validates that an explicit configuration exists, matches `activityType`, is sealed, has a sealed matching rubric, and is not a synthetic bundle when content is non-synthetic (`AI_CONFIGURATION_INVALID` / `AI_CONFIGURATION_REQUIRED`).
- Sealed configuration versions remain immutable under database guards; sessions and results pin `ai_configuration_version_id` and rubric identity. Mock execution remains explicit through `AI_*_MODE=mock`.
- No schema or migration change was required.

## 7. P08 academic reconciliation

- **Inventory:** Unit 2 and Unit 5 each have 2 scenarios; 4 scenarios × 20 items = 80 source-keyed items (`U2-C1-01..20`, `U2-C2-01..20`, `U5-C1-01..20`, `U5-C2-01..20`). Each scenario has 5 True/False, 5 short answer, 5 sentence completion and 5 case studies; 25 maximum points per conversation (100 total).
- **Parity checks:** every item keeps a reference answer and expected points; case studies have two essential points and two-point value; no duplicate or missing keys; counts `5/5/5/5` per scenario.
- **Vocabulary:** Unit 2 has 20 English terms with no Indonesian meanings (never invented); Unit 5 has 35 bilingual terms matching the academic index verbatim. Both remain unsealed drafts with no claimed reviewed TTS audio.
- **Source gaps:** original DOCX files are outside the repository and were not present locally; reconciliation verifies the tracked academic extraction (`docs/academic/*.md`) against fixtures. The Unit 2 authoring note claiming 13 two-word + 2 three-word phrases conflicts with the listed 20 terms (actual 9 multi-word phrases); recorded as unresolved source-index note, not silently edited.
- **Details:** [academic-inventory.md](academic-inventory.md).

## 8. P02 assessment journey

- Finalization creates one durable pending `assessment_results` row; the worker claims the correct session, validates speech evidence and provider judgment, computes exact rational scores, persists dimension results, feedback status/feedback and commits terminal state.
- `enforceSpeechPronunciationPolicy` withholds pronunciation as `ne` when no valid speech segment carries a pronunciation score; `technical_failed`, `insufficient` and absent evidence can no longer yield a fabricated pronunciation rating. Other criteria retain validated judgments; aggregate score/CEFR are withheld when required `ne` exists.
- Academic worked example `(4, 3, 4, 3, 4, 4)` remains exact rational `60.833333333333` stored (displayed rounded `60.83`), weighted mean `3.65`, estimated `B2`; boundary classification and NE were covered by existing scoring tests and re-passed in the unit suite.
- Student/lecturer API, ownership isolation, feedback states and current UI polling logic passed unit/fast/integration tests; **browser worker-result journey was not executed**.

## 9. P14 recovery and reliability

- **Missed dispatch:** `reconcileConversationAssessments` selects finished conversation assessments with `assessed_at IS NULL` and `status IN ('pending','processing' old)`, re-enqueues them with the existing queue, and the worker processes them to terminal state.
- **Stale claims:** fresh `processing` claims within `staleClaimMs` (default 5 minutes) are skipped; older claims are reclaimed with incrementing `processing_revision`; a stale worker cannot overwrite a newer result or purge evidence when `markAssessmentFailed` fails the revision guard.
- **Duplicates:** `assessedAt`/revision locks and unique dimension keys prevent duplicate logical assessments/dimensions; duplicate delivery test confirms six dimensions and unchanged terminal state.
- **Post-commit statistics:** statistics enqueue failure after durable assessment commit is logged and does not fail the result; reconciliation queries missing/lagging aggregate rows (`calculated_at < assessed_at`) and re-enqueues recomputation.
- **Evidence cleanup:** existing orphan sweep and cleanup-failure retry behavior remain; stale-worker test proves newer-claim evidence is not purged.
- Recovery tests are deterministic (`assess-recovery.test.ts` 5 pass) with short polling via worker callbacks, not arbitrary sleeps.

## 10. Scoring golden cases and NE

- Exact rational implementation and tests confirm: worked example `60.833333333333` stored / `60.83` display, weighted mean `3.65`, B2; minimum ratings yield `50/3`? (test confirms `16.666666666667` final at all-1 example in existing suite); explicit band boundary tests A1/A2/B1/B2/C1/C2 pass.
- Required `ne` produces `status: withheld`, null final score/weighted mean/CEFR, preserves dimension statuses; insufficient speech and `technical_failed` speech never fabricate pronunciation.

## 11. Integrated journey results J01–J10

| Journey | Result | Evidence / limitation |
|---|---|---|
| J01 successful end-to-end | PARTIAL (DB/API verified) | Worker-produced completed result `60.833333333333`, B2, 6 dimensions, feedback and result projection in `assess-conversation`/`assess-recovery`; browser-visible path not run. |
| J02 insufficient evidence | PASS (DB/API) | `withheld` on NE; `insufficient` speech path; no fabricated score/zero. |
| J03 transient provider failure | PASS (DB/API) | Bounded evaluator retry tests; stale-claim failure cannot corrupt newer result. |
| J04 permanent failure/expired evidence | PASS (DB/API) | `failed` terminal with `EVIDENCE_EXPIRED` / exhaustion and safe evidence cleanup. |
| J05 version immutability | PASS (DB) | Sealed configuration immutable assertion; session/result version pins covered by existing tests. |
| J06 dispatch failure | PASS (DB/worker) | Pending row reconciliation → worker completion test. |
| J07 post-commit failure | PASS (DB/worker) | Statistics enqueue failure kept result; reconciliation recomputed statistics. |
| J08 authorization/cache | PASS (unit/API), browser pending | Existing authorization/result/caching tests in full unit/fast/integration; browser refresh path not run. |
| J09 historical compatibility | PASS | Historical schema upgrade test passed in unit suite; no schema/migration change. |
| J10 shared-module regression | PASS | B04 24 pass; activities assets 3 pass; fast/unit/integration all pass. |

## 12. Final gates G01–G15

See [gates.csv](gates.csv). Summary: G01 format PASS; G02 lint PASS (0 errors, 2 pre-existing warnings); G03 typecheck PASS; G04 contracts/parity/types/fixtures PASS; G05 fast PASS 1347; G06 unit PASS 2194 pass/4 skip (2198 tests, 199 files); G07 integration PASS 57 pass/2 skip; G08 targeted DB/API tests PASS (72 checks across listed files; not additive with suites); G09 browser E2E **NOT RUN**; G10 build + artifacts PASS (key `a119269d87d9`, BUILD_ID `Z5d0uYo3f6S0YMl5AzDIl`, 8 checks); G11 migration scope-limited PASS; G12 P14 fault injection PASS (6 tests); G13 academic manifest PASS; G14 offline isolation observed PASS; G15 Git/evidence reconciliation PASS.

## 13. Initial failures, corrections and retries

See [gates.csv](gates.csv) §Initial failures: nullable rubric ID + raw-row typing errors fixed; P07 fixture JSON/configuration-key corrections; P14 fixture stale timestamp corrected for the updated-at trigger and stored rational score assertions aligned; first unit run exposed scheduler manifest counts, corrected with classification CSV/manifest update; Prettier reformatting applied. No expected outcome was changed to hide a failure.

## 14. Independent reviews

Read-only independent reviewer session `49a8c600-b3b7-4636-b781-b60441eb6d72` was launched through Orca OMP chat on verified route `9router/opg/subq-savant-1.4-free` (`resolvedModelIsFallback:false`). Findings 1–3 (claim heartbeat, sealed-unit classification, cached speech reassessment) were fixed in `b153f816` with regression coverage; findings 4–7 are recorded as declared limitations/follow-ups in [review.md](review.md). No reviewer authored the changes under review.

## 15. Child commits and integration history

The four child commits and four `--no-ff` merge commits are listed in [worktree-integration.md](worktree-integration.md). Post-merge M0 fixes resolved static typing/format/test-classification issues (`39819fa8…`), then independent-review corrections (claim heartbeat, sealed-unit classification, cached speech reassessment) produced frozen runtime candidate `b153f816…`; the documentation commit follows that candidate.

## 16. Schema and migration changes

None. No new tables, columns, indexes, contracts or migrations were introduced. Disposable PostgreSQL 18.3 initialized from the existing migrations for tests.

## 17. Offline isolation and observed traffic

- Test and build processes forced `AI_PROVIDER_MODE=mock`, `AI_LIVE_MODE=mock`, `AI_EVALUATOR_MODE=mock`, `AI_SPEECH_MODE=mock`, `AI_TTS_MODE=mock`; real provider keys were cleared/absent.
- No real Gemini/Azure/TTS/SMTP or cloud storage credentials were used; tests used mock adapters, memory evidence store, fake transports and loopback/disposable local services only.
- No observed external application provider traffic; this is an observed test-process/test-runtime statement, not a host-wide packet-capture proof.

## 18. Remaining resources and Git status

- Disposable PostgreSQL container `iserve-run2-postgres` on loopback `5803` was used and is removed after final verification.
- Four child worktrees and branches are intentionally preserved; foreign `i-serve-ui-refinement` worktree and `t1`/`t2` slots untouched.
- Owner changes (`.gitignore`, untracked PNG) preserved; no push, remote sync, force operation, branch/worktree deletion, or history rewrite.

## 19. Durable evidence paths

- `docs/feature/conversation/run-2/report.md`
- `docs/feature/conversation/run-2/acceptance.md`
- `docs/feature/conversation/run-2/gates.csv`
- `docs/feature/conversation/run-2/review.md`
- `docs/feature/conversation/run-2/academic-inventory.md`
- `docs/feature/conversation/run-2/worktree-integration.md`
- ADR-106 in `docs/DECISIONS.md`

## 20. Remaining researcher, product and real-provider decisions

- O-01/O-03: final CEFR weights/cut scores/calibration and 5-item Catch the Point session scoring policy.
- O-04: simulation operation authority/adaptive question wording/closing variants.
- O-06/O-12: Language Boost thresholds, item counts, phrase policy, retry/audio policy.
- O-11: real provider model IDs, credentials, region and cost/privacy ratification.
- P04 final mixed-modality scoring, P05 final vocabulary scoring, P12 adaptive generation remain intentionally out of scope.
- Browser E2E (worker-produced result + pending-to-terminal refresh) remains an explicit verification gap.

## 21. Questions genuinely needed from Bu Eka

1. Confirm final scoring basis/cut scores and whether the 5-item Catch the Point subset is scored on its actual available points.
2. Confirm written-vs-spoken modality for Catch the Point items.
3. Confirm Language Boost numeric thresholds, item counts, two-word phrase rule, retry/similarity policy and reference-audio policy.
4. Confirm final simulation-authority/closing wording rules (O-04) where the source allows alternatives.
5. If original DOCX re-extraction is required for audit, provide the authoritative files; the tracked academic index was used for this run.

## 22. Recommended next work

1. Run browser E2E on an isolated E2E database/slot and add the worker-produced Conversation result journey (`P02-A16`) plus pending-to-terminal refresh.
2. Complete reviewer re-check after any E2E/browser corrections; then freeze the next candidate if runtime changes.
3. Obtain researcher decisions O-01/O-03/O-04/O-06/O-11/O-12 before enabling any real provider or publishing unsealed content.

## 23. Handover for the main i-Serve project chat

RUN 2 integrated local branches `conv-p07-config`, `conv-p08-content`, `conv-p02-assessment`, `conv-p14-recovery` into `conversation-production` at frozen runtime candidate `b153f816dde764d85885367bf3474be9d8f53ef6d8386befcda4f1e2826213d8`; offline fast/unit/integration/contracts/build gates passed after review fixes. Remaining gates are browser E2E (including worker-produced result), independent re-review/E2E closure and researcher/provider approvals. No push, deployment, owner acceptance or real AI activation occurred.
