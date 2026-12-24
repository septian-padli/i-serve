# S3 findings: F3 late-mount DOM regression coverage

## Verdict

No production defect reproduced by reasoning. The late-mount behavior in `useAuthorizedQuery` matches its documented design. The real gap is regression coverage: the late-committed-query path (`query.dataUpdatedAt` dependency) and per-mount revalidation have no deterministic test. The only existing real-DOM layer is Playwright E2E; no DOM test dependency is installed, so `bun test` cannot exercise hook effects.

## 1. F3 source and existing coverage

Source:

- `src/lib/query/scoped-queries.ts:89-100` — `isValidationSettled(validation, key, trigger)`.
- `src/lib/query/scoped-queries.ts:342-348` — settled predicate; comment: "query-data dependency below only catches a first commit after mount".
- `src/lib/query/scoped-queries.ts:352-357` — validation effect; early return on `validationSettled` or no cached envelope.
- `src/lib/query/scoped-queries.ts:468-478` — deps, including `validationSettled` (474) and `query.dataUpdatedAt` (475).
- `src/lib/query/scoped-queries.ts:498-515` — display gate: cached envelope without matching validation derives `pending`, so data is hidden.
- `src/lib/query/scoped-queries.ts:480-496` — focus/online/pageshow/visibility trigger.
- `src/features/student/unit-detail-view.tsx:286-295` (`validateBeforeFetch: true` at 292).
- `src/features/student/use-practice-content.ts:59-68` and `69-83` (`validateBeforeFetch` at 65, 80).

Coverage that exists:

- `src/lib/query/foundation.test.ts:42-58` — pure `isValidationSettled` cases: matching ok/error true; wrong key/trigger false; idle/pending false. Listed in fast suite at `scripts/test/fast-suite.ts:128`.
- `e2e/r02-catalog.spec.ts:365-388` — warm mount, delayed access (1200 ms sleep), cached cards hidden, zero data GETs. Uses `waitForTimeout(400)` at 383.
- `e2e/r02-catalog.spec.ts:390-413` — warm mount, access failure hides cached cards; retry recovers without data GET.
- `e2e/r02-catalog.spec.ts:415-440` — cold unit detail: access before unit data GET. Uses sleep at 421-426 and `waitForTimeout(300)` at 431.
- `e2e/r01-caching.spec.ts:53-98` (warm navigation reuses data + access validation) and `100-138` (failure hides cached content).

No other tests reference `validateBeforeFetch`, `validationSettled` or `dataUpdatedAt`. Component tests are static-markup only: `src/features/student/unit-detail-view.test.tsx:1-2` imports `renderToStaticMarkup`; effects never run.

## 2. Missing late-mount behavior, precisely

Late-mount scenario from the fix history (`ad45d3f` message): a query started on an earlier navigation is still in flight when a later visit mounts with an empty cache. When that query commits data after mount, validation must run before display; otherwise the visit stays permanently pending.

Guaranteed by design:

| Behavior | Evidence |
|---|---|
| Cached restricted data is hidden until fresh validation succeeds | `scoped-queries.ts:498-515`, `352-357` |
| A query committing data after mount re-runs validation | `scoped-queries.ts:342-343`, `475` |
| A settled validation is not repeated for later data commits | `scoped-queries.ts:353`, `474` |
| New mount starts unvalidated (`useState` per mount) | `scoped-queries.ts:250-255` (state declaration) |
| Focus/online/pageshow/visibility revalidate | `scoped-queries.ts:480-496` |
| Unmount aborts in-flight validation | `scoped-queries.ts:467` |
| A stale key cannot settle the new key | `scoped-queries.ts:331`, `355`, `95-96` |
| Revision change drops cached page and refetches; no stale cards | `scoped-queries.ts:376-399`, `426-442` |

Not guaranteed; do not assert exact values:

- Exactly one access request per resume burst. `focus` and `visibilitychange` each increment the trigger (`scoped-queries.ts:482-485`); request coalescing (`src/lib/query/access-client.ts:172-180`) may merge them but timing is not a contract.
- No network work after unmount. Abort rejects only the caller; a shared in-flight access promise continues (`access-client.ts:172-180`).
- No duplicate validation when a data commit lands while validation is in flight. `validationSettled` is false until completion, so the effect restarts. This is an efficiency edge, not a proven defect.

No application defect reproduced. The display gate derives `pending` whether or not the effect re-runs (`scoped-queries.ts:505-513`); without the `dataUpdatedAt` dependency the failure mode is permanent pending, matching the historical commit message, not a stale-data flash.

## 3. Smallest deterministic layer

Playwright E2E in `e2e/r02-catalog.spec.ts`. Justification:

- Bun tests have no DOM. `package.json:110-131` has no jsdom/happy-dom/linkedom/testing-library/react-test-renderer, and a depth-4 search of `node_modules` found none. Adding one is prohibited.
- Existing component tests render static markup only (`unit-detail-view.test.tsx:2`); effects and lifecycle never run.
- E2E already runs the real Next client, QueryClient, routing and access batching, with `track()` request logging (`e2e/r02-catalog.spec.ts:74-120`) and a deferred-gate precedent in `e2e/fh14-session-isolation.spec.ts:113-132`.

Unit coverage stays limited to `isValidationSettled`; it is already complete and should not be duplicated.

## 4. Concrete test plan

All new tests in `e2e/r02-catalog.spec.ts`, inside `R02 catalog projection and security states` (after line 413). Use `Promise.withResolvers` gates; no sleeps.

### A (must-have) `unit detail committed after mount validates access before display`

Reproduces the exact late-commit path.

Setup:

- `signInStudent(page)`, `gotoCatalog(page)`, `const log = track(page)`.
- `const dataGate = Promise.withResolvers<void>()`; `let dataStarted = false`.
- Route exact `**/api/v1/learning/units/r02-extra-01`: on first GET set `dataStarted = true`, `await dataGate.promise`, then `route.continue()`.
- `const lateAccess = Promise.withResolvers<void>()`; `const releaseLate = Promise.withResolvers<void>()`; `let unitAccessCount = 0`.
- Route `**/api/v1/me/access*`: parse URL; ignore requests without `unitSlugs=r02-extra-01` (projection sends an empty request). Count matches. First match: `route.continue()`. Second match: resolve `lateAccess`, `await releaseLate.promise`, then continue.

Steps and assertions:

1. Click the extra-unit link; expect detail URL.
2. `await expect.poll(() => dataStarted).toBe(true)`.
3. Navigate back to catalog via breadcrumb; `expectSixCards`.
4. Click the same unit again; expect detail URL; expect unit H1 `toHaveCount(0)`.
5. `dataGate.resolve()` (the earlier in-flight query commits into the cache of the new visit).
6. `await lateAccess.promise`; expect H1 still `toHaveCount(0)` while access is held.
7. `releaseLate.resolve()`; expect H1 with `EXTRA_UNIT_TITLE` visible.
8. Expect `log.detail` length 1 (second mount joined the in-flight query; no second data GET).
9. `finally`: resolve both gates; `page.unroute` both patterns.

Fails on pre-fix code: step 6 never sees a second access request, and step 7 times out (permanent pending).

### B (must-have) `each warm remount runs a fresh access validation without a data GET`

Covers remount state reset and settled-state non-reuse.

Setup: sign in, `gotoCatalog`, wait six cards, `track(page)`.

Steps:

1. `navTo('/app')`, wait dashboard H1, `navTo('/app/learning')`, `expectSixCards`.
2. Record `log.access.length`; `await expect.poll(() => log.access.length).toBeGreaterThan(before)`.
3. Repeat away/back once; assert the count increases again.
4. Assert `log.data` remains `[]` after both cycles.

Guaranteed by per-mount `useState` and key+trigger-scoped `isValidationSettled` (`scoped-queries.ts:89-100`, `342-348`).

### C (should-have) `focus revalidation hides warm catalog content until access resolves`

Covers resume trigger and pending render gate.

Setup: warm catalog, `track(page)`. Route `**/api/v1/me/access*`: for the first request carrying `catalog=...` after arming, resolve a `started` promise, await a `release` promise, then continue. Dispatch `page.evaluate(() => window.dispatchEvent(new Event('focus')))` (precedent: `e2e/fh14-session-isolation.spec.ts:131`).

Assertions: `await started.promise`; `await expect(cardLinks(page)).toHaveCount(0)`; `log.data` empty; `release.resolve()`; `expectSixCards`; unroute.

### D (optional) `leaving during pending validation surfaces no catalog error and remount revalidates`

Same gate as C. After `started`, navigate to `/app`, assert dashboard H1. Resolve the gate. Assert no retry button and no "Unable to load learning catalog". Navigate back; expect six cards and an access count increase. Covers abort cleanup (`scoped-queries.ts:467`) without asserting network absence.

### Existing test hardening (recommended, small)

- `e2e/r02-catalog.spec.ts:374-377` and `415-426`: replace `setTimeout` route delays with deferred gates; remove `waitForTimeout(400)` at 383 and `300` at 431, asserting the held state before release instead.
- Leave `e2e/r02-catalog.spec.ts:271` and the r01 sleeps out unless touched; they are unrelated.

## 5. Verification commands for H0

After implementation:

```bash
bun run typecheck
bunx prettier --check e2e/r02-catalog.spec.ts
bun run test:env:status t1        # confirm a ready slot
bun run test:auto -- e2e/r02-catalog.spec.ts
```

If `findation.test.ts` is not edited, no unit rerun is required; if it is, `bun run test:fast -- src/lib/query/foundation.test.ts`. Managed E2E requires a ready `t1`/`t2` slot; `--auto-start` may start an owned missing slot (`AGENTS.md`, Test Strategy §9.1). No production file changes are proposed.
