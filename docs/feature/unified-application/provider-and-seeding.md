# Providers and seeding

Provider choice controls inference. Seed choice controls initialization. Deployment controls where each combination is permitted. Treat the two seed profiles as explicit operations. Restarting a service must never seed its database.

## Provider configuration

Use `AI_PROVIDER_MODE=mock` for deterministic development or `AI_PROVIDER_MODE=real` for authorized live operation. “Live” in a seed name describes its dataset. Keep the existing environment value `real`.

| Capability | Optional override | Real configuration to verify |
|---|---|---|
| Realtime conversation | `AI_LIVE_MODE` | Gemini credential and pinned Live model |
| Evaluation | `AI_EVALUATOR_MODE` | Gemini credential and evaluator model |
| Pronunciation | `AI_SPEECH_MODE` | Azure credential, region, locale and endpoint if configured |
| Audio generation | `AI_TTS_MODE` | Gemini credential, pinned TTS model, voice and request limits |

Empty overrides inherit the global value. Validate effective modes in web, realtime and worker processes. Log only approved non-secret diagnostics. Reuse the existing configuration parser. Never switch a failing real capability to mock. Keep offline CI deterministic even if a developer has live credentials.

## Allowed combinations

| Seed | Provider | Intended use | Restrictions |
|---|---|---|---|
| Mock | Mock | Local development and CI | Isolated disposable data, no external AI |
| Mock | Real or mixed | Internal quality checks | Explicit budget and authorized inputs. QA outcomes remain excluded. |
| Live | Mock | Internal testing of approved content | Isolated copy without participant records or credentials |
| Live | Real | Client staging or production | Separate databases and storage. Require applicable approvals and monitoring. |

Client staging must not inherit the public demo exception. Inventory existing production-build E2E dependencies before changing `AI_ALLOW_SYNTHETIC_IN_PRODUCTION`. Preserve an isolated test path. Check that public deployments reject accidental mock overrides.

## Seed contract

| Component | Shared base | Mock additions | Live additions |
|---|---|---|---|
| Configuration | Required reference values and stable keys | QA configuration | Approved operational settings only |
| Content | Reusable loader and version checks | Clearly tracked fixture versions and dummy assets | Approved versions and validated asset references |
| Accounts | Provisioning mechanism | Fictional Students and Lecturers | Explicitly authorized bootstrap identities only |
| Practice | Empty by default | Deterministic sessions, results and history | No fabricated history, consent, scores or attempts |

**Proposed interface, not executable instructions:** `make seed-mock` and `make seed-live`. Keep existing targets until callers and tests have migrated. Avoid additional provider switches in the seeder. A live seed must work without billable provider calls.

1. Preview the target fingerprint, profile, planned inserts, updates and conflicts. Redact connection strings.
2. Verify database and asset namespace together. Refuse a mock seed on retained or participant environments. Refuse a live seed on contaminated targets pending operator review.
3. Validate required content and assets before writes. Report incomplete material without inventing answers or recordings.
4. Upsert only seed-owned records by stable keys. Preserve existing credentials, edited content, consent, attempts and results. Stop on ambiguous ownership.
5. Use transactions for related database writes. Track external asset writes for safe reconciliation after failures. Re-run twice and compare logical counts, relationships and content hashes.
6. Produce a redacted summary. Provide separate, authorized workflows for imports, generation and destructive resets.

**Example:** Running a live seed after the first lecturer has edited a lesson must report any conflict, preserve the edited version and leave all existing grades unchanged.
