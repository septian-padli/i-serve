# RUN 2 Acceptance Reconciliation (P07 / P08 / P02 / P14)

> **Runtime candidate:** `b153f816dde764d85885367bf3474be9d8f53ef6d8386befcda4f1e2826213d8`
> **Base:** `25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178`
> **Offline boundary:** only mock AI modes, fake transports, disposable PostgreSQL and synthetic audio were used. Browser E2E and independent reviewer outcomes are recorded separately in [review.md](review.md) and [gates.csv](gates.csv).

## P07 — AI configuration and version binding

| ID | Status | Evidence / limitation |
|---|---|---|
| P07-A01 | `VERIFIED_EXISTING_BEHAVIOR` | Config identity is pinned on publication, session and assessment result; integration tests parse provenance and duplicate delivery keeps the same rows. |
| P07-A02 | `FIXED_AND_VERIFIED_OFFLINE` | Synthetic bundles are identifiable by `synthetic-default-*` configuration keys and synthetic rubric sources; publish-time validation records that identity. |
| P07-A03 | `FIXED_AND_VERIFIED_OFFLINE` | `publishActivityConfig` rejects non-synthetic content with no config and rejects explicit synthetic bundles for non-synthetic content (`ai-config-publication.test.ts`). |
| P07-A04 | `FIXED_AND_VERIFIED_OFFLINE` | Missing, unsealed, mis-typed or rubric-unsealed bundles return `409 READINESS_FAILED` with a specific `AI_CONFIGURATION_REQUIRED` / `AI_CONFIGURATION_INVALID` issue. |
| P07-A05 | `VERIFIED_EXISTING_BEHAVIOR` | Per-capability `AI_*_MODE` resolution and fail-closed real configuration remain covered by existing unit tests. |
| P07-A06 | `FIXED_AND_VERIFIED_OFFLINE` | Published scenario/config/rubric bindings are validated before sealing; sealed versions remain immutable under the database guard (asserted). |
| P07-A07 | `VERIFIED_EXISTING_BEHAVIOR` | Sessions and results pin version IDs; sealed rows cannot be mutated; configuration change tests remain in the unit suite. |
| P07-A08 | `VERIFIED_EXISTING_BEHAVIOR` | Worker claim loads the session's pinned configuration and result references; assessment/recovery tests pass with the pinned bundle. |
| P07-A09 | `VERIFIED_EXISTING_BEHAVIOR` | Offline tests use `AI_*_MODE=mock` and explicit mock adapters; no real provider keys were configured. |
| P07-A10 | `ENGINEERING_VERIFIED_WITH_DECLARED_LIMITATION` | Published configuration JSON contains no credential fields; existing Pino redaction tests pass. Host-wide traffic/secret scan was not performed. |
| P07-A11 | `VERIFIED_EXISTING_BEHAVIOR` | Seeded/legacy sealed bundles still publish; seed and historical-upgrade tests pass with the new validation. |
| P07-A12 | `ENGINEERING_VERIFIED_WITH_DECLARED_LIMITATION` | Configuration metadata is validated offline; real provider model/credential validation remains `PENDING_REAL_PROVIDER_VALIDATION`. |

## P08 — Academic content readiness

| ID | Status | Evidence / limitation |
|---|---|---|
| P08-A01 | `VERIFIED_EXISTING_BEHAVIOR` | `academic-parity.test.ts` asserts 2 units, 4 scenarios, 20 items each, 80 total. |
| P08-A02 | `VERIFIED_EXISTING_BEHAVIOR` | Fixtures match the tracked academic indexes; source manifest records relative paths and SHA-256 checksums. Original DOCX re-extraction is not claimed. |
| P08-A03 | `VERIFIED_EXISTING_BEHAVIOR` | All 80 source keys are unique and sequential (`U2-C1-01..20`, etc.); item counts match the academic indexes. |
| P08-A04 | `VERIFIED_EXISTING_BEHAVIOR` | Per-item reference answers, expected points and 5/5/5/5 category quorums are asserted; case studies carry two points. |
| P08-A05 | `VERIFIED_EXISTING_BEHAVIOR` | Verified simulation facts and cautious allergy/compensation wording remain in fixtures and parity tests. |
| P08-A06 | `VERIFIED_EXISTING_BEHAVIOR` | Unit/Conversation policy gates and research boundaries remain unchanged. |
| P08-A07 | `VERIFIED_EXISTING_BEHAVIOR` | 20 Unit 2 vocabulary items have no Indonesian meanings (never invented); 35 Unit 5 items match the supplied bilingual meanings. |
| P08-A08 | `VERIFIED_EXISTING_BEHAVIOR` | Catch the Point banks and Vocab Focus pools remain honest drafts; no reviewed/generated audio is claimed. |
| P08-A09 | `VERIFIED_EXISTING_BEHAVIOR` | Readiness/publication behavior is covered by existing tests; P07 binding now validates sealed configuration metadata at publish. |
| P08-A10 | `VERIFIED_EXISTING_BEHAVIOR` | Source content and synthetic/test fixtures remain distinguished by `[SYNTHETIC]` labels and documentation. |
| P08-A11 | `VERIFIED_EXISTING_BEHAVIOR` | Historical versions and source keys remain stable; sealed version immutability is unchanged. |
| P08-A12 | `FIXED_AND_VERIFIED_OFFLINE` | [academic-inventory.md](academic-inventory.md) records the sanitized source manifest, gaps and unresolved researcher decisions. |

## P02 — Conversation assessment end-to-end

| ID | Status | Evidence / limitation |
|---|---|---|
| P02-A01 | `VERIFIED_EXISTING_BEHAVIOR` | Finalization creates the durable pending `assessment_results` row; tested end-to-end in `assess-conversation.test.ts` and recovery tests. |
| P02-A02 | `VERIFIED_EXISTING_BEHAVIOR` | Worker processes the claimed session and loads its temporary evidence; evidence/cleanup behavior tested. |
| P02-A03 | `VERIFIED_EXISTING_BEHAVIOR` | Provider judgment and speech evidence are schema-validated; malformed/NE cases are covered. |
| P02-A04 | `VERIFIED_EXISTING_BEHAVIOR` | Six dimensions and weights are processed with exact rational arithmetic. |
| P02-A05 | `ENGINEERING_VERIFIED_WITH_DECLARED_LIMITATION` | Exact worked example produces rational `60.833333333333` (displayed 60.83), weighted mean `3.65`, level `B2` in scoring/worker tests; browser display rounding not re-exercised. |
| P02-A06 | `VERIFIED_EXISTING_BEHAVIOR` | Unrounded boundary bands (A1–C2) are covered by `scoring.test.ts`. |
| P02-A07 | `VERIFIED_EXISTING_BEHAVIOR` | Required `ne` withholds aggregate score/CEFR and persists dimension statuses; tested. |
| P02-A08 | `FIXED_AND_VERIFIED_OFFLINE` | `enforceSpeechPronunciationPolicy` converts pronunciation ratings to `ne` with no valid scored speech evidence; included in unit and worker tests. |
| P02-A09 | `VERIFIED_EXISTING_BEHAVIOR` | Result, dimension details and feedback are persisted atomically; result schema tests pass. |
| P02-A10 | `VERIFIED_EXISTING_BEHAVIOR` | Feedback status remains independently `completed` / `not_applicable` / `failed`; assessed result states are distinct. |
| P02-A11 | `VERIFIED_EXISTING_BEHAVIOR` | Student result/history reads agree with durable rows in existing API tests and full unit suite. |
| P02-A12 | `VERIFIED_EXISTING_BEHAVIOR` | Authorized lecturer result visibility is covered by existing result/statistics tests. |
| P02-A13 | `VERIFIED_EXISTING_BEHAVIOR` | Cross-student result isolation is covered by existing authorization tests. |
| P02-A14 | `VERIFIED_EXISTING_BEHAVIOR` | Result projection exposes scenario, rubric, AI configuration and session version pins. |
| P02-A15 | `ENGINEERING_VERIFIED_WITH_DECLARED_LIMITATION` | Polling/terminal projection logic is covered by fast/unit tests; browser pending-to-terminal refresh was not executed. |
| P02-A16 | `IMPLEMENTED_PENDING_VERIFICATION` | Worker-produced result is verified in DB/API integration tests; the actual browser-visible worker journey was not executed in this run. |
| P02-A17 | `VERIFIED_EXISTING_BEHAVIOR` | Withheld and failed results remain distinguishable from valid completed scores and from numeric zero; tests pass. |
| P02-A18 | `VERIFIED_EXISTING_BEHAVIOR` | Full unit suite, fast suite, B04 and conversation integration tests pass; no regression to Activity/Vocab withholding. |

## P14 — Worker recovery and reliability

| ID | Status | Evidence / limitation |
|---|---|---|
| P14-A01 | `VERIFIED_EXISTING_BEHAVIOR` | Finalization persists a pending result even when dispatch fails; recovery test starts from that row. |
| P14-A02 | `FIXED_AND_VERIFIED_OFFLINE` | `reconcileConversationAssessments` re-enqueues pending work; recovery test observes worker completion. |
| P14-A03 | `FIXED_AND_VERIFIED_OFFLINE` | Durable pending row survives missed dispatch and is processed by reconciliation. |
| P14-A04 | `FIXED_AND_VERIFIED_OFFLINE` | Stale `processing` claims older than the threshold are re-enqueued and safely reclaimed. |
| P14-A05 | `FIXED_AND_VERIFIED_OFFLINE` | Stale claim reclaim is covered by `assess-recovery.test.ts`; fresh claims are left untouched. |
| P14-A06 | `FIXED_AND_VERIFIED_OFFLINE` | Duplicate delivery is guarded by revision/assessed-at checks; duplicate test confirms one dimension set. |
| P14-A07 | `VERIFIED_EXISTING_BEHAVIOR` | Revision check prevents a stale worker overwriting a newer commit; stale-failure evidence test added. |
| P14-A08 | `VERIFIED_EXISTING_BEHAVIOR` | Existing bounded evaluator retries are exercised by `assess-conversation.test.ts`. |
| P14-A09 | `VERIFIED_EXISTING_BEHAVIOR` | Permanent failures reach `failed` with failure code; existing tests pass. |
| P14-A10 | `VERIFIED_EXISTING_BEHAVIOR` | Pre-commit failure preserves evidence for retry; stale claim test additionally confirms newer-owner evidence survives. |
| P14-A11 | `FIXED_AND_VERIFIED_OFFLINE` | Post-commit statistics enqueue failure returns the result and state reconciliation later recomputes statistics. |
| P14-A12 | `VERIFIED_EXISTING_BEHAVIOR` | Missing/expired evidence reaches explicit `EVIDENCE_EXPIRED` failure and safe cleanup. |
| P14-A13 | `VERIFIED_EXISTING_BEHAVIOR` | Evidence cleanup failure path and orphan sweep are existing tested behavior. |
| P14-A14 | `FIXED_AND_VERIFIED_OFFLINE` | Stale worker no longer purges evidence when it does not own the revision; explicit test. |
| P14-A15 | `FIXED_AND_VERIFIED_OFFLINE` | Statistics recovery is derived from aggregate `calculated_at` lag; recovery test confirms row becomes fresh. |
| P14-A16 | `VERIFIED_EXISTING_BEHAVIOR` | Retries reload the pinned session configuration/identity; recovery tests process the correct session. |
| P14-A17 | `FIXED_AND_VERIFIED_OFFLINE` | Duplicate delivery does not create duplicate dimension rows; tests assert 6 dimension rows after duplicate call. |
| P14-A18 | `FIXED_AND_VERIFIED_OFFLINE` | Fault injection tests cover missed dispatch, stale claim, duplicate delivery, stale failure and statistics enqueue failure. |
| P14-A19 | `VERIFIED_EXISTING_BEHAVIOR` | Bounded evaluator retries and batch-limited reconciliation avoid uncontrolled retry/resource loops. |
| P14-A20 | `VERIFIED_EXISTING_BEHAVIOR` | Full unit, fast, integration and B04 regressions pass with shared worker/queue changes. |
