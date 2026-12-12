# CI E2E Alignment

## Goal

Restore the Quality workflow by aligning the Playwright suite with the
DB-backed product after the M02/M03 merges and the navigation/settings
refactors.

## Scope

1. Seed playable E2E content: conversation and activity configurations for
   `telephone-courtesy/reservation-call`, and a Vocab Focus configuration for
   `menu-talk/menu-explanation`.
2. Provision a synthetic Student with conversation and activity sessions so
   Lecturer result views have real DB-backed rows.
3. Run the realtime gateway during Playwright so conversation journeys can
   connect to the simulated live adapter.
4. Replace stale prototype-only fixtures (`sess-demo-*`, `res-1..5`) with
   canonical DB slugs and current UI labels.
5. Update selectors and copy that changed with the account-menu language
   switcher removal, settings redesign, lecturer header removal, banner
   navigation, and the `(landing)` route-group rename.

## Non-goals

- No product behavior changes beyond the bundle-boundary import fix.
- No new academic thresholds: the E2E Vocab configuration is explicitly
  synthetic and isolated to `iserve_e2e_test`.
