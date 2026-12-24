# RUN 4.1 Academic, Privacy and Consent Decision Register

No researcher, owner or client decision is invented or silently closed. Passing offline tests do not authorize real participant processing, live providers or real-data export.

## Consent workflow status (engineering only)
- Run 4.1 adds a user-facing consent status/recording/withdrawal API (`/api/v1/privacy/consent`) and a student settings section. Policy version (`RESEARCH_CONSENT_POLICY_VERSION`) and bilingual policy text (`RESEARCH_CONSENT_POLICY_TEXT_EN`, `RESEARCH_CONSENT_POLICY_TEXT_ID`) are server-owned configuration; when absent the UI shows an unavailable state and recording fails closed.
- No default/placeholder legal wording is shipped as approved policy; acceptance tests use synthetic test-policy copy only.
- Subject profile and recorder identity are derived server-side from the authenticated identity; clients cannot grant or withdraw for another participant.
- Consent is append-only; withdrawal appends a `withdrawn` event and blocks new protected session creation without deleting historical learning results or the consent ledger.
- Explicit affirmative action is required; no checkbox is preselected; repeated/concurrent submissions are handled deterministically.

## Preserved open decisions
| ID | Decision / blocker | Status | Engineering behavior while pending |
| --- | --- | --- | --- |
| O-03 / D-01..D-03 | Assessment formulas, canonical keys, category points | OPEN/BLOCKED | Synthetic provisional scoring only; real mixed/uncertain sessions withhold; no formula invented |
| O-04 | Transcript persistence/visibility, inactivity/max duration | OPEN | No persistent transcript; temporary evidence only |
| O-05 | Replay/re-record/answer limits | OPEN | Existing configurable limits only |
| O-06 | Vocab aggregation/thresholds/retry/exhaustion | OPEN | Synthetic policy engine configurable; real sessions withheld per existing gates |
| O-07 | Consent wording/version, provider terms, retention, deletion, transcript/audio retention | OPEN/BLOCKED | Consent ledger + fail-closed gate + configurable synthetic text only; no real provider/evidence persistence; no deletion policy |
| O-08 | Real CSV columns/granularity/evidence + real export authorization | OPEN | Only disabled-by-default synthetic export; real export remains disabled |
| O-10 | Pilot size/capacity/browser/temp-storage TTL | OPEN | Test-local TTLs only |
| O-13 | Embedded statistics exact metrics/denominators/averages | OPEN | Existing monitoring statistics preserved; H5 independent tests document actual observed denominator/average without approving new policy |
| D-07..D-10 | Contextual mappings, calibration, sources, provider/privacy approval | OPEN | Draft/synthetic verification only |

## Required before real use (not performed)
- Researcher-approved bilingual consent wording/version and scope list.
- Retention/deletion/backup policy, transcript and permanent audio decisions, provider terms.
- Real export columns/authorization and pseudonymization policy.
- Confirmation of lecturer/researcher access scope for pilot expansion.
- Live-provider validation and any production deployment.
