# B11 Partial — Application Data Integration and Prototype Removal

> Status: technical runtime prototype removal complete; catalog/Unit Detail bounded projection implemented; B11 remains PARTIAL because upstream assessment integration and final application-wide acceptance remain open.

## Scope

- Remove runtime synthetic prototype state from authenticated production surfaces.
- Replace all-history fetches on Learning Catalog and Unit Detail with bounded authoritative projections.
- Keep test-only fixture factories isolated.
- Preserve bilingual state, appearance/display modes, navigation and authorization.

## Runtime dependency audit

| Importing production file | Supplied data or behavior | Classification | Replacement |
| --- | --- | --- | --- |
| `ProtectedDashboard` | `PrototypeProvider`, synthetic users/sessions, in-memory drafts | runtime synthetic learning records | removed; appearance/locale state remains in `ProtectedSessionContext` |
| `LecturerProtectedDashboard` | synthetic lecturer scenario configs and action handler | runtime fixture state | removed; lecturer pages use persisted APIs |
| `unit-management.tsx` | `useSessions()` synthetic session counts | runtime synthetic records | `GET /api/v1/statistics/units/{unitSlug}` per visible page row |
| `unit-detail.tsx`, `scenario-detail.tsx` | synthetic session counts and scored counts | runtime synthetic records | persisted unit/scenario statistics endpoints |
| `account-settings-view.tsx` | prototype sign-out action | legacy adapter | direct `/api/auth/sign-out` request |
| `lecturer/shared.tsx`, `lecturer/copy.ts` | prototype-only helper/types | type/helper adapter | contract `slugSchema`, local readiness/audio types |
| `student-helpers.ts`, `student-copy.ts` | prototype adapter/types | type/helper adapter | contract DTO types; fixture helpers moved under `tests/student/` |

Test-only fixtures remain in `src/features/prototype/` and are imported only by tests. `src/features/prototype/boundaries.test.tsx` now scans production source and fails if the synthetic runtime or fixture identifiers reappear.

## Learning projection

`GET /api/v1/me/dashboard` accepts optional comma-separated `unitSlugs` (maximum 10). The response adds `learningProjection`:

- `unitAttemptSummaries` for requested units, with `withoutScoreCount = sessionCount - scoredCount`.
- One latest attempt per available logical `(unitSlug, scenarioSlug, activityType)`.
- `completed` from the same historical qualifying-interaction keys used for progress; repeated attempts never add progress.
- Maximum 300 activity rows; `truncated` is truthful.
- Latest attempt ordering is deterministic (`createdAt DESC`, `updatedAt DESC`, session slug `DESC`). A newer pending attempt returns `finalScore: null`; it never substitutes an older score.
- No requested student identifier is accepted; authorization always derives the Student from the session.

Catalog now performs one bounded list request, up to six visible unit-detail requests and one projection request. Unit Detail performs one public-unit request and one projection request. Neither surface walks complete history pages.

Measured against the persisted 121-session fixture (S01 test database):

| Measurement | Result |
| --- | --- |
| Dashboard projection JSON | 7,232 bytes |
| Session slug occurrences in projection response | 6 (5 recent + 1 latest activity) |
| Projected logical activities | 1 |
| Unit attempt summary | 121 sessions, 120 scored, 1 without score |
| Old catalog/Unit Detail path | every own-history page (2 pages at 100/page for 121 sessions) plus catalog detail |

## Verification evidence

| Check | Result |
| --- | --- |
| `bun run typecheck` | PASS |
| `bun run lint` | PASS |
| `bun run contracts:verify` | PASS; 10 pre-existing Redocly unused-component warnings |
| `bun test src/features/student/student-data.test.ts src/features/student/student-views.test.tsx src/features/prototype/boundaries.test.tsx src/features/lecturer/lecturer-dashboard-data.test.ts src/features/student/activity-practice.test.tsx` | 40 pass / 0 fail |
| `tests/results/dashboard-aggregates-api.test.ts` on `iserve_s01_test` | 0 fail, including 121-session projection, own-student isolation, newest pending attempt and 422 validation |
| Browser `student-journeys.spec.ts` rerun | 7 pass / 0 fail |
| Browser `lecturer-journeys.spec.ts` + `ui-refinement.spec.ts` | 12 pass / 0 fail |

## Remaining dependencies and limitations

- B06 Catch the Point scoring, A08 Conversation scoring, A09 Vocab policy and B07 final assessment presentation remain pending; affected surfaces continue to show honest pending/unavailable states.
- No production academic fallback was introduced.
- The initial combined browser run had one media-recording flake in `student-journeys`; the isolated rerun passed 7/7. No audio/TTS files were modified.
- B11 remains PARTIAL until upstream integration and final application-wide acceptance are satisfied.
## Final integration addendum (2026-12-15)
- Unit Detail now distinguishes projection loading, API failure, truncated history, confirmed absence, and present latest attempt; it never renders `No attempts yet` while history is loading, failed, or truncated. Projection and unit snapshots are keyed by unit slug and reload nonce so stale responses cannot display another unit during navigation.
- Focused tests in `src/features/student/unit-detail-view.test.tsx` cover stale snapshot rejection, each latest-attempt state, and truthful loading markup.
- Lecturer Unit Management scenario-count and session-statistics fan-out is capped at four concurrent requests per page via `mapWithConcurrency` in `src/features/lecturer/shared.tsx`.
- Browser recording helpers wait for the recording-active control before the timed stop window, removing the fixed-delay start race without retries or weakened assertions.
