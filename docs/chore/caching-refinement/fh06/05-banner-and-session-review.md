# FH-06 — Banner and Session-End Review (FH-06.8 / FH-06.9)

## FH-06.8 Banner redundant authorized list GETs

Static trace of `src/features/lecturer/banner-management.tsx`:

- Cached read: `useAuthorizedQuery` fetches `bannersClient.listAdmin({ signal })` under
  profile-scoped key `keys.lecturerBanners(profile.slug)` (lines 68–75).
- Direct read: `refreshFromServer` calls `bannersClient.listAdmin()` directly, bypassing the
  query cache (line 106), then hydrates drafts, ETags and baselines.
- `invalidateBannerCaches` invalidates `keys.lecturerBanners(profile.slug)` and related
  targets (lines 153–156; invalidation targets used by save/delete/discard/image paths at
  lines 320, 359, 395, 470, 537, 563).
- Paths that call invalidation and then `refreshFromServer` can issue an invalidated cached
  refetch and a direct authorized list GET for the same server state. Retry at lines 618–620
  also calls both `bannersQuery.refetch()` and `refreshFromServer(...)`.

Disposition per D03: **deferred, no production change.**

- Reproduction requirement: the test must exercise the production component/query path.
  Existing banner tests only cover isolated units (`banner-draft-state.test.ts`,
  `banner-repeater-item.test.tsx`, `banner-image-field.test.tsx`); there is no DB-free
  component harness providing session/profile, QueryClient provider, toast context and the
  authorized query wrapper for `BannerManagement`.
- Building such a harness solely for this optional fix would introduce a new component-test
  architecture, which FH-06.8 forbids when sufficient reproduction is unavailable.
- Required post-R09 follow-up: add mocked-client component test asserting request counts and
  resulting state (delete, discard, retry, ordinary load) before touching the fetch/refresh
  coupling. Preserve server-authoritative access validation, profile-scoped keys,
  cancellation/race safety, draft hydration, ETags, baselines, saved order/expansion,
  error/retry behavior and other invalidation targets.

## FH-06.9 Logout synchronization coverage

- Prior FH-05 commits: `385941f` (signal session end from all sign-out paths),
  `1e007c66` (publish session end on failed sign-in cleanup in
  `src/features/application/auth-page.tsx`).
- Existing DB-free coverage in `src/lib/query/cache-sync.test.ts:258` verifies
  `publishSessionEnded()` writes the `logout` session-sync marker; the file has 7 tests
  including cross-tab invalidation, deduplication, fallback, in-flight cancellation.
- The failed-sign-in cleanup path is a call site inside the auth route component. Testing
  that boundary requires rendering the route with auth providers; adding that DOM
  architecture for an optional check is out of scope per FH-06.9.
- Disposition: **retain existing coverage; no new test added; coverage gap recorded in the
  post-R09 validation plan** (extend auth route integration/E2E coverage when the route
  harness is available).
