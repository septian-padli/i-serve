# Caching Refinement — R0 Baseline Evidence

> Date: 2026-12-20 | Branch: `caching-refinement` | Baseline commit: `e7d3696` (merge of `dev-padli`)
> Runtime: Next.js 16.5.1, React 19.3.1, Bun 1.3.14, TanStack Query added in R01 as `5.90.2`.

## 1. Environment and data classification

- Target environment: isolated local stack only. Compose PostgreSQL is on port `5533`; the
  intended e2e database is `iserve_e2e_test` (`E2E_DATABASE_URL` in `/tmp/r01-brief/e2e-env.sh`,
  test-named and isolated). No production or shared database was touched.
- Approved providers: mock AI / live / evaluator / speech / TTS; no real SMTP delivery and no
  paid provider calls were made.
- Data classification for cache eligibility:
  - **Cacheable in memory (account-scoped):** published learning catalog units/scenarios,
    published banners, student history summaries, learning progress projection, lecturer
    management lists (units, scenarios, users, results monitoring, banners admin), lecturer
    dashboard summaries, shared lookup/filter options.
  - **Never cached or always revalidated:** authentication tokens/credentials, invitation
    secrets, realtime tickets, signed upload URLs, student recordings, transcripts,
    temporary assessment evidence, assessment results across attempts/students, publish
    readiness, authorization/account status, write preconditions, ETag/If-Match state.
  - **Storage boundaries preserved:** no query data is persisted to localStorage, IndexedDB,
    sessionStorage, service workers or shared CDNs. The only localStorage write introduced by
    R01 is a non-sensitive `iserve:session-sync` logout marker used to invalidate other tabs.

## 2. Static baseline (verified in source)

The pre-R01 student learning catalog (`src/features/student/learning-catalog.tsx`) loads one
`GET /api/v1/units/public` page and then calls `GET /api/v1/units/public/{slug}` for every
listing item. For a full six-unit catalog page without a client cache this is **1 + 6 = 7 JSON
GETs per catalog visit**, plus the learner projection/dashboard and banner requests on other
views; the earlier roadmap audit counted approximately eight JSON GETs for the full catalog
page. R01 does not change this cold-load shape (R02 owns the catalog summary endpoint); R01
makes revisits within the cache TTL perform **zero** JSON GETs for these safe read views.

Verified by reading `m02Client.listPublicUnits` / `m02Client.getPublicUnit` call sites in
`learning-catalog.tsx` before migration.

## 3. Runtime baseline and before/after measurement — BLOCKED (UNVERIFIED)

Attempted reproducible runtime measurement on the production build using the repository
Playwright harness:

```
source /tmp/r01-brief/e2e-env.sh
bun --bun playwright test e2e/auth-guards.spec.ts --reporter=line
```

Result: global setup failed before any navigation could be measured:

```
Error: Synthetic Lecturer profile was not found after bootstrap
 at globalSetup (e2e/global-setup.ts:63:15)
```

Cause: the retained local e2e database contains the synthetic Lecturer
`lecturer-qa@example.test` (active) while `BOOTSTRAP_LECTURER_EMAIL` points to
`lecturer@example.test`; the single-shot bootstrap exits `LECTURER_EXISTS` and does not
create the expected profile, so the Playwright global setup cannot provision fixtures. No
runtime baseline timings, p50/p95, transferred bytes, database query counts, CPU/memory or
polling measurements were captured; no E2E suite was executed.

Missing measurements (all UNVERIFIED for before/after):

- cold/warm navigation-to-meaningful-content duration (student + lecturer journeys)
- JSON GET / RSC / media / mutation request counts and transferred bytes
- PostgreSQL query counts/execution time and app/DB CPU/memory
- reconnect/focus/slow-network behavior and provider usage counts

The static baseline above is the only R0 performance evidence captured. Do not cite runtime
performance improvements as measured; R0 runtime evidence must be re-run in a freshly seeded
isolated environment (or one with matching bootstrap credentials) before publishing metrics.

## 4. Reproducible command plan (once the environment is unblocked)

1. Provision a fresh test-named database; run `bun run db:migrate`, bootstrap the synthetic
   Lecturer with matching `BOOTSTRAP_LECTURER_*` values, and seed learning/results fixtures.
2. Build the target commit with `bun run build` and start the production server on an owned
   port (e.g. `3100`) with mock AI/AI live/evaluator/speech/TTS modes and disabled queue
   dispatch for the realtime harness.
3. Measure cold and warm navigation for the student journey (Dashboard → Learning Catalog →
   Unit Detail → Scenario → History → Result Detail → back) and lecturer journey
   (Dashboard → Unit Management; Result Monitoring → filter change → Result Detail → back),
   recording request counts by resource type, transferred bytes and timing with Playwright.
4. Repeat the identical seeded fixtures/accounts/network throttling against `e7d3696`
   (baseline) and the R01 commit, and report sample counts honestly.
