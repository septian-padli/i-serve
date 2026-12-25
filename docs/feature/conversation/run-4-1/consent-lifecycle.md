# RUN 4.1 Consent Lifecycle (H2: C01–C20)

## Implementation
- Server module: `src/features/privacy/research-consent.ts` (subject UUID guard before SQL; policy config env `RESEARCH_CONSENT_POLICY_VERSION`, `RESEARCH_CONSENT_POLICY_TEXT_EN`, `RESEARCH_CONSENT_POLICY_TEXT_ID`).
- API: `src/app/api/v1/privacy/consent/route.ts` GET status and POST explicit `{ decision: 'granted' | 'withdrawn' }`; `requireStudentIdentity`; `verifyTrustedOrigin`; strict Zod body (no client subject, policy version or recorder fields).
- UI: `src/features/privacy/research-consent-section.tsx` mounted in `src/features/student/settings-view.tsx`; bilingual EN/ID copy; explicit buttons (`data-testid` stable); no preselected checkbox; loading/pending/success/error; unconfigured policy shows unavailable state with no recording buttons.
- Ledger: append-only `app.research_consents` (migration 0019) triggered immutable; withdrawal appends a new row.

## Acceptance
| ID | Requirement | Evidence | Status |
| --- | --- | --- | --- |
| C01 | Authenticated user can inspect applicable consent status | GET route + `getResearchConsentStatus`; `consent-api-db.test.ts` | PASS_OFFLINE |
| C02 | Server derives subject from authenticated identity | route uses `authResult.identity.profileId`; no query/body subject input | PASS_OFFLINE |
| C03 | Client cannot record consent for another participant | strict body schema rejects spoof fields; API test asserts 422 and zero rows | PASS_OFFLINE |
| C04 | Subject and recorded-by identity server-controlled | subject from auth; `recordedBy` server constant `student:self-service`; test asserts stored row | PASS_OFFLINE |
| C05 | Missing policy configuration fails safely | GET configured=false; POST 403 `PRIVACY_APPROVAL_REQUIRED`; test | PASS_OFFLINE |
| C06 | Missing approved consent text never silently implies approval | `readResearchConsentPolicyConfig` requires version + both texts; UI unavailable state | PASS_OFFLINE |
| C07 | Policy version derived/validated against server config | POST uses `policy.version` from server config; stale/bad version tested | PASS_OFFLINE |
| C08 | Explicit affirmative action required | POST requires `decision` field; UI requires button click; no auto-row | PASS_OFFLINE |
| C09 | Do not preselect or silently grant | UI has no preselected control; initial status missing until grant | PASS_OFFLINE |
| C10 | Declining consent does not create granted event | withdrawal path appends `withdrawn` only; test verifies no granted event | PASS_OFFLINE |
| C11 | Withdrawal appends withdrawal event | POST withdrawal; DB test rows appended | PASS_OFFLINE |
| C12 | Previous consent events remain immutable | DB trigger rejects UPDATE/DELETE; lifecycle test | PASS_OFFLINE |
| C13 | Repeated submissions handled safely | append-only insert; repeated POST status stable; tests | PASS_OFFLINE |
| C14 | Concurrent grant and withdrawal deterministic | concurrent POST test; latest decision by recorded_at/id wins | PASS_OFFLINE |
| C15 | Outdated policy version cannot authorize | policy version change test; stale fails closed | PASS_OFFLINE |
| C16 | Withdrawn consent cannot authorize new protected processing | `requireActiveResearchConsent` returns 403; session lifecycle gate; tests | PASS_OFFLINE |
| C17 | Consent status understandable EN and ID | bilingual copy in UI section + API state mapping | PASS_OFFLINE |
| C18 | Accessible loading, pending, success, error states | `LoadingState`, `role=status` feedback, `role=alert` error, retry; lint passes | PASS_OFFLINE |
| C19 | Session creation after authorized synthetic policy consent | existing lifecycle tests (`b04`, `vocab-api`, `results-statistics-api`) + consent lifecycle test with recorded grant | PASS_OFFLINE |
| C20 | Protected actions after withdrawal fail safely | consent lifecycle DB test asserts blocked creation with `PRIVACY_APPROVAL_REQUIRED` | PASS_OFFLINE |

## Remaining external decisions
Consent wording/version, scope list, withdrawal UX/effect, retention/deletion and provider terms remain O-07 OPEN. Synthetic test-copy env used for E2E only; no approved legal text or historical backfill invented.
