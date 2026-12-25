# Run 6A — P15 AI Cost and Usage Accounting (H2 / WT2)

> Status: `PASS_OFFLINE` for deterministic illustrative accounting; actual provider pricing remains `UNCONFIGURED`.
> Route: `9router/opg/hy4-flash` (unchanged; no subagents used).
> Strict offline: no provider calls, no pricing/exchange-rate APIs, no Docker, no database, no browser, no real participant data, no secrets read.

## 1. Objective and authority boundary

Prepared deterministic AI cost estimation, usage-accounting verification and budget-control simulation using only versioned illustrative synthetic rates. Current Gemini/Azure/TTS pricing is **not** known from approved local sources, so `actualPricingStatus` is `UNCONFIGURED` everywhere and missing usage/pricing produces an explicit `UNCONFIGURED` outcome — never a silent zero cost and never a fabricated invoice figure.

Existing local contracts used as the guide: `docs/DATABASE.md` §`ai_usage_records` (allowlisted `usage_metrics`, `operation_key`, `upstreamAttempted`, `correlationKey`, `status` including `uncertain`, `estimated_cost` NULL unless currency/rate basis present), `docs/AI_ARCHITECTURE.md` (`CON-06`, B01/`ADR-081`/`ADR-087`, failed-attempt telemetry, `POC-06`), `docs/AI_EVALUATION.md`, `docs/TEST_STRATEGY.md`, `docs/CODING_STANDARDS.md`. No `src/**`, shared contract, `package.json`, or `scripts/test/fast-suite.ts` file was modified.

## 2. Delivered modules and fixtures

- `scripts/validation/cost/types.ts`: provider-independent usage-event inventory, allowlisted billable dimensions (`inputTokens`, `outputTokens`, `audioDurationMs`, `requests`, `ttsCharacters`, `liveInputAudioMs`, `liveOutputAudioMs`), synthetic provider/capability/status enums, outcome and budget types.
- `scripts/validation/cost/pricing.ts`: Zod boundary validation of explicit versioned pricing fixtures; rejects non-3-letter currencies, non-positive/non-integer rational rates, duplicate `(provider, capability, model)` tuples, unknown units, and any fixture that claims to be actual pricing.
- `scripts/validation/cost/calculator.ts`: strict Zod usage-event validation (no unknown keys, no negative/fractional/non-finite values, empty `{}` rejected, self-replay rejected); exact BigInt rational accumulation with a single `HALF_UP` rounding to 1e-6 currency micro-units; `UNCONFIGURED` for missing usage or missing pricing tuple; `NOT_CHARGED` for local rejection, cache hit and replay; incompatible units rejected.
- `scripts/validation/cost/simulation.ts`: deterministic in-event-order simulation; replay dedupe by identical `operationKey` or explicit `replayOf` only (`correlationKey` is shared operation identity for retries and distinct billable calls), retry counting, synthetic budget cap with `block`/`warn`, `blockOnUnknownCost` handling with visible `blockedUnconfiguredEvents`, per-activity/provider/student/class/cohort aggregation, BigInt-safe serialization.
- `scripts/validation/cost/scenarios.ts`: strict Zod scenario-file parser (`strictObject`, opaque text + PII/credential marker rejection, non-negative budget limit) and scenario runner bound to the illustrative fixture.
- `scripts/validation/cost/oracle.ts`: independent expected-cost oracle; does **not** import `calculator.ts` or `pricing.ts`, reads raw fixture JSON directly, uses gcd-reduced BigInt fractions and independent `HALF_UP`; computes exact outcomes, reasons, totals and budget effects.
- `scripts/validation/cost/run.ts`: CLI (`bun scripts/validation/cost/run.ts`, `--json`, `--scenario <path>`) producing reproducible local reports with opaque synthetic grouping IDs only and full-report hygiene assertion.
- `tests/validation/cost/fixtures/pricing.illustrative.v1.json`: `illustrative-synthetic-rates-v1`, explicitly labelled `ILLUSTRATIVE SYNTHETIC RATES ONLY - NOT ACTUAL PROVIDER PRICING - DO NOT USE FOR INVOICES OR BUDGET APPROVAL`, `actualPricingStatus: UNCONFIGURED`, `currency: USD`, exact rational rates.
- `tests/validation/cost/fixtures/scenarios.activities.illustrative.v1.json`, `scenarios.cohort.illustrative.v1.json`: labelled synthetic demand only.
- `tests/validation/cost/*.test.ts`: 32 tests across 4 files covering A01–A20 (A20 documented as checklist), full oracle agreement and cross-domain J6-05..J6-10.

## 3. Acceptance matrix A01–A20

Allowed statuses: `PASS_OFFLINE`, `FIXED_AND_VERIFIED_OFFLINE`, `ALREADY_SATISFIED`, `PARTIALLY_VERIFIED_OFFLINE`, `PREPARED_NOT_EXECUTED`, `BLOCKED_EXTERNAL_DECISION`, `BLOCKED_ENVIRONMENT`, `NOT_APPLICABLE`, `NOT_RUN`, `FAIL`.

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| A01 | Provider-independent usage-event inventory | PASS_OFFLINE | `types.ts`, `calculator.ts` `UsageEventSchema`; `accounting.test.ts` |
| A02 | Billable dimensions from existing local contracts | PASS_OFFLINE | `types.ts` `BILLABLE_UNITS`; `docs/DATABASE.md` `ai_usage_records.usage_metrics`; `accounting.test.ts` |
| A03 | Separate input/output tokens, audio duration, requests, provider-specific units | PASS_OFFLINE | `pricing.illustrative.v1.json` rational rates per unit; `accounting.test.ts` exact 5000 and 1002000 micro-unit assertions |
| A04 | Explicit versioned pricing fixtures | PASS_OFFLINE | `fixtureId`, `version: 1`, `label`, `precision`, Zod validator in `pricing.ts`; `accounting.test.ts` |
| A05 | Never invent current pricing; illustrative only, actual UNCONFIGURED | PASS_OFFLINE | `actualPricingStatus: UNCONFIGURED` in fixture, calculator and reports; `mode: 'actual'` rejected until configured (`accounting.test.ts`) |
| A06 | Deterministic arithmetic with defined precision | PASS_OFFLINE | BigInt rational fold + single `HALF_UP` to 1e-6 micro-units; `accounting.test.ts`, repeated `--json` byte-identical |
| A07 | Validate currencies and pricing units | PASS_OFFLINE | `currencyMatchesFixture`, `assertPricingCurrencies`, `validatePricingFixture`; `accounting.test.ts`, `policies.test.ts` |
| A08 | Reject negative/malformed/incompatible usage values | PASS_OFFLINE | `UsageValidationError` for negative, fractional, NaN/Infinity, unknown key, empty usage, self-replay, incompatible unit; `accounting.test.ts` |
| A09 | Missing usage is not silently zero cost | PASS_OFFLINE | `usage: null` or `usageComplete: false` with attempted upstream → `UNCONFIGURED(missing_usage)`; partial usage rejected at validation (`usageComplete=false` requires `usage: null`) and returns `UNCONFIGURED(incomplete_usage)`; local rejection `upstreamAttempted=false` → `NOT_CHARGED(local_rejection)` distinct from `UNCONFIGURED`; `accounting.test.ts`, `policies.test.ts` |
| A10 | Retries accounted per configured synthetic model | PASS_OFFLINE | `retryOf` counting + each attempt priced under its tuple even when `correlationKey` is shared; `policies.test.ts`, `scenarios.test.ts` |
| A11 | Cache hits distinguished from provider generation | PASS_OFFLINE | `cacheHit: true` → `NOT_CHARGED(cache_hit)`, aggregated as `cacheHits`; `policies.test.ts` |
| A12 | Prevent double-counting during replay | PASS_OFFLINE | dedupe only by identical `operationKey` or explicit `replayOf`; `correlationKey` never triggers dedupe; `policies.test.ts` replay test + `replaysSkipped` in scenarios |
| A13 | Failed requests not universally free (`upstreamAttempted`/billed policy) | PASS_OFFLINE | `failed` + `upstreamAttempted: false` → `NOT_CHARGED(local_rejection)`; `failed`/`uncertain` with attempted true/null billed conservatively; `policies.test.ts` |
| A14 | Configurable per-activity simulations (Meet the Guest, Catch the Point, Language Boost, Learning TTS, Speech assessment) | PASS_OFFLINE | `scenarios.activities.illustrative.v1.json`; `scenarios.test.ts` asserts all 5 `byActivity` keys including `speech_assessment` (2,001,000 micro-units), plus 3 shared-`correlationKey` billable calls in `meet_the_guest` |
| A15 | Per-student, per-class, pilot-cohort scenarios, illustrative assumptions separated from measured facts | PASS_OFFLINE | `scenarios.cohort.illustrative.v1.json` + `cost-scenarios.md`; budget assumption `80000000` micro-units; explicit `assumptions` array in generated report; `scenarios.test.ts` |
| A16 | Synthetic budget threshold simulation | PASS_OFFLINE | `block` prevents subsequent chargeable events (`blockedEvents`, `preventedMicroUnits`); a single event whose own cost exceeds the limit is admitted and marks `exceeded` before later events block (post-threshold, not a pre-spend hard cap); `warn` records overage; `blockOnUnknownCost` blocks attempted UNCONFIGURED at/above known ceiling (`blockedUnconfiguredEvents`) and defaults `false` as documented inert on unknown cost; `policies.test.ts` (single-event and unknown-first tests), cohort scenario |
| A17 | Verify existing activation guards, duration limits, usage caps, kill-switch using fake providers/pure tests or cite existing tests | PARTIALLY_VERIFIED_OFFLINE | Cited existing offline tests pass (60 pass, 0 fail): `tests/infrastructure/ai/tts/tts-quota-gate.test.ts`, `tests/infrastructure/ai/tts/gemini-tts-generator.test.ts`, `tests/conversation/policy-gate.test.ts`. These cover quota/concurrency fail-fast, bounded response sizes, `upstreamAttempted`, and privacy/rubric activation guards. Conversation maximum-duration and global cost kill-switch are not implemented in `src/**` (`docs/AI_ARCHITECTURE.md` `CON-06`, `POC-06` remain OPEN); synthetic threshold control is verified only in `simulation.ts`. |
| A18 | Independent expected-cost calculation oracle | PASS_OFFLINE | `oracle.ts` (separate implementation, no shared calculator/pricing imports); `oracle-agreement.test.ts` agrees on both full fixtures, exact reasons, `HALF_UP` fractional case, 80 randomized differential cases and full budget simulation totals |
| A19 | Reproducible local cost reports without personal identifiers, transcripts or raw payloads | PASS_OFFLINE | `run.ts` asserts full-report hygiene via `assertReportHygiene`; strict `strictObject` + opaque-text/hygiene-marker validation rejects PII/credential injection in `description`/`assumptions`; `policies.test.ts` and `oracle-agreement.test.ts` test full `--json`/text CLI output and injected external scenario files |
| A20 | Future actual-cost validation checklist and identified measurement gaps | PREPARED_NOT_EXECUTED | Checklist and gaps in `cost-scenarios.md` §5–6; blocked until approved provider pricing, pinned models, workload/PoC and privacy approval exist (`BLOCKED_EXTERNAL_DECISION` for actual rates) |

Cross-domain `J6-05..J6-10`: `scenarios.test.ts` covers synthetic conversation usage events (live + speech assessment + evaluator) → deterministic cost under illustrative rates, cache/cap/hygiene/oracle behavior.

## 4. Verification commands and results

All executed inside `Run6A-Cost` on branch `validation-r6-cost`, after the final code edit:

| Command | Result |
|---|---|
| `AI_PROVIDER_MODE=mock bun --no-env-file test tests/validation/cost` | `32 pass, 0 fail, 417 expect() calls`, 4 files, exit `0` (after H5 single-event/unknown-first budget tests) |
| `AI_PROVIDER_MODE=mock bun scripts/validation/cost/run.ts` | exit `0`; `activity-suite-illustrative-v1: priced=39066200 micro-units (USD), unconfigured=0, blocked=0, cacheHits=1, replays=0, budgetExceeded=none`; `cohort-pilot-illustrative-v1: priced=92280117 micro-units (USD), unconfigured=1, blocked=1, blockedUnconfigured=0, cacheHits=1, replays=1, budgetExceeded=true` |
| `AI_PROVIDER_MODE=mock bun scripts/validation/cost/run.ts --json` (twice, `cmp`) | byte-identical, `DETERMINISTIC_OK`, full-report hygiene assertion passes |
| `AI_PROVIDER_MODE=mock bun scripts/validation/cost/run.ts --scenario tests/validation/cost/fixtures/scenarios.cohort.illustrative.v1.json` | exit `0`, `SCENARIO_CLI_OK` |
| `AI_PROVIDER_MODE=mock bun test tests/infrastructure/ai/tts/tts-quota-gate.test.ts tests/conversation/policy-gate.test.ts tests/infrastructure/ai/tts/gemini-tts-generator.test.ts` | `60 pass, 0 fail`, exit `0` (A17 cited guards; unchanged from first commit) |
| `bunx tsc --noEmit --pretty false` | no errors in `scripts/validation/cost/**` or `tests/validation/cost/**` |
| `bunx eslint scripts/validation/cost tests/validation/cost` | exit `0`, no warnings |

## 5. Findings and shared integration needs

- No `src/**` defect was fixed; this worktree intentionally adds offline validation code only.
- M0 (integration owner) may register `tests/validation/cost/*.test.ts` in `scripts/test/fast-suite.ts` allowlist; H2 did not edit that shared file. Existing `package.json` scripts are unchanged — invoke `bun scripts/validation/cost/run.ts` directly.
- Actual pricing remains `UNCONFIGURED`; no cost number in these deliverables may be used as an invoice, budget approval or academic validation.
- Unresolved external decisions (`docs/AI_EVALUATION.md` `O-03`, `O-06`, `O-07/08`, `O-11/12`; `docs/AI_ARCHITECTURE.md` `CON-06`, `POC-06`) keep actual cost validation and global kill-switch verification pending.
