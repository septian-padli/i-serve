# Target architecture

Status: proposed implementation of the [approved direction](README.md). Names below describe responsibilities. Prefer existing modules over new services.

## One practice journey

1. Authenticate the account and check role, ownership, enrollment and published content.
2. Resolve the session context from trusted server records. Verify consent and academic prerequisites applicable to the person and purpose before protected processing.
3. Pin the content, rubric and configuration versions. Retain enough provenance to interpret the result after a configuration change.
4. Invoke the selected adapter for each capability. Normalize successful responses and preserve typed errors, cancellation and usage.
5. Apply the same versioned scoring rules to equivalent evidence. Keep separate rules for distinct activities. Missing approval or insufficient evidence leads to an explicit withheld state.
6. Persist one terminal outcome per logical attempt. Refresh authorized views and invalidate affected caches. Preserve failed and cancelled states.
7. Apply role, data-purpose and eligibility filters again at reporting and export time.

## Independent decisions

| Decision | Trusted evidence | Never infer from | Policy output |
|---|---|---|---|
| Who created the record? | Seed manifest, authenticated operation or verified import | Display name or email pattern | `origin` (`synthetic_qa`, `participant`, `legacy_unknown`, `contradictory`) |
| Was the session an exercise or participant activity? | Authorized server-side context, identity and consent where required | Provider mode, client flag or content alone | `origin` + `practice` decision |
| Which content/configuration version applies? | Sealed six-part tuple (`activity_type`, unit/scenario/configuration/AI/rubric version IDs) | Mutable titles, display labels or current environment | Pinned version columns and `synthetic_provenance` row |
| Which provider generated each piece of evidence? | Effective capability and per-attempt `ai_usage_records.provider`/`actual_model` with adapter `providerKind` | Current global environment value or model-name guesses | `providerEvidence` (`none`, `all_mock`, `all_real`, `mixed`, `unknown`) |
| Is protected processing allowed? | Active consent for exact scope and current policy version, privacy approval, approved rubric, authorized provenance | Client flag, lesson identity or prior grant | `processing` decision (withhold reason) |
| Can a score be released? | Approved policy version, evidence completeness, ownership and still-active processing policy | Successful provider response alone | `result.scoreReleasable` |
| Can the row appear in ordinary reporting? | Role, server-derived origin/eligibility, active consent for participant rows, approved rubric | Dashboard filter or visibility | `reporting.scope` (`internal_qa`, `participant`, `excluded`) + review flag |
| Can the row enter research/export output? | Approved purpose, approved query scope, valid policy, eligible evidence and no mixed/unknown provider evidence | Presence of numeric score or QA export switch | `export.qaPreviewEligible` / `export.researchEligible` |

Prefer existing identifiers. Resolve provenance consistently through the shared `evaluateEvidencePolicy` function (`src/features/policy/evidence-policy.ts`) returning separate decisions for practice, processing, result release, reporting and export. Keep authorization at every relevant boundary. A single Boolean cannot represent all five decisions.

## Worked cases

| Case | Expected outcome |
|---|---|
| Internal tester uses real speech and a mock evaluator | Normal practice UI. Record both providers. Exclude simulated assessment from research. |
| Real AI processes a seeded QA account | Track real usage and cost. Keep QA records out of participant analytics. |
| A participant opens content that was also seeded for QA | Enforce participant policy. A matching content tuple cannot grant a consent exemption. |
| A provider times out or is misconfigured | Show retryable or terminal failure as appropriate. Never fabricate feedback or fall back silently. |
| Consent changes while a job is queued | Recheck before protected processing and release. Apply the approved withdrawal rule. Withhold disputed output. |
| A legacy record lacks reliable provenance | Preserve the record, restrict research use and flag it for operator review. |
| A queued job is delivered twice or retried after a stale claim | Recheck policy and terminal state under claim revision; one terminal result; late write rejected; each provider attempt keeps its own usage row. |

## User experience and data boundaries

Student and Lecturer pages use ordinary language, realistic fictional accounts and the same navigation. Remove technical fixture badges and placeholder labels. Keep internal QA clearly identified at entry or operator level so reviewers understand the exercise. Never present simulated results as certified evidence. Keep identity, provider diagnostics and secrets out of ordinary result DTOs.

Apply dataset eligibility before aggregation, pagination and export. Cache keys must distinguish user, role and permitted scope. Do not persist raw transcripts or introduce new audio retention. Preserve the existing CSV allowlist, formula protection, limits and scope checks until a reviewed replacement exists.

## Open decisions

- **Academic owner:** approve scoring, retry policy for student attempts, calibration and release rules. Provider retries remain operational events.
- **Research and privacy owners:** approve processing purpose, provider transfer, retention, withdrawal handling and export fields.
- **Operator:** confirm deployment isolation, budgets, service credentials and live validation scope.

Pending decisions limit the affected capability. Continue independent offline engineering.
