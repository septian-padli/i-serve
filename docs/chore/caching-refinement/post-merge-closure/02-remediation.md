# Remediation Summary

## Implemented commits

### `8cdceb2` — session/cache correctness

- **F9a**: `publishSessionEnded()` writes a versioned marker with unique `eventId` and timestamp. Two
  logouts in the same millisecond now produce distinct localStorage values, so the browser emits the
  storage event for the second tab.
- **F9b**: `parseSessionEndedSignal()` validates version, allowed type, bounded event id and finite
  timestamp; unknown fields and malformed JSON are rejected. `parseCacheInvalidation()` additionally
  rejects unknown message, scope and target fields.
- **F9d**: `isAuthorizationFailure()` now classifies only 401/403/404. HTTP 400 is treated as a
  request/validation failure. The authenticated 403 access-denied page offers sign-out, which posts
  `/api/auth/sign-out`, publishes the session-ended marker and returns to login.
- **F3**: extracted `isValidationSettled(validation, key, trigger)` for deterministic unit coverage.

### `2c652f4` — E2E regression coverage and stability

- **F9c**: `e2e/fh13-banner-refresh.spec.ts` now saves an edited banner and asserts one completed
  admin banner list GET, one access validation (separate counter), refreshed title and expansion
  state.
- **F8**: `e2e/audio-player.spec.ts` waits for `media-controller` and `media-play-button` custom
  element definitions before interacting. Historical flake root cause remains unproven; no timeout,
  retry or assertion weakening was applied.

### `d09f573`, `284626c`, `cae39ad` — benchmark/evidence tooling and review hardening

Independent review follow-up:
- `284626c`: authenticated 403 access-denied sign-out E2E assertion; banner save E2E derives its
  start title from current UI state so it does not depend on serial predecessors.
- `cae39ad`: supplementary `coldDataGet` also enforces `cohort50AfterMax <= 2`; authorization GET
  recomputes non-increase from before/after means in addition to booleans; malformed
  `r04HardGates` and unreadable bound evidence fail closed; evaluator scans every unique candidate
  evidence path and reports supplementary status in human output; R05 refuses
  `R05_EVIDENCE_DIR` inside the preserved historical directory; README baseline corrected. Integration test covers supplementary FAIL flipping strict verdict.

### `d09f573` — benchmark and evidence tooling

- **F5**: `scripts/benchmark/caching-closure/supplementary.ts` adds three aggregate-only checks:
  warm fresh data GET = 0, cold data GET ≤ 2 with zero failures, cold+warm authorization GET
  non-increase. `evaluate.ts` integrates them additively; absent `r04HardGates` yields
  `NOT_APPLICABLE` for backward compatibility. `fh06.1-v1` remains unchanged.
- **F4 harness readiness**: R05 harness accepts `R05_EVIDENCE_DIR` and `R05_BASELINE_REF`, and
  forwards `R05_REPS`, `R05_EXTRA_COLD`, `R05_TARGETED_REPS` to the snapshot runner instead of
  hardcoding 20/5. Defaults preserve historical behavior.

## Tests added/updated

- `src/lib/query/cache-sync.test.ts`: unique same-ms session markers, strict marker validation,
  strict cache message schema rejection.
- `src/lib/query/foundation.test.ts`: `isValidationSettled` current-key/trigger behavior; 400 vs
  401/403/404 classification.
- `scripts/benchmark/caching-closure/supplementary.test.ts`: pass/fail/missing metric cases.
- `e2e/fh13-banner-refresh.spec.ts`: save path request-count coverage.
- `e2e/audio-player.spec.ts`: media Chrome upgrade synchronization.
