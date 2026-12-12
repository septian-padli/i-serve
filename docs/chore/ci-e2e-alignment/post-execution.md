# CI E2E Alignment — Post Execution

## Delivered

- `e2e/support/seed-practice.ts`: seeds synthetic rubric/AI bundles plus
  published conversation, activity (five reviewed-audio questions), and Vocab
  Focus configurations. `seed-learning.ts` now writes `[SYNTHETIC]` unit titles
  so the session policy gate admits the fixtures.
- `e2e/support/browser-fixtures.ts`: provisions the fixture Student through the
  real auth API, creates canonical `ses-…` sessions, finishes the conversation
  fixture for Lecturer result lists, and shares slugs via
  `test-results/.e2e-fixtures.json`.
- `playwright.config.ts`: starts the realtime gateway alongside the Next server
  when Playwright manages the servers, and exposes `REALTIME_PUBLIC_URL` to the
  app.
- `e2e/support/db.ts`: deletes evidence refs and practice sessions before
  removing a synthetic auth identity, respecting the RESTRICT foreign keys.
- Test updates: replaced prototype fixtures with DB-backed sessions, updated
  current labels (`Simulate spoken answer`, `Exit practice`, `Post-session
assessment pending`), account-control scoping, settings copy, Lecturer
  navigation (Banners), result headings, and the `(landing)` manifest path.
  The Vocab Focus journey now asserts the honest academic-policy block instead
  of inventing thresholds.
- `src/features/conversation/realtime-client.ts`: imports `serverEventSchema`
  from `@/contracts/dto/realtime` instead of the DTO barrel, removing the
  lecturer-only `referenceDialogues` token from the Student chunk.

## Verification

- `bun run lint` — passed
- `bun run format:check` — passed
- `bun run typecheck` — passed
- `bun run build` — passed
- `bun --bun playwright test` against an isolated `iserve_e2e_test` database
  with Playwright-managed Next + realtime servers — **71 passed**

## Remaining Gates

- CI must rerun on the pushed branch to confirm the hosted runner behaves the
  same as the local production build.
- The E2E fixture content is synthetic and must never be treated as academic
  validation.

## Merge Resolution with `dev`

- `dev` carried a parallel E2E rework (`ace919a` and follow-ups) that seeded
  sessions directly and configured `minimumScore`/`maxAcademicAttempts` for
  Vocab Focus. Those fixtures invented academic thresholds and referenced UI
  labels that the final navigation changes removed.
- This branch keeps its own browser suite (aligned with the final UI and green
  in CI) so the parallel rework is superseded in the merge result.
- Adopted from `dev`: the granular `realtime-client` contract imports that keep
  Student bundles free of Lecturer-only dialogue tokens, and the worker
  healthcheck override in the deploy compose files.
- `e2e/navigation-locale.spec.ts` replaced a non-waiting `evaluateAll` history
  assertion with an auto-waiting `toBeVisible()` to remove a render race.
