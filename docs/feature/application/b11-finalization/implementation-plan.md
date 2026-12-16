# B11 Partial — Implementation Plan

1. Audit production imports from `src/features/prototype/` and classify runtime, type-only and test-only dependencies.
2. Remove the prototype provider from the authenticated shell; preserve profile appearance, locale, display modes and focused-practice layout.
3. Replace Lecturer unit/scenario fixture counts with persisted statistics endpoints.
4. Extend `GET /api/v1/me/dashboard` with a bounded `unitSlugs` projection: per-unit attempt summaries, latest attempts, historical completion and truncation.
5. Replace Learning Catalog and Unit Detail all-history loading with the projection plus bounded public catalog requests.
6. Add prototype boundary source scanning, projection/API regression tests and browser journeys.
7. Keep B11 open until A08/B06/A09/B07 and final acceptance are complete.
