# Run 6A — Illustrative Cost Scenarios (H2 / WT2)

> **All figures below are ILLUSTRATIVE SYNTHETIC MICRO-UNITS ONLY** (1 USD = 1,000,000 micro-units, `HALF_UP`), computed offline from `illustrative-synthetic-rates-v1` (`tests/validation/cost/fixtures/pricing.illustrative.v1.json`).
> `actualPricingStatus: UNCONFIGURED`. No Gemini, Azure or TTS provider calls were made. No measured pilot demand, real student data, invoice amount or budget approval exists.

## 1. Illustrative assumptions (separate from measured facts)

| Class | Statement | Source |
|---|---|---|
| Illustrative rate assumption | Exact rational synthetic rates per billable dimension, e.g. `liveInputAudioMs = 1/60000`, `liveOutputAudioMs = 2/60000`, `inputTokens = 5/1e6`, `outputTokens = 15/1e6`, `requests = 1/1000` (google/live); `audioDurationMs = 1/15000` (azure/speech_assessment); `inputTokens = 2/1e6`, `outputTokens = 10/1e6`, `requests = 1/1000` (google/evaluator). | `pricing.illustrative.v1.json` |
| Illustrative demand assumption | 1 synthetic student (`STU-001`), 1 synthetic class (`CLS-A`), one sequence of 11 events covering all 5 `byActivity` keys, 1 cache hit, 0 replays; `correlationKey` groups 3 distinct billable calls in `meet_the_guest` and never triggers replay dedupe. | `scenarios.activities.illustrative.v1.json` |
| Illustrative cohort assumption | 4 synthetic students (`STU-001..STU-004`), 2 synthetic classes (`CLS-A`, `CLS-B`), 1 synthetic pilot cohort (`PILOT-SYNTHETIC`), 16 events including 1 cache hit, 1 retry, 1 explicit replay, 1 unreported usage and a `block` cap of `80,000,000` micro-units (~80 illustrative USD); `blockOnUnknownCost` defaults to `false` and is documented as inert on unknown-cost events. | `scenarios.cohort.illustrative.v1.json` |
| Measured fact | **None for cost, usage volume, conversion rate, latency or pricing.** Only deterministic execution of the offline calculator is verified. | This run |

Reproduce with `AI_PROVIDER_MODE=mock bun scripts/validation/cost/run.ts --json`.

## 2. Per-activity scenario (`activity-suite-illustrative-v1`)

Aggregated priced micro-units by activity (opaque synthetic IDs, no raw content):

| Activity (`activityType`) | Illustrative priced micro-units | Billable dimensions exercised |
|---|---:|---|
| `meet_the_guest` | 24,035,000 | `liveInputAudioMs`, `liveOutputAudioMs`, `inputTokens`, `outputTokens`, `requests` (google/live); `audioDurationMs`, `requests` (azure/speech_assessment); `inputTokens`, `outputTokens`, `requests` (google/evaluator) — three distinct billable calls sharing `correlationKey` |
| `catch_the_point` | 10,015,400 | `audioDurationMs`, `requests` (azure/speech_assessment); `inputTokens`, `outputTokens`, `requests` (google/evaluator); one `tts` cache hit not charged |
| `language_boost` | 3,009,000 | `audioDurationMs`, `requests` (azure/speech_assessment); `inputTokens`, `outputTokens` (google/vocab_feedback) |
| `learning_tts` | 5,800 | `ttsCharacters`, `requests` (google/tts) |
| `speech_assessment` | 2,001,000 | `audioDurationMs`, `requests` (azure/speech_assessment) |
| **Total priced** | **39,066,200** | — |

Event policy counts: `unconfiguredEvents=0`, `notChargedEvents=1`, `cacheHits=1`, `replaysSkipped=0`, `retries=0`, `blockedEvents=0`, `blockedUnconfiguredEvents=0`, `preventedMicroUnits=0`, `budget=null`.

By provider: `google=8,060,200`, `azure=31,006,000`. By student: `STU-001=39,066,200`. By class: `CLS-A=39,066,200`. By cohort: `PILOT-SYNTHETIC=39,066,200`.

`speech_assessment` is reconciled as an explicit `activityType` enum value and as a capability/dimension contributing to `meet_the_guest`, `catch_the_point` and `language_boost` through `azure/speech_assessment`.

## 3. Per-student, per-class and pilot-cohort scenario (`cohort-pilot-illustrative-v1`)

Budget policy (synthetic): `{ currency: "USD", limitMicroUnits: "80000000", onExceed: "block" }`.

| Dimension | Key | Illustrative priced micro-units |
|---|---|---:|
| Student | `STU-001` | 24,030,500 |
| Student | `STU-002` | 22,029,350 |
| Student | `STU-003` | 25,206,867 |
| Student | `STU-004` | 21,013,400 |
| Class | `CLS-A` | 46,059,850 |
| Class | `CLS-B` | 46,220,267 |
| Cohort | `PILOT-SYNTHETIC` | 92,280,117 |
| Provider | `google` | 30,942,783 |
| Provider | `azure` | 61,337,334 |
| Activity | `meet_the_guest` | 92,280,117 |

Totals: `pricedMicroUnits=92,280,117`, `unconfiguredEvents=1`, `notChargedEvents=2`, `cacheHits=1`, `replaysSkipped=1`, `retries=1`, `blockedEvents=1`, `blockedUnconfiguredEvents=0`, `preventedMicroUnits=15,000`, `budget.exceeded=true`.

The cap triggers after the `80,000,000` threshold is crossed: the last `google/evaluator` event (`15,000` micro-units) is locally rejected (`NOT_CHARGED(local_rejection)`) with `blockedOutcome` preserved, while the final unreported-usage event stays visible as `UNCONFIGURED(missing_usage)` because `blockOnUnknownCost` is `false` (default). The reported priced total can exceed the cap by the single event that crossed it while no further chargeable events are admitted. This is deliberate conservative boundary behavior, not an invoice or approved spend limit.

## 4. Budget threshold simulation policy notes

- `onExceed: "block"`: after the threshold is crossed, subsequent PRICED events become `NOT_CHARGED(local_rejection)`; `blockedEvents` and `preventedMicroUnits` record avoided simulated usage. With `blockOnUnknownCost: true`, attempted `UNCONFIGURED` events are also blocked and counted in `blockedUnconfiguredEvents` with their original `blockedOutcome` preserved; with the default `false`, unknown-cost events remain visible in `unconfiguredEvents` and are inert under the cap (documented policy gap for real budget enforcement). Cache hits and replays are never charged regardless of budget.
- `onExceed: "warn"`: all events are priced and `budget.exceeded` reports the overage.
- `blocks`/`warn` thresholds are synthetic numbers chosen to exercise the state machine; they are **not** approved budgets. No global production kill-switch exists in `src/**` (`docs/AI_ARCHITECTURE.md` `CON-06`, `POC-06` open).

## 5. Future actual-cost validation checklist (PREPARED_NOT_EXECUTED)

1. Obtain approved current provider rate cards and currency/exchange-rate policy per provider/capability/pinned model; record source, effective date and rate version.
2. Pin actual `GEMINI_*`, Azure speech and TTS model IDs and confirm which units each billable call reports (`inputTokens`, `outputTokens`, `audioDurationMs`, `requests`, `ttsCharacters`, live audio ms).
3. Replace `illustrative-synthetic-rates-v1` with a separately versioned, approved fixture and set `actualPricingStatus` accordingly; never overwrite the illustrative fixture.
4. Confirm `ai_usage_records` telemetry completeness for succeeded, failed (including `upstreamAttempted: false`), uncertain and missing-usage rows under approved privacy/retention policy.
5. Reconcile aggregated `usage_metrics` against provider invoices/billing exports for a bounded, authorized pilot window; assert zero unexplained missing usage and zero silent zero-cost rows.
6. Define and approve budget thresholds, alerting and kill-switch behavior (activation, scope, safe interruption messaging) before pilot traffic.
7. Run `bun scripts/validation/cost/run.ts --json` on authorized, de-identified aggregates only and attach the reconciled report to release evidence.

## 6. Identified measurement gaps and blockers

- **Actual rates:** `UNCONFIGURED`; provider pricing changes and live-audio billing units are unverified (`BLOCKED_EXTERNAL_DECISION`).
- **Workload:** No measured activity mix, turn counts, audio durations, token volumes, retry rate or cache-hit rate (`BLOCKED_ENVIRONMENT` / no pilot).
- **Authorization/privacy:** Real-participant recording, transcript persistence, usage unlink/delete and CSV dataset columns remain OPEN/BLOCKED (`docs/AI_EVALUATION.md` `O-07`/`O-08`; `docs/AI_ARCHITECTURE.md` activation guard).
- **Academic calibration:** Rubric, Vocab numeric thresholds and incomplete-session policies remain OPEN/BLOCKED (`O-03`, `O-06`); synthetic cost outputs carry no academic validity.
- **Guard coverage (A17):** Existing offline tests verify TTS quota fail-fast, bounded responses, `upstreamAttempted` classification and conversation privacy/rubric activation; conversation max-duration and a global cost kill-switch are not implemented.
