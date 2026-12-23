# RUN 3 — Architecture and Cross-Domain Boundaries

## P04 / P12 boundary
- **P12 (H4) owns selection-time eligibility**: `src/features/learning-content/contextual-eligibility.ts` validates versioned draft rules, derives verified conversation facts/events/objectives from the persisted qualifying prerequisite conversation and sealed conversation configuration, filters candidates before category quorum, and fails atomically with explicit localized `READINESS_FAILED` (`CONTEXTUAL_ELIGIBILITY_INSUFFICIENT_CANDIDATES`) when insufficient.
- **P04 (H1) owns submitted-answer interpretation and assessment**: `src/features/activity/mixed-answer-assessment.ts` parses the published boolean key, separates comprehension evidence from speaking evidence, and withholds final scores unless an explicit synthetic policy applies.
- **Shared boundary (M0)**: `activity-lifecycle.ts` passes the logical scenario slug plus prerequisite conversation/configuration ids into `selectCategorizedQuestionPackage`; H1/H4 never duplicate each other's selector or scorer.

## P04 detail
- `assess-activity.ts` loads each slot's question row (questionType, configurationVersionId, referenceAnswer) and its accepted answer (answerType, booleanValue, status). Boolean slots never call the speech adapter; audio slots keep the existing speech evidence path.
- Mixed-answer sessions route through `evaluateMixedAnswerAssessment`. Real-content sessions always return `{kind:'withheld'}` with versioned reason (e.g. `mixed_answer_final_formula_unapproved_v1`), preserving evidence separation in `scoreDetails`. Explicit synthetic sessions (persisted `synthetic` flag AND sealed `[SYNTHETIC]` unit/rubric provenance) produce a provisional comprehension percentage (`kind: 'activity_mixed_answer'`, `provisionalSyntheticFinalScore`) and never a CEFR level.
- Boolean cannot be activated as synthetic by client payload/title alone. Genuine zero (`earnedPoints: 0`) is distinct from missing/invalid/unanswered/withheld.
- Idempotency preserved via existing claim/revision/`assessed_at IS NULL` guards; synthetic completion purges temporary evidence and enqueues statistics recomputation.

## P05 detail
- `vocab-scoring.ts` adds a strict versioned synthetic-only policy (`selection_policy.assessmentPolicy`, `progressionPolicy {policyKey}`) validated against sealed config columns (`itemCount`, `minimumScore`, `maxAcademicAttempts`). Invalid versions/scope/approval/aggregation/thresholds/rounding/textKinds fail closed with `409 ACADEMIC_POLICY_REQUIRED`.
- Aggregation is exact integer half-up (`roundDecimalHalfUp`/`aggregateVocabScores`) supporting `best|latest|average|first`. The worker loads/validates policy inside the claim transaction; only synthetic sessions aggregate. Real sessions stay `withheld` with null score, no feedback, no provider usage row.
- Retry lifecycle: item row locked `FOR UPDATE`, prior academic attempts counted inside transaction, `retryThreshold` and `maxAcademicAttempts` enforced; technical/insufficient audio attempts remain non-academic (no learner zero). Synthetic classification is server-authoritative via existing policy gate.
- Legacy synthetic sessions without explicit policy retain the pre-existing average (0 decimals) behavior.

## P06 detail
- `src/features/calibration/` provides fixture schema (`fixture-schema.ts`), independent exact-rational oracle (`oracle.ts`, no import of `src/features/conversation/scoring.ts`), comparison/report (`compare.ts`), and anonymized human-rating template (`human-template.ts`). `scripts/calibration/run.ts` is deterministic and exposed as `bun run calibration:report`.
- Golden example and all six band boundaries verified; unconfigured tolerances report `NOT_ASSESSED`; no researcher approval / real-provider accuracy claim.

## P12 detail
- Rule model `schemaVersion: 1`, keyed by stable `sourceKey` + `scenarioSlug`, requirements `verified_fact | verified_event | verified_objective` and `negatesFactKeys`. Activation requires server env `ISERVE_CONTEXTUAL_ELIGIBILITY_DRAFT=true` AND a server-registered rule set keyed by exact configuration version; default OFF leaves static selection unchanged.
- Facts derive solely from persisted conversation state (`objectiveOutcomes`, `objectiveSchemaVersion`) and sealed `conversation_configurations`; accepted events replay in durable order, `invalidatesFactKeys` supported, objectives require `met` + authoritative verified-fact coverage; missing/malformed/wrong-version evidence yields empty set. No client facts/rules, no transcripts, no AI calls, no schema or public contract change.

## Data and contracts
- No schema/migration/contract changes (see `migration-rollback.md`).
- Existing `assessment_results.score_details` JSON carries new `activity_mixed_answer` detail; existing readers are tolerant/generic.
- New test/evidence files only; no secrets or participant data.
