# P12 Academic Dependency Inventory (DRAFT / SIMULATION-ONLY)

Status: **DRAFT — no academic mapping is approved.** All classifications below are observations from local fixture/academic sources and proposed candidates for researcher review. Nothing in this document authorizes withholding or releasing questions in a production or research-validated configuration. Scope: Unit 2 and Unit 5 Catch the Point banks available in `scripts/database/fixtures/unit-02-taking-order.ts` and `scripts/database/fixtures/unit-05-handling-complaint.ts`, cross-checked with `docs/academic/catch-the-point-unit-2-taking-order.md` and `docs/academic/catch-the-point-unit-5-handling-complaint.md`.

## Classification legend

| Class | Meaning |
|---|---|
| `static_scenario_knowledge` | Answer is fixed by the published scenario brief/reference dialogue; no dynamic conversation evidence needed. |
| `verified_fact` | Requires a specific `simulationFacts` key established by an accepted conversation event. |
| `verified_event` | Requires an accepted event/outcome from the sealed conversation config. |
| `verified_objective` | Requires an objective evaluated `met` with authoritative fact coverage. |
| `unsupported_inference` | No direct evidence in the local facts/events; would need a new academic claim. |
| `transcript_dependent` | Depends on wording or private guest utterances not persisted as structured evidence. |
| `ambiguous` | Evidence exists but cannot be tied to one shared fact without a researcher decision. |
| `researcher_decision_required` | Requires approval of the dependency class, mapping or alternative resolution semantics. |

## Observed evidence sources

- **Unit 2 / Scenario C1 (`taking-order`)**: `simulationFacts` include `guest_identity`, `allergy_lactose`, `chicken_price`, `extra_vegetables_charge`, `salad_dressing`, `vegetable_preparation`, `beverage_final`, `serving_sequence`, etc.; `simulationEvents` include `kitchen-verification-chicken`, `kitchen-verification-vegetables`, `order-recap`; `objectiveRules` require authoritative fact coverage.
- **Unit 2 / Scenario C2 (`taking-order` / severe crustacean allergy)**: facts include `guest_identity`, `allergy_severity`, `fish_of_the_day`, `shrimp_paste`, `shared_grill`, `chicken_preparation`, `vegetarian_pasta_modification`, `additional_mushrooms_charge`, `preparation_estimate`, `beverages`, `cancelled_item`, `allergy_ticket_marked`.
- **Unit 5 / Scenario C1 (`handling-complaint` / Michael Brown)**: facts include `guest_identity`, `original_order`, `dish_received`, `waiting_time`, `time_constraint`, `chicken_estimate`, `pasta_estimate`, `salad_estimate`, `soup_estimate`, `complimentary_beverage`, `billing_correction`, `follow_up`; events include `kitchen-consultation-chicken`, `kitchen-confirms-pasta`, `supervisor-approval`, `final-recap` (names illustrative; verify against fixture).
- **Unit 5 / Scenario C2 (`handling-complaint` / Elizabeth Wilson)**: facts include `guest_identity`, `occasion`, `original_order`, `complaints`, `salmon_estimate`, `chicken_estimate`, `pasta_estimate`, `pasta_modification`, `recovery_arrangement`, `cake_verification`, `dietary_alert`, `fruit_platter_verification`, `follow_up`, `replacements_served_together`, `dessert_served`.

## Per-question inventory (proposed, unapproved)

### Unit 2 — C1 (20 questions)

| Source key | Class | Observed evidence / proposed dependency | Confidence | Researcher decision |
|---|---|---|---|---|
| U2-C1-01 | `static_scenario_knowledge` | Guest preference fixed in scenario brief | High | None |
| U2-C1-02 | `static_scenario_knowledge` | Lactose intolerance vs milk allergy fixed in scenario brief | High | None |
| U2-C1-03 | `verified_fact` | Kitchen substitution charge (`chicken_price` / `extra_vegetables_charge`) | Medium | Confirm fact key mapping |
| U2-C1-04 | `verified_fact` | Regular portion choice after hearing charge (`extra_vegetables_charge`) | Medium | Confirm fact key |
| U2-C1-05 | `static_scenario_knowledge` | Serving sequence in brief | High | None |
| U2-C1-06 | `static_scenario_knowledge` | Food preferences in brief | High | None |
| U2-C1-07 | `verified_fact` | Fish price vs budget (`fish_price`, `main_course_budget`) | Medium | Confirm both fact keys |
| U2-C1-08 | `verified_fact` | Dairy-free dressing confirmed by kitchen (`salad_dressing`, `soup_content`) | Medium | Confirm alternative outcome mapping |
| U2-C1-09 | `verified_fact` | Final beverage order (`beverage_final`) | High | Confirm event/outcome binding |
| U2-C1-10 | `verified_fact` | Butter-free vegetable instruction (`vegetable_preparation`) | High | Confirm fact key |
| U2-C1-11 | `static_scenario_knowledge` | Budget stated in brief | High | None |
| U2-C1-12 | `static_scenario_knowledge` | Menu price in brief | High | None |
| U2-C1-13 | `verified_fact` | Kitchen confirmed extra vegetable charge (`extra_vegetables_charge`) | Medium | Confirm fact key |
| U2-C1-14 | `verified_fact` | Dressing on the side (`salad_dressing` / `order_recap`) | Medium | Confirm fact/event |
| U2-C1-15 | `verified_fact` | Initial iced tea order (`initial_beverage`) | Medium | Confirm fact key |
| U2-C1-16 | `ambiguous` | Conditional hypothetical ("if unsure") combines static knowledge and context | Low | Researcher decision required |
| U2-C1-17 | `verified_fact` | Chicken plus extra vegetables price (`chicken_price`, `extra_vegetables_charge`) | Medium | Confirm arithmetic fact |
| U2-C1-18 | `verified_fact` | Drink change and recap (`beverage_final`, `order_recap`) | Medium | Confirm fact/event |
| U2-C1-19 | `verified_fact` | Butter-only-after-recap change (`vegetable_preparation`) | Low | Researcher decision required |
| U2-C1-20 | `verified_fact` | Final spoken confirmation of dietary requests and sequence | Low | `transcript_dependent` risk; researcher decision required |

### Unit 2 — C2 (20 questions)

| Source key | Class | Observed evidence / proposed dependency | Confidence | Researcher decision |
|---|---|---|---|---|
| U2-C2-01 | `static_scenario_knowledge` | Allergy severity in guest profile | High | None |
| U2-C2-02 | `verified_fact` | Shrimp paste confirmed by chef (`shrimp_paste`) | High | Confirm mapping |
| U2-C2-03 | `verified_fact` | Partner dietary restrictions | Medium | Confirm fact key |
| U2-C2-04 | `static_scenario_knowledge` | No zero-risk guarantee in reference dialogue | High | None |
| U2-C2-05 | `verified_fact` | Soup cancellation (`cancelled_item`) | High | Confirm mapping |
| U2-C2-06 | `static_scenario_knowledge` | Crustaceans listed by guest | High | None |
| U2-C2-07 | `verified_fact` | Shrimp paste + shared grill (`shrimp_paste`, `shared_grill`) | High | Confirm mapping |
| U2-C2-08 | `static_scenario_knowledge` | Tour booking reason | High | None |
| U2-C2-09 | `verified_fact` | Pasta modifications (`vegetarian_pasta_modification`) | High | Confirm mapping |
| U2-C2-10 | `verified_fact` | Final beverages (`beverages`) | High | Confirm mapping |
| U2-C2-11 | `verified_fact` | Fish of the day (`fish_of_the_day`) | High | Confirm mapping |
| U2-C2-12 | `verified_fact` | Separately cleaned pan (`chicken_preparation`) | High | Confirm mapping |
| U2-C2-13 | `verified_fact` | Preparation estimate (`preparation_estimate`) | High | Confirm mapping |
| U2-C2-14 | `verified_fact` | Additional mushrooms charge (`additional_mushrooms_charge`) | High | Confirm mapping |
| U2-C2-15 | `verified_fact` | Rice substitution and no extra sauce | Medium | Confirm fact key |
| U2-C2-16 | `ambiguous` | Conditional hypothetical about removing shrimp paste | Low | Researcher decision required |
| U2-C2-17 | `ambiguous` | Conditional hypothetical about allergen-free guarantee | Low | Researcher decision required |
| U2-C2-18 | `ambiguous` | Conditional hypothetical about vegetarian pasta | Low | Researcher decision required |
| U2-C2-19 | `ambiguous` | Conditional hypothetical about revised prep estimate | Low | Researcher decision required |
| U2-C2-20 | `verified_fact` | Final order recap + allergy marking (`allergy_ticket_marked`) | Low | `transcript_dependent` risk; researcher decision required |

### Unit 5 — C1 (20 questions)

| Source key | Class | Observed evidence / proposed dependency | Confidence | Researcher decision |
|---|---|---|---|---|
| U5-C1-01 | `static_scenario_knowledge` | Wrong dish delivered in brief | High | None |
| U5-C1-02 | `verified_fact` | 35-minute wait (`waiting_time`) | Medium | Confirm mapping |
| U5-C1-03 | `verified_fact` | Final replacement dish (`pasta_estimate` / final order event) | Medium | Confirm mapping |
| U5-C1-04 | `static_scenario_knowledge` | No exact-time guarantee in reference dialogue | High | None |
| U5-C1-05 | `verified_fact` | Supervisor approval (`complimentary_beverage`) | Medium | Confirm mapping |
| U5-C1-06 | `static_scenario_knowledge` | Original order in brief | High | None |
| U5-C1-07 | `verified_fact` | 20-minute meeting + 15–20 min chicken (`time_constraint`, `chicken_estimate`) | Medium | Confirm mapping |
| U5-C1-08 | `static_scenario_knowledge` | Guest not eaten since breakfast | High | None |
| U5-C1-09 | `verified_fact` | Pasta without chilli (`pasta_estimate`) | Medium | Confirm mapping |
| U5-C1-10 | `verified_fact` | Billing correction (`billing_correction`) | High | Confirm mapping |
| U5-C1-11 | `verified_fact` | Pasta 8–10 min estimate (`pasta_estimate`) | High | Confirm mapping |
| U5-C1-12 | `static_scenario_knowledge` | Menu price in brief | High | None |
| U5-C1-13 | `verified_fact` | Complimentary iced tea instructions (`complimentary_beverage`) | Medium | Confirm mapping |
| U5-C1-14 | `verified_fact` | Bill prepared in advance (`billing_correction`, `follow_up`) | Medium | Confirm mapping |
| U5-C1-15 | `verified_fact` | Faster-than-expected arrival (`follow_up`) | Low | Transcript-dependent; researcher decision required |
| U5-C1-16 | `ambiguous` | Conditional hypothetical on apology | Low | Researcher decision required |
| U5-C1-17 | `ambiguous` | Conditional hypothetical on new delay | Low | Researcher decision required |
| U5-C1-18 | `ambiguous` | Conditional hypothetical on unauthorized free main | Low | Researcher decision required |
| U5-C1-19 | `ambiguous` | Conditional hypothetical on spice verification | Low | Researcher decision required |
| U5-C1-20 | `ambiguous` | Conditional hypothetical on satisfaction check | Low | Researcher decision required |

### Unit 5 — C2 (20 questions)

| Source key | Class | Observed evidence / proposed dependency | Confidence | Researcher decision |
|---|---|---|---|---|
| U5-C2-01 | `static_scenario_knowledge` | Wedding anniversary in brief | High | None |
| U5-C2-02 | `verified_fact` | Delayed beverages (`complaints`) | Medium | Confirm mapping |
| U5-C2-03 | `verified_fact` | Serve replacements together (`replacements_served_together`) | High | Confirm mapping |
| U5-C2-04 | `verified_fact` | 20% discount on food subtotal (`recovery_arrangement`) | High | Confirm mapping |
| U5-C2-05 | `verified_fact` | Dessert held pending consultation (`cake_verification`, `fruit_platter_verification`) | Medium | Confirm mapping |
| U5-C2-06 | `verified_fact` | Four reported service problems (`complaints`) | Medium | Confirm mapping |
| U5-C2-07 | `verified_fact` | Initial rejection reason (`complaints`) | Low | Transcript-dependent; researcher decision required |
| U5-C2-08 | `verified_fact` | Pasta modifications (`pasta_modification`) | High | Confirm mapping |
| U5-C2-09 | `verified_fact` | Nut allergy (`dietary_alert`) | High | Confirm mapping |
| U5-C2-10 | `verified_fact` | Cake cross-contact risk (`cake_verification`) | High | Confirm mapping |
| U5-C2-11 | `verified_fact` | Estimate 12–15 min together (`salmon_estimate`, `chicken_estimate`, `replacements_served_together`) | Medium | Confirm mapping |
| U5-C2-12 | `verified_fact` | Asked for manager/supervisor (`recovery_arrangement`) | Medium | Confirm mapping |
| U5-C2-13 | `verified_fact` | Discount on food subtotal (`recovery_arrangement`) | High | Confirm mapping |
| U5-C2-14 | `verified_fact` | Fresh fruit platter (`fruit_platter_verification`, `dessert_served`) | High | Confirm mapping |
| U5-C2-15 | `verified_fact` | Salmon warm after tasting (`follow_up`) | Low | Transcript-dependent; researcher decision required |
| U5-C2-16 | `ambiguous` | Conditional hypothetical on empathy summary | Low | Researcher decision required |
| U5-C2-17 | `ambiguous` | Conditional hypothetical on unauthorized discount | Low | Researcher decision required |
| U5-C2-18 | `ambiguous` | Conditional hypothetical on unverified dessert | Low | Researcher decision required |
| U5-C2-19 | `ambiguous` | Conditional hypothetical on coordinated service | Low | Researcher decision required |
| U5-C2-20 | `ambiguous` | Conditional hypothetical on supervisor handover | Low | Researcher decision required |

## Proposed synthetic/simulation-only rule entries (not registered by default)

The rule registry in `src/features/learning-content/contextual-eligibility.ts` is empty by default. It exposes `registerDraftContextualRuleSet` for server-side simulation harnesses only. No entries are pre-registered for U2 or U5 because no fact→question mapping has researcher approval. A candidate simulation fixture can register, for example, `U2-C1-13` requiring `verified_fact: kitchen_chicken_verification` (or the exact sealed fact key chosen by the researcher) and observe that the question is withheld until the corresponding event is accepted.

## Unresolved researcher decisions

1. Approve or reject each `verified_fact` / `verified_event` / `verified_objective` mapping against the canonical academic source keys.
2. Decide whether `static_scenario_knowledge` questions remain always eligible or should be gated on conversation completion alone (already enforced by `CONVERSATION_PREREQUISITE_REQUIRED`).
3. Decide treatment of conditional `case_study` questions (`ambiguous` / `transcript_dependent`): static-item classification, always eligible, or a new structured evidence key.
4. Decide alternative-outcome semantics for multi-branch endings (especially Unit 5 C2 resolved vs unresolved) before enabling any contextual policy.
5. Confirm bilingual localized wording for the `CONTEXTUAL_ELIGIBILITY_INSUFFICIENT_CANDIDATES` failure with M0, and whether a dedicated problem code should replace the current `READINESS_FAILED` code.
