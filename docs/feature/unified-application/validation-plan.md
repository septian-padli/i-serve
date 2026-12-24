# Validation plan

Use isolated databases, synthetic identities and deterministic adapters for offline testing. Never send participant data to a provider during routine regression. Record the candidate SHA, configuration profile, command, counts, first failure, retry and final disposition.

## Acceptance matrix

| ID | Setup and action | Expected observation |
|---|---|---|
| V01 | Leave overrides empty, then override one capability at a time. | All services resolve the same intended modes. One override changes only its capability. |
| V02 | Select real mode with missing credentials in an isolated configuration test. | Configuration fails before any provider request. No mock result is persisted. |
| V03 | Inject a mock override into a client deployment profile. | Preflight rejects it. An explicitly isolated CI profile can still run offline. |
| V04 | Seed mock twice with the same anchor. | Stable relationships and counts. No duplicate users, sessions, assets or provider calls. |
| V05 | Initialize an empty live-profile test database twice. | Only approved baseline content and authorized bootstrap records appear. No fabricated attempts, consent, history or charges. |
| V06 | Change an owned lesson, mismatch the bucket, then try a mock seed on a retained target. | Detect conflict or refuse before writes. Existing edits, credentials and results survive. |
| V07 | Send forged client origin fields or an inconsistent version tuple. | Client input cannot grant trusted QA status. Contradictions fail closed. |
| V08 | Open the same seeded content as a fixture account and as a participant without consent. | Content does not confer a participant exemption. Protected processing is denied without applicable consent. |
| V09 | Withdraw consent while an assessment is queued. | No further unauthorized processing or export. Preserve ledger history and honor approved withdrawal behavior. |
| V10 | Provide equivalent normalized evidence and the same approved scoring version through two adapter doubles. | Identical deterministic score calculation, rounding, progression and attempt handling. |
| V11 | Use missing rubric approval, incomplete speech evidence and unresolved vocabulary policy. | Preserve typed withheld outcomes. No fabricated grade or accidental zero. |
| V12 | Force timeout, cancellation, retry and duplicate delivery. | Distinct actual usage attempts, bounded retries, one logical result, no late write. Test provider logic with doubles. |
| V13 | Mix fixture, participant, mixed-provider and unknown records. Request dashboard totals and pages. | Filter before aggregation and pagination. Role and account changes cannot reuse another scope's cache. |
| V14 | Request CSV with unauthorized role, altered filters or missing policy. | Deny unauthorized access. Existing synthetic-only path stays isolated. No participant export by default. |
| V15 | Exercise the existing CSV boundary at 5,000 and 5,001 eligible rows. | Exact limit succeeds, over-limit returns 413. Verify allowlist, formula protection and no excluded rows. |
| V16 | Replay a legacy dataset and a repeated migration or compatibility read. | No silent reclassification, score changes or duplicate writes. Reconcile unknowns per [migration plan](data-migration.md). |
| V17 | In both locales, practice Meet the Guest, recover after interruption and reopen feedback as Student and authorized Lecturer. | Consistent screens and saved status. Technical fixture labels absent. Permission, failure and withheld messages remain meaningful. |
| V18 | Switch tabs, accounts and network state using desktop and mobile emulation. | No duplicate session effect or stale restricted result. Internal reviewers can identify the QA context. |
| V19 | Run the complete applicable offline test inventory and production build. | No unresolved failures or unexplained skips. Confirm offline isolation, build freshness and artifact checks. |
| V20 | Inspect an authorized staging target and rehearse recovery on an isolated copy. | Verify deployed SHA, provider settings, service health, private assets, monitoring, restore and rollback. |
| V21 | With budget and processing approval, complete one authorized live voice journey on a physical device. | Verify actual speech, conversation, feedback, persisted result, lecturer visibility, latency and usage charges. |
| V22 | Execute approved UAT and release checks with authorized participants. | Record actual outcomes and retests, capacity and operational evidence, researcher sign-off and release decision. |

## Execution rules

V01–V19 are offline. Simulate the live configuration with controlled doubles and network isolation. For V16, document the compatibility checks even if no schema migration is needed. V20–V22 require separate environmental or participant authorization.

Read [Test strategy](../../TEST_STRATEGY.md) and inspect current package scripts. Plan explicit changed paths with the supported scheduler before using database or browser slots. Use one coordinator for heavy jobs. Run focused tests first, then formatting, lint, types, contracts, build, artifacts, full unit, integration, offline E2E and UAT package checks on a stable candidate.

[Run 7.1 evidence](../release-validation/run-7-1/regression-evidence.md) is a comparison point only. Recount current profiles and explain removed coverage. Count duplicate skip observations separately from unique skipped tests. Keep live checks marked NOT RUN until executed.

Stop live testing on unexpected data exposure, unauthorized charges, exceeded operator limits or loss of monitoring. Do not invent numeric budget limits or academic thresholds.
