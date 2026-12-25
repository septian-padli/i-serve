# RUN 3.1 H4 — P12-A14/A15/A17 Regression & Inventory Reconciliation

Status: **ENGINEERING DRAFT / SIMULATION-ONLY; default OFF.** No academic mapping or researcher approval is implied. No draft rule set is registered for real participants, no transcripts are persisted, no AI calls are added, and no answer-key or slot-contract change is made. Evidence derives only from a persisted qualifying prerequisite conversation session and its sealed conversation configuration.

Scope: `P12-A14/A15/A17` engineering hardening of contextual question eligibility (`src/features/learning-content/contextual-eligibility.ts`, `src/features/activity/question-selection.ts`, `src/features/activity/activity-lifecycle.ts`), plus engineering reconciliation of `docs/feature/conversation/run-3/p12-academic-inventory.md` against canonical fixtures and academic sources.

## 1. Evidence-based regression checklist

DB-backed cases covered by `tests/activity/p12-hardening.test.ts` (isolated `TEST_DATABASE_URL`, real rows, no mock evidence authority bypass), with companion coverage in `tests/activity/p12-contextual-selection.test.ts` and `tests/learning-content/p12-contextual-eligibility.test.ts`.

| # | Requirement / case | Evidence asserted | Coverage |
|---|---|---|---|
| R1 | Deterministic selection from authoritative state | Same activation random + same persisted `conversation_sessions` facts → identical selected package; different persisted facts → legitimately different package. No dependency on request-supplied evidence. | `p12-hardening.test.ts` (A14) |
| R2 | Issued package persisted and replayed | Session creation persists `activity_session_questions` and selection-cycle rows; replay with identical idempotency key returns the existing package without reselecting; cycle/question rows unchanged. | `p12-hardening.test.ts` (A14) |
| R3 | Post-mutation read-path immutability | Later updates to `conversation_sessions.objectiveOutcomes` / `endReason` / `interactionStatus` (or sealed config) do not change the issued package read via `loadActivitySessionDetail`. | `p12-hardening.test.ts` (A14) |
| R4 | Post-publish immutability | Publishing a new `activityConfigurationVersionId` leaves existing sessions pinned to the old version and old questions. | `p12-hardening.test.ts` (A14) |
| R5 | Invalidation, alternative outcomes, missing evidence | Event outcome with `invalidatesFactKeys` cannot establish eligibility for a rule requiring the invalidated fact; a legitimate alternative `verified_event.outcomeKeys` branch is accepted; empty/missing conversation evidence withholds or fails explicitly. | `p12-hardening.test.ts` (A15), `p12-contextual-eligibility.test.ts` |
| R6 | Insufficient eligible questions — atomic failure | When enabled draft rules exhaust a category quorum, return explicit bilingual `CONTEXTUAL_ELIGIBILITY_INSUFFICIENT_CANDIDATES` under `READINESS_FAILED` with **zero** session/slot/cycle writes (rollback). | `p12-hardening.test.ts` (A15), `p12-contextual-selection.test.ts` |
| R7 | Registration validation and fail-closed activation | `registerDraftContextualRuleSet` rejects invalid config (schema version, duplicate/conflicting requirements, scenario binding); activation flag ON without a valid sealed conversation configuration fails closed rather than granting eligibility. | `p12-hardening.test.ts` (A17), `p12-contextual-eligibility.test.ts` |
| R8 | Wrong-scenario / unknown dependency / client evidence rejection | Rule sets bound to another scenario cannot silently apply; unknown fact/event/objective dependency keys cannot become active; client payload carrying `verifiedFactKeys` is rejected/ignored — no request field authorizes eligibility. | `p12-hardening.test.ts` (A17), `p12-contextual-selection.test.ts` |
| R9 | Private facts and answer-key non-leakage | Selected slots and session read DTO expose only the public slot key shape; no `referenceAnswer`, answer key, `simulationFacts`, `objectiveOutcomes`, or private guest text. | `p12-hardening.test.ts` (A15/A17), `p12-contextual-selection.test.ts` |
| R10 | Static-bank default and legacy compatibility | With activation flag OFF, registry content has no effect and static-bank selection is identical; legacy activities (including separated-evidence P04 behavior in `b04-catch-the-point.test.ts`) remain compatible. | `p12-hardening.test.ts` (A15), `p12-contextual-selection.test.ts`, `b04-catch-the-point.test.ts` |
| R11 | `manual_finish` prerequisite without inventing a researcher decision | `manual_finish` qualifies as a prerequisite completion path; whether its achieved objective/mapping satisfies any specific question dependency remains an explicit researcher decision, not an engineering inference. | `p12-hardening.test.ts` (A17, prerequisite) |

All cases use labeled `[SYNTHETIC]` fixtures only. No draft dependency mapping is activated against real participants.

## 2. U2/U5 dependency inventory reconciliation (ENGINEERING OBSERVATION ONLY)

Sources compared:
- Draft inventory: `docs/feature/conversation/run-3/p12-academic-inventory.md`
- Canonical banks: `scripts/database/fixtures/unit-02-taking-order.ts`, `scripts/database/fixtures/unit-05-handling-complaint.ts`
- Academic prompt sources: `docs/academic/catch-the-point-unit-2-taking-order.md`, `docs/academic/catch-the-point-unit-5-handling-complaint.md`

**Source-key coverage matches exactly.** The 80 inventory keys (`U2-C1-01..20`, `U2-C2-01..20`, `U5-C1-01..20`, `U5-C2-01..20`) equal the 80 canonical `sourceKey` values in the two fixture files (verified by sorted set comparison: 80 vs 80, `diff` clean). No question is missing or extra. Several proposed fact/event names in the inventory are illustrative and **do not exist** in the sealed `simulationFacts` / `simulationEvents` / `objectiveRules`; they must be replaced with exact sealed keys before any researcher mapping.

### Exact fact-key and event-key deviations

| Inventory item / key (illustrative) | Canonical sealed key(s) | Engineering observation |
|---|---|---|
| `allergy_lactose` (U2-C1 "Observed evidence sources" line 20) | `lactose_intolerance` | Canonical U2-C1 fact value: "Lactose intolerance, not a milk allergy; avoids butter and cream". Academic C1-02 matches the canonical key, not `allergy_lactose`. |
| `chicken_price` (U2-C1-03, U2-C1-17, line 20) | `kitchen_chicken_verification`, `rice_substitution_charge`, `extra_vegetables_charge`, `menu_prices` | No `chicken_price` fact exists. U2-C1-03 concerns **free** rice substitution → `rice_substitution_charge` ("No additional charge"). U2-C1-17 (105,000 arithmetic) and U2-C1-12 (Grilled Chicken 95,000) rely on `menu_prices` (shared scenario config) plus `extra_vegetables_charge`; `kitchen_chicken_verification` carries the verified chicken preparation. |
| `chicken_price` → `kitchen_chicken_verification` / `rice_substitution_charge` (inventory line 129) | `kitchen_chicken_verification`, `rice_substitution_charge` | Line 129 already cites `kitchen_chicken_verification` as a *candidate* simulation rule for `U2-C1-13`, inconsistent with line 20's `chicken_price` list and with U2-C1-13's actual dependency (`extra_vegetables_charge`, IDR 10,000). |
| `order-recap` / `order_recap` (event/fact, U2-C1 line 20, C1-14, C1-18) | `final-order-recap` → outcome `recap-confirmed` | Canonical U2-C1 event is `final-order-recap` with `requiresEventKeys: ['kitchen-verification-chicken', 'kitchen-verification-vegetables']`; neither `order-recap` nor `order_recap` exists. |
| `soup_content` (U2-C1-08) | `pumpkin_soup` | Canonical U2-C1 and U2-C2 fact key is `pumpkin_soup`; U2-C1 value: "Contains dairy cream, so unsuitable for the guest". `soup_content` does not exist. |
| `beverage_final` (U2-C1-09, U2-C1-18) | No dedicated fact; `beverage_availability` + `final-order-recap` / `recap-confirmed` outcome description; `serving_sequence` | Final mineral water at room temperature is stated in the `recap-confirmed` outcome description and `rules`, not as a standalone `beverage_final` fact key. No `beverage_final` exists. |
| `order_recap` dependency for C1-14, C1-18 | `final-order-recap` / `recap-confirmed`; `salad_dressing` for C1-14 | `order_recap` does not exist as a fact. C1-14 ("lemon dressing on the side") maps to `salad_dressing`; C1-18 drink change maps to the final recap outcome and rules, not a fact key. |
| `initial_beverage` (U2-C1-15) | No sealed fact key | Academic C1-15 tests the initial iced tea "light / very little ice" request. Canonical `beverage_availability` lists available drinks only; `rules` and `recap-confirmed` note iced tea cancellation. Initial ice level is not persisted as structured evidence → `transcript_dependent` / researcher decision required. |
| `fish_price` (U2-C1-07) | `menu_prices` + `main_course_budget` | No `fish_price` fact. Canonical `menu_prices` includes "Balinese Grilled Fish 110,000"; `main_course_budget` is "Around IDR 100,000". Academic C1-07 matches these two keys. |
| `complimentary_beverage` as a fact (U5-C1-05, U5-C1-13, line 22) | Fact `recovery_gesture`; event `supervisor-authorises-beverage` → outcome `complimentary-beverage` | `complimentary-beverage` is an **outcome key**, not a `simulationFacts` key. The sealed fact is `recovery_gesture` ("Complimentary non-alcoholic beverage; the guest chose unsweetened iced tea with light ice"). U5-C1-13 ("without sugar, very little ice") needs `recovery_gesture` plus academic/dialogue wording; no separate fact key for sugar/ice. |
| `supervisor-approval` (event, U5-C1 line 22) | `supervisor-authorises-beverage` | Inventory explicitly marks these event names as illustrative. |
| `final-recap` (event, U5-C1 line 22) | `replacement-served` → outcome `satisfaction-check` | No `final-recap` event in U5-C1. |
| `billing_correction` (U5-C1-10, U5-C1-14, line 22) | U5-C1: `billing_correction` (fact), `billing-correction-confirmed` → `bill-corrected`, plus `follow_up` | Exact match for U5-C1. **Not** the U5-C2 key: U5-C2 uses `billing_adjustment` and `recovery_arrangement` (20% discount + complimentary anniversary dessert). |
| `kITCHEN` (and `kitchen_chicken_verification` casing/variant check) | Canonical only: `kitchen_chicken_verification` (snake_case fact), `kitchen_verification` (legacy guest config fact), `kitchen-verification-chicken`, `kitchen-verification-vegetables`, `kitchen-verification-fish`, `kitchen-verification-salmon`, `kitchen-verification-mains` (kebab-case events), `EVENT_KITCHEN` (test constant) | Engineering verification: literal `kITCHEN` does **not** occur in the inventory doc, academic docs, canonical fixtures, or source code. The only matching identifiers are the lowercase snake_case/kebab-case keys above. Any mixed-case `kITCHEN` reference is a transcription artifact, not a sealed key; all rule dependencies must use exact canonical spellings. |
| `menu_prices` / `kitchen_verification` (legacy vs sealed) | Shared scenario config lines 236–250 of `unit-02-taking-order.ts`; sealed scenario config lines 575–710 | Two fact collections coexist: shared/legacy guest config (`menu_prices`, `kitchen_verification`, `salad_dressing`) and sealed scenario config (`kitchen_chicken_verification`, `rice_substitution_charge`, `extra_vegetables_charge`, `pumpkin_soup`, `beverage_availability`, ...). Rules must bind to the sealed keys actually persisted in the qualifying conversation configuration; `kitchen_verification` (shared) is not a sealed scenario fact. |

### Additional mapping precision gaps (non-blocking engineering notes)
- U2-C2-15 ("Steamed rice substitution and no extra sauce"): canonical `chicken_preparation` mentions a separately cleaned pan; "steamed rice ... no extra sauce" appears in `expectedOutcome` only, not as a dedicated structured fact → researcher decision.
- U5-C2-15 ("Salmon warm after tasting"): canonical `follow_up` is a general satisfaction-monitoring fact; "salmon is warm" appears in the `satisfaction-check` outcome description, not as a scalar fact value → researcher decision.
- U2-C1-13 inventory text ("extra vegetable charge") matches `extra_vegetables_charge`; line 129's `kitchen_chicken_verification` example is a harness placeholder, not an approved mapping for that item.

This reconciliation is an **engineering observation only**, not academic approval. No `registerDraftContextualRuleSet` entry is pre-registered for U2 or U5.

## 3. Exact commands run and results

Environment for all commands: `DATABASE_URL=postgres://iserve:iserve@127.0.0.1:5610/iserve_r31_dev TEST_DATABASE_URL=postgres://iserve:iserve@127.0.0.1:5610/iserve_qa_h4_r31_test AI_PROVIDER_MODE=mock AI_LIVE_MODE=mock AI_EVALUATOR_MODE=mock AI_SPEECH_MODE=mock AI_TTS_MODE=mock NODE_ENV=test ASSET_STORAGE_DRIVER=mock`.

| Command | Result |
|---|---|
| `grep -oE '^\| U[25]-C[12]-[0-9]{2} \|' docs/feature/conversation/run-3/p12-academic-inventory.md \| awk '{print $2}' \| sort > /tmp/inv_keys.txt` | 80 lines |
| `grep -hoE "sourceKey: 'U[25]-C[12]-[0-9]{2}'" scripts/database/fixtures/unit-02-taking-order.ts scripts/database/fixtures/unit-05-handling-complaint.ts \| sed -E "s/.*'(.*)'/\1/" \| sort > /tmp/bank_keys.txt` | 80 lines |
| `diff -u /tmp/inv_keys.txt /tmp/bank_keys.txt` | No differences: 80/80 source keys identical |
| `comm -23 /tmp/inv_ids.txt /tmp/bank_ids.txt` (inventory backticked snake_case identifiers minus canonical fixture identifiers) | Illustrative-only: `allergy_lactose`, `beverage_final`, `chicken_price`, `complimentary_beverage`, `fish_price`, `initial_beverage`, `order_recap`, `soup_content` (plus legend/class terms `ambiguous`, `met`, `researcher_decision_required`, `static_scenario_knowledge`, `transcript_dependent`, `unsupported_inference`, `verified_event`, `verified_fact`, `verified_objective`) |
| `grep -rni 'kITCHEN' . --exclude-dir=.git --exclude-dir=node_modules --exclude-dir=.next` | No match (case-insensitive hits are ordinary `kitchen` prose and canonical snake_case/kebab-case keys) |
| `bun test --concurrency=1 tests/activity/p12-hardening.test.ts` | 7 pass, 0 fail, 52 `expect()` calls |
| `bun test --concurrency=1 tests/activity/p12-contextual-selection.test.ts` | 3 pass, 0 fail, 12 `expect()` calls |
| `bun test --concurrency=1 tests/learning-content/p12-contextual-eligibility.test.ts` | 15 pass, 0 fail, 42 `expect()` calls |
Companion regression commands also passed: `bun test --concurrency=1 tests/activity/b04-catch-the-point.test.ts` → 25 pass, 0 fail, 173 `expect()` calls; `bun test --concurrency=1 tests/vocab-focus/p05-policy.test.ts` → 6 pass, 0 fail, 42 `expect()` calls. `bun run typecheck` → exit 0 (no errors); `bun run format:check` → all matched files use Prettier code style.

## 4. Outstanding researcher decisions (P12-A17) and limitations

1. Approve or reject every proposed `verified_fact` / `verified_event` / `verified_objective` mapping against the sealed canonical keys listed in section 2.
2. Decide whether `static_scenario_knowledge` questions remain always eligible (with prerequisite completion already enforced) or require a stronger gate.
3. Decide treatment of conditional `case_study` items classified `ambiguous` / `transcript_dependent`: static eligibility, always eligible, or a new structured evidence key (especially U2-C1-15, U2-C2-15, U5-C1-13, U5-C2-15).
4. Decide alternative-outcome semantics for multi-branch endings (notably U5-C2 resolved vs unresolved, and `manual_finish` mapping satisfaction) before enabling any contextual policy.
5. Confirm bilingual localized wording for `CONTEXTUAL_ELIGIBILITY_INSUFFICIENT_CANDIDATES` with M0, and whether a dedicated problem code should replace `READINESS_FAILED`.

Limitations: default-OFF draft only; no browser journey for contextual draft activation; no persistent transcripts; no AI generation; evidence authority remains with P01 sealed conversation state.
