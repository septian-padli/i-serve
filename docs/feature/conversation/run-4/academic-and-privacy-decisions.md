# RUN 4 Academic and Privacy Decision Register

No decision was invented, approved or silently closed. Statuses retain existing owner/researcher authority. Passing offline tests do not authorize real participant processing or real-data export.

## Preserved existing decisions

| ID | Decision / blocker | Status | Engineering behavior while pending |
| --- | --- | --- | --- |
| O-03 / D-01 | Catch the Point five-item final formula/weights and relationship to rubric | OPEN/BLOCKED | Mixed-answer real sessions withhold final score with versioned reason; comprehension/speaking kept separate; synthetic provisional comprehension score only |
| O-03 / D-02 | Boolean canonical key representation/em-dash normalization confirmation | OPEN | Only evidenced canonical tokens normalize; ambiguous/malformed fail closed as invalid key |
| O-03 / D-03 | Per-category points applicability | OPEN | Metadata persisted only; no grade conversion invented |
| O-04 | Transcript visibility/persistence, inactivity/max duration, incomplete session behavior | OPEN | No persistent transcript; temporary evidence only |
| O-05 | Replay/re-record/answer limits/incomplete attempt | OPEN | Configurable limits only where existing contract; no academic policy invented |
| O-06 | Vocab aggregation, thresholds, retry, exhaustion | OPEN | Synthetic policy engine configurable; real sessions withheld |
| O-07 | Consent, privacy, provider terms, retention, deletion, transcripts, external evidence | OPEN/BLOCKED | Real processing disabled; new consent ledger fail-closed; no retention duration invented |
| O-08 | Real CSV columns/format/granularity/evidence | OPEN | Only disabled-by-default synthetic preview allowlist documented |
| O-10 | Pilot size/capacity/browser/temp storage TTL | OPEN | Test-local policies only |
| O-13 | Embedded statistics exact metrics/denominators | OPEN | Existing embedded statistics tests/definitions preserved; no formula invented |
| D-07/D-08/D-09/D-10 | Contextual mappings, calibration tolerances, original sources, provider/privacy approval | OPEN | Draft/synthetic verification only |

## Run 4 decisions specifically required

| Decision | Owner | Current engineering default (unapproved) | Needed before real use |
| --- | --- | --- | --- |
| Research consent wording and version | Researcher + team (O-07) | No wording stored; `RESEARCH_CONSENT_POLICY_VERSION` is server config only; no UI to record consent | Approved bilingual consent text/version and recording surface |
| Consent scope(s) | Researcher + team | Only `protected_processing` scope exists for real session creation | Approve whether separate scopes exist (e.g., research export, future re-use) |
| Withdrawal handling | Researcher + team | Append `withdrawn` row blocks future protected session creation; historical learning records/consent ledger retained | Approve withdrawal UX/effect and whether any historical deletion applies |
| Retention duration | Researcher + team | None invented; temp evidence keeps existing TTL policy | Approved durations per data category |
| Transcript policy | Researcher | Not persisted | Approve if ever persisted/visible |
| Audio/evidence retention/deletion | Researcher + team | Temporary evidence cleaned after processing/failure per existing flows; no permanent learner audio | Approve retention/deletion/backup rules |
| Provider data transfer / terms | Team + researcher | Mock-only offline; real providers blocked | Approve provider processing/terms and legal basis |
| Researcher access | Researcher/team | Authorized lecturers see pilot students per FR-605; server-side role checks | Confirm researcher/lecturer scope and audit needs |
| Real CSV columns/granularity | Researcher (O-08) | Synthetic-only 20-column preview; real export flag unused/disabled | Approve real columns, granularity, evidence fields |
| Pseudonymization/key management | Team + researcher | Per-export random HMAC key; no mapping stored; not stable across exports | Decide stable longitudinal ids vs per-export, key custody, re-identification policy |
| Real-data export authorization | Researcher + owner | `ENABLE_SYNTHETIC_CSV_EXPORT` affects synthetic only; real export stays disabled | Explicit O-07/O-08 approval and separate controlled mechanism |
| Lecturer monitoring scope | Researcher + owner | All authorized lecturers may inspect pilot students (FR-605); no cross-pilot expansion | Confirm cohort/tenant scope if pilot grows |

## Explicit non-claims

- No owner acceptance, researcher approval, real participant authorization, real export authorization, live provider validation, production readiness or deployment claim is made.
- Consent records in tests are synthetic fixtures only; no historical account was classified as consented.
