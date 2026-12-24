# P12 Contextual Question Eligibility (DRAFT / SIMULATION-ONLY)

Status: **Implementation draft, default OFF.** No academic dependency mapping has been approved. The production and research-validated static bank behavior is unchanged unless an explicit server-side activation flag is set and a server-owned draft rule set is registered.

## Scope and boundaries

- P12-A01..A18 delivered in `src/features/learning-content/contextual-eligibility.ts` and `src/features/activity/question-selection.ts`.
- No schema, migration, API contract, `assess-activity`, answer-key or slot-contract changes. H1 owns mixed-answer assessment.
- No new AI calls and no persistent transcripts. All evidence derives from the already persisted qualifying prerequisite conversation session and its sealed conversation configuration.

## Rule model (schemaVersion 1)

```ts
interface ContextualRuleSet {
  schemaVersion: 1;
  rules: Array<{
    schemaVersion: 1;
    sourceKey: string;          // stable academic id from activity_questions.source_key
    scenarioSlug: string;       // logical scenario binding
    requires: Array<
      | { kind: 'verified_fact'; factKey: string }
      | { kind: 'verified_event'; eventKey: string; outcomeKeys?: string[] }
      | { kind: 'verified_objective'; objectiveKey: string }
    >;
    negatesFactKeys?: string[];
  }>;
}
```

`validateContextualRuleSet` uses strict Zod parsing plus semantic checks against the sealed scenario config. It fails closed on unknown schema version, unknown requirement kind, empty key, duplicate rule/requirement, contradictory `requires`+`negatesFactKeys`, and unknown fact/event/outcome/objective keys. Issues map to localized bilingual `DomainFailure` objects via `contextualActivationIssues` (`status: 409`, `code: READINESS_FAILED`, `CONTEXTUAL_ELIGIBILITY_*` issue codes).

`DRAFT_CONTEXTUAL_RULE_REGISTRY` is a server-side `Map<configurationVersionId, ContextualRuleSet>` that starts empty. `registerDraftContextualRuleSet` validates before insertion. Request payloads are never consulted for eligibility, facts or rules (P12-A03).

## Activation guard

`isContextualEligibilityEnabled()` reads `ISERVE_CONTEXTUAL_ELIGIBILITY_DRAFT === 'true'` from server `process.env`. Default: OFF. When OFF, `filterCandidatesByContextualEligibility` returns the pool untouched without touching the database, so selection behavior is identical to the approved static bank (P12-A10). When ON, only a registered rule set keyed by the exact `configurationVersionId` activates filtering; all other configurations stay on the static path.

## Evidence derivation

`filterCandidatesByContextualEligibility` loads the single qualifying prerequisite conversation session (already verified by `findQualifyingConversation` for the same student, logical scenario, pinned sealed scenario version and qualifying end reasons) joined by `conversationConfigurationVersionId` to `conversation_configurations`. It reads `objectiveOutcomes` and `objectiveSchemaVersion` from `conversation_sessions`, plus `simulationFacts`, `simulationEvents`, `objectiveRules` from `conversation_configurations`.

`deriveVerifiedConversationFacts` replays persisted event refs in durable order:
- An event/outcome ref counts only if both keys exist in the sealed config; unknown or malformed refs are ignored.
- Outcome `factKeys` become verified facts; `invalidatesFactKeys` suppress stale facts until a strictly later confirming event (last-event-wins, mirroring `objective-evaluator.ts`).
- An objective is authoritative only when `status === 'met'`, `objectiveSchemaVersion === OBJECTIVE_STATE_SCHEMA_VERSION`, and every `verifiedFactKeys` entry currently holds.
- Missing, malformed or wrong-version data yields an empty evidence set: requirements stay unsatisfied, never invented (P12-A02, A05, A06, A07).

`isRuleSatisfied` requires every `requires` entry and no `negatesFactKeys` fact to be currently verified. `verified_event` supports `outcomeKeys` for alternative legitimate outcomes.

## Selection integration

`selectCategorizedQuestionPackage` filters the pool before `planCategorizedQuestionPackage` and before `isSelectableCandidate`/category-quorum/cycle logic. Categories, composition, fixed order and cycle bookkeeping stay unchanged (P12-A11, A14). If filtering leaves fewer than `QUESTION_CATEGORY_QUORUM[questionType]` candidates, `contextualInsufficientCategoryFailure` fails atomically with a bilingual actionable `READINESS_FAILED` failure (`CONTEXTUAL_ELIGIBILITY_INSUFFICIENT_CANDIDATES`) rather than falling back to ineligible items, duplicating or weakening the bank (P12-A12). Eligibility is evaluated only at package creation; persisted `activity_session_questions` remain fixed if the conversation later changes (P12-A15). The selection read path exposes no eligibility metadata or reference answers (P12-A13).

## Shared change request to M0

The bilingual message text for `CONTEXTUAL_ELIGIBILITY_INSUFFICIENT_CANDIDATES` and `CONTEXTUAL_ELIGIBILITY_*` validation issues currently lives in typed `DomainFailure` objects inside `contextual-eligibility.ts` (outside owned files). M0 should decide whether to add these codes to the i18n catalog and whether a dedicated problem code should replace `READINESS_FAILED` for insufficient contextual candidates.

## Verification

- `bun test tests/learning-content/p12-contextual-eligibility.test.ts`: 15 tests, 42 assertions, all pass. Covers strict config validation, issue localization, durable evidence replay, invalidation/reconfirmation, alternative outcomes, unknown/malformed objective handling, default-OFF guard, server-owned registry, and candidate filtering/withholding.
- `bun test --concurrency=1 tests/activity/p12-contextual-selection.test.ts` (isolated H4 test DB): 3 tests, 12 assertions, all pass. Covers default-OFF static-bank equivalence, atomic bilingual `CONTEXTUAL_ELIGIBILITY_INSUFFICIENT_CANDIDATES` failure when enabled draft rules exhaust `case_study`, and selected-slot shape exposes no eligibility metadata. `tests/activity/b04-catch-the-point.test.ts` was updated for P04 separated-evidence withholding and still passes; static-bank behavior preserved.
