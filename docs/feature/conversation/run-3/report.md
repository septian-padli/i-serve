# RUN 3 Consolidated Report

## 1. Executive conclusion
- **Overall verdict:** `RUN 3 ENGINEERING VERIFIED OFFLINE — READY FOR PADLI OWNER ACCEPTANCE WITH EXPLICIT ACADEMIC, LIVE-VALIDATION AND PRE-EXISTING ARCHITECTURE LIMITATIONS`.
- P04, P05, P06 and P12 engineering capabilities were implemented in four parallel child worktrees, independently reviewed, corrected, re-verified and integrated into `conversation-production`.
- Real-session scores remain withheld where academic policy is unapproved; no real AI provider, network, production/development database or participant data was used.

## 2. Domain status
| Domain | Verdict | Summary |
| --- | --- | --- |
| P04 | `ENGINEERING VERIFIED OFFLINE` | Mixed Boolean/audio assessment separates comprehension and speaking, collects speech only for audio slots, withholds real final formula, demonstrates synthetic-only provisional comprehension score, genuine zero distinct from missing; 7/20 supplied boolean keys parseable (13 explanatory fail closed as `invalid_key`, researcher normalization required). |
| P05 | `ENGINEERING VERIFIED OFFLINE` | Versioned synthetic-only policy (aggregation, half-up rounding, retry threshold `<= minimumScore`, attempts, textKinds), strict validation, attempt locking, synthetic-only aggregation, real-session withholding; additive `VocabConfig.selectionPolicy.assessmentPolicy` contract extension; policy retry DB test remains legacy-lifecycle plus pure classifier boundaries (declared). |
| P06 | `VERIFIED OFFLINE` | Versioned synthetic golden dataset, independent exact-rational oracle, 22/22 golden and boundary/NE/audio invalid cases, comparison report with `UNCONFIGURED` tolerances, anonymized human template validated before write, deterministic CLI. No researcher approval or real-provider accuracy claimed. |
| P12 | `ENGINEERING VERIFIED OFFLINE — DRAFT / DEFAULT OFF` | Versioned draft rule model, server-side fact/outcome/event derivation from persisted qualifying conversation + sealed config, invalidation support, fail-closed rule validation, quorum exhaustion explicit failure, default-OFF static behavior preserved; mappings draft-only and require researcher approval. |
| Run 2.1 residuals | `RESOLVED EXCEPT LOW R21-05` | R21-01/02 unit abort/stale coverage, R21-03/04 withheld/failed statistics, R21-06 authoritative classification, R21-07 evidence reconciliation, R21-08 covered by targeted browser journeys. R21-05 low `assessed_at` transaction-start ordering edge characterized, fix direction documented, open Low. |
| P08 | `PARTIALLY VERIFIED OFFLINE — SOURCE GAP` | 13 local artifact hashes recomputed and matched; 80 questions / 100 points / 55 vocabulary / rubric worked example reconciled to extraction snapshots; original binary DOCX absent, not claimed. |

## 3. Candidate identities
- Baseline/parent start: `3824965b80d59d9d1d0845e1c3a815330ed355880bf43f2513f23a632ce9c8b0`.
- Foundation docs commit: `ad45c655150c4351dd4313d0789c8fb75875689c5e7ae6d9ff72f617d52a12ec`.
- Child commits: H1 `30ebd89ee475cd63d94a3d5ab56fed9779286b7805b128e7a78421c9c797f31e`; H2 `98c2d781fc404bb34d3f35d05aff2c5b072c73f328a416fc7996d9190f2c5acf`; H3 `e490c352e1943e7a5af3d97cce4c11623fe4aa4ddba22594d16bb8ba7cfdd2c9`; H4 `b675eb3a18586b4b19e5b26f0de6ae7e8db6583098b2ec47f14f7cb6a91a8fd6`; H5 `513b4aa2577a20382c57541544811b6dc78c584df7a1dc856a7901ea35fa5868`.
- Integration merges: P06 `c30f41461ea9f57b035ca723e40883d6a0a6a3ecce149979747b0cd0ebcd8b58`; P04 `d714ec498fee6fc25530ce6b1ae5fbc434a5cf94c6ac2f5778e69341707f6297`; P05 `acec10b3b5fa59bc6d66688e531a9af558f9ca2e6505f9df60585437fba7d147`; P12 `a6ac162d961fbb3cf8c6701826a8c9bc49ee05723f2c807635feb50a5c98935e`.
- Integration fixes: `f340013f7b94c6edbd452ba937ef975ad4e48f9c1bd61dd39a811d8be89f9868`; first frozen review candidate `82e3d6e7b668270ab67bda8053f5b451a4cd431cc988f0e99be903a09e060bd7`.
- Review corrections: `9f4d956589d8b9ca8acc5f616342665f7608624c8651124fe4a0250798e13fa7` (final tested runtime candidate).
- Production build: key `1441a2664e77`, BUILD_ID `xRmRdx7cPie1f9OU3j3Oa`; final docs-only commit follows.

## 4. Worktrees and implementation
| Worktree | Branch | Harness | Model (verified) | Child commit | Files | Owned implementation |
| --- | --- | --- | --- | --- | ---: | --- |
| parent `i-serve` | `conversation-production` | M0 (pre-existing owner session; actual context `9router/fr/deepseek/deepseek-v4.1-flash` — deviation recorded) | — | `9f4d9565` | 27+ | orchestration, integration, review corrections, evidence |
| `RUN3-Activity` | `conv-r3-activity` | H1 `0da1f66c...` | `9router/opg/hy4-flash` fallback false | `30ebd89e` | 5 | P04 mixed-answer module, worker, tests/doc |
| `RUN3-Vocab` | `conv-r3-vocab` | H2 `378be0a7...` | `9router/opg/hy4-flash` fallback false | `98c2d781` | 5 | P05 policy, lifecycle, worker, tests/doc |
| `RUN3-Calibration` | `conv-r3-calibration` | H3 `c96ec4d0...` | `9router/opg/hy4-flash` fallback false | `e490c352` | 9 | P06 calibration modules, CLI, golden fixture, tests/doc |
| `RUN3-Context` | `conv-r3-context` | H4 `f0ad4fe6...` | `9router/opg/hy4-flash` fallback false | `b675eb3a` | 8 | P12 eligibility engine, selection integration, tests/inventory/docs |
| parent (isolated scope) | `conversation-production` | H5 `b873d796...` | `9router/opg/hy4-flash` fallback false | `513b4aa2` | 5 | isolated residual tests + R21 report |

All child worktrees remain preserved for review. M0 wrote no child implementation; M0 integration corrections are recorded in `f340013` and `82e3d6e7`; review corrections in `9f4d9565`.

## 5. Subagents and orchestration
- Implementation lanes H1–H4 ran concurrently from baseline with exact model `9router/opg/hy4-flash`, `resolvedModelIsFallback:false` (verified in OMP session metadata).
- H5 residual QA ran in parent isolated scope on `9router/opg/hy4-flash`.
- Four fresh read-only independent reviewers H5-I1..I4 used `9router/opg/subq-savant-1.4-free` (`resolvedModelIsFallback:false`): sessions `17239c15...`, `8fde59c8...`, `00794f55...`, `42f2244f...`.
- Two fresh re-reviewers H5-R1 (`2b042af7-5b21-4c8b-ab43-8b8eae88f74f`) and H5-R2 (`536113d3-c390-4793-8088-7e2450b0cdb8` or its accepted replacement) used the same SubQ route on corrected candidate `9f4d9565`.
- Planned internal subagent roles were executed within lanes; no quota-driven spawns. H1 spawned one internal research task without write ownership.
- **M0 deviation:** the M0 session was pre-existing on the operator workstation with actual context `9router/fr/deepseek/deepseek-v4.1-flash`, not the mandated `9router/opg/deepseek-v4.1-flash`. It was not silently substituted; all other harnesses/reviewers used exact `9router/opg/*` routes with fallback false.

## 6. Main changes per domain
- **P04:** `src/features/activity/mixed-answer-assessment.ts`; `src/worker/handlers/assess-activity.ts` (speech collection before evaluation, valid speech count fix, separated score details, synthetic-only provisional score with `weighted_mean/cefr_level null`, evidence purge + statistics enqueue, terminal guard); tests/fixture updates; doc.
- **P05:** `src/features/vocab-focus/vocab-scoring.ts` (strict policy, half-up aggregate, `classifyVocabItemOutcome`, validation invariants); `vocab-lifecycle.ts` (policy validation, null-check order, item lock/outcome helper); `assess-vocab.ts` (policy in claim, synthetic-only aggregation, invalid policy terminal failure); contract extension; tests/doc.
- **P06:** `src/features/calibration/{fixture-schema,oracle,compare,human-template}.ts`; `scripts/calibration/run.ts`; synthetic golden dataset; tests; doc; `calibration:report` script.
- **P12:** `src/features/learning-content/contextual-eligibility.ts`; selection/lifecycle/question-eligibility integration; draft inventory; tests/docs.
- **Residuals:** `tests/run-3-residuals/*`, `docs/feature/conversation/run-3/run-2-1-residuals.md`.

## 7. Database, contract and rollback
- No schema/migration change (`drizzle/`, `src/infrastructure/database/schema/` untouched).
- One additive contract extension: `VocabConfig.selectionPolicy.assessmentPolicy` in canonical schema, DTO, generated bundle and api-types; existing `{policyKey}` remains valid; `contracts:verify/fixtures/test` pass.
- `assessment_results.score_details` gains `kind: 'activity_mixed_answer'` inside existing JSON column; existing consumers read generically.
- Rollback: revert RUN 3 merge/fix commits in reverse order; no DB rollback needed; P12 flag removal restores static selection; see `migration-rollback.md`. ADR-107 records decisions.

## 8. Gates summary (G00–G20)
See [gates.csv](gates.csv) for exact commands/counts. Highlights:
- G01 format PASS; G02 lint PASS (0 errors, 2 baseline warnings); G03 typecheck PASS; G04 contracts PASS (478).
- G05 fast 1354 pass; G08 P04 unit 9 + b04 DB 25 + assess-activity 1; G09 P05 unit 5 + assess-vocab 2 + vocab-api 6; G10 calibration 19 pass + CLI 22/22 deterministic; G11 P12 unit 15 + selection DB 3; G12 worker recovery 12 + residual tests 9; G13 academic parity/hash pass; G14 historical upgrade 1.
- G15 production-build targeted browser journeys: `zz-run-2-1-worker-result`, `catch-the-point`, `vocab-focus-b05` = 3/3 pass on clean `iserve_e2e_r3_test`; build key `1441a2664e77`.
- G06/G07 managed full suite runners NOT_RUN (foreign slots t1/t2, no Docker); G16 full 159-test Playwright NOT_RUN (coverage limitation). Targeted equivalents run.

## 9. Failures, retries and root causes
1. Disposable PG 16.3 lacked native PG 18 `uuidv7()`: installed local `uuidv7()` shim inside the disposable cluster only; baseline DB tests then passed.
2. Two parallel DB test batch files shared `iserve_r3_test` and reset each other's schema: re-ran serially with separate databases; passed.
3. First browser run failed missing `BOOTSTRAP_LECTURER_EMAIL/PASSWORD`: supplied synthetic bootstrap env; passed.
4. Second browser run on stale reused E2E database failed fixture rows (`Approve All Audio` / table row not found): reset only disposable `iserve_e2e_r3_test`; 3/3 passed.
5. First review found HIGH P04 mixed unreachable / schema constraint and HIGH P05 retry invariant, plus MEDIUMs; corrections `9f4d9565` verified; re-review recorded below.
6. H4 selection integration initially omitted `scenarios.slug` (typecheck) and H2 test typing; fixed in integration commits.

## 10. Independent review and re-review
First-round findings/dispositions in [review.md](review.md): all HIGH and material MEDIUM fixed and verified; LOW items fixed or documented; open items: R21-05 Low watermark edge, I2-07 lock-across-provider latency refactor deferred, H5-07 partial (runtime re-validates), H5-09 pre-existing content-label synthetic classification boundary (MEDIUM pre-existing, deferred with owner architecture linkage). Re-review on corrected `9f4d9565`: H5-R1 **PASS_WITH_LIMITATIONS** (`2b042af7-5b21-4c8b-ab43-8b8eae88f74f`), H5-R2 **PASS_WITH_LIMITATIONS** (`536113d3-c390-4793-8088-7e2450b0cdb8`); R2-01 stale doc counts fixed; no new material finding.

## 11. Offline isolation and privacy
- `tests/setup/offline-ai.ts` forces all AI modes mock and deletes provider keys; `config.ts`/`runtime.ts` fail closed on incomplete real config; loopback SMTP ownership; mock storage; no network/pull/install/provider call observed. No transcript persistence, no permanent audio, no participant data. Isolated local PG on loopback only. See `offline-isolation.md`.

## 12. Owner-preserved changes and cleanup
- Preserved owner untracked `orca-paste-1797994161988-6025c22a-2d70-43b0-acbc-bf926734bc5b.png` and local `PROMPT.md` ignore state; never staged.
- Foreign worktree `i-serve-ui-refinement` (`caching-refinement`) and test slots `t1`/`t2` untouched; no push/fetch/deploy/merge into unrelated branches; child worktrees and branches preserved.
- Disposable local PostgreSQL cluster (`/tmp/iserve-r3-pg`, port 5544) is owned by this run and is stopped at cleanup; build artifacts `.next`/`.build` remain standard ignored outputs. No run-owned server/worker/browser process remains.

## 13. Academic decisions pending (Bu Eka)
See [academic-decisions.md](academic-decisions.md) priority questions: five-item Catch the Point scoring basis/weights; canonical true/false keys for 13 explanatory supplied keys; per-category point authority; Language Boost aggregation/retry/pass threshold and release; vocabulary phrase rule/`Cross-contact` and Unit 2 phrase count; Unit 2 Indonesian glosses; P12 contextual mappings/manual-finish semantics; human calibration ratings/tolerances; original binary DOCX provenance.

## 14. Remaining work / next steps
- Obtain researcher answers to the priority academic decisions.
- Decide owner architecture for a server-owned synthetic/fixture marker (H5-09) if content-label classification is to be replaced.
- Implement transaction-ordered `assessed_at`/statistics watermark fix for R21-05 and invert its characterization test.
- Add dedicated DB test for persisted-malformed vocab policy and a policy-threshold DB retry session (H5-04/I2-01 hardening).
- Optionally add a dedicated post-conversation-mutation snapshot test (P12-A15) and browser withheld-terminal assertion (P05-A19).
- Run full serialized Playwright (G16) and managed unit/integration suites on a slot-ready host before release freeze.
- Live-provider validation remains a separate approved activity with credentials, privacy consent and approved academic policy.
