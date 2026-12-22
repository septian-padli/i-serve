# R05 — E2E Efficiency and Structural Changes

## Previous and current execution structure
Before R05, `e2e/bundle-boundary.spec.ts` was a Playwright spec with four browserless tests. It read `.next` artifacts with `node:fs`, but running it through Playwright required E2E global setup (migrations, bootstrap, learning/browser/dashboard seeds), Playwright browser startup, app/realtime server lifecycle and an isolated database. R05 moved those checks to the standalone `scripts/test/verify-artifacts.ts` command (`bun run test:artifacts`), executed after `bun run build` in CI and available locally without Playwright.

The targeted R05 validation selection used the existing E2E wrapper for `e2e/audio-player.spec.ts`, `e2e/landing.spec.ts` and `e2e/r01-access-api.spec.ts`. The wrapper still provisioned one ephemeral isolated database and one app/realtime server lifecycle per invocation; `workers: 1`, `retries: 0`, `fullyParallel: false` were unchanged. `test:artifacts` requires no browser, server, database, global setup or auth fixture.

## Build artifact ownership
- **New command:** `package.json` `test:artifacts` -> `bun scripts/test/verify-artifacts.ts`.
- **CI ownership:** `.github/workflows/quality.yml` runs `bun run test:artifacts` immediately after `Production build under Bun`.
- **Local release sequence:** `bun run build` then `bun run test:artifacts`.
- **Artifact checks:** 8 named checks replace the 4 Playwright tests: Student manifest completeness, Student client boundary, Student non-live shader boundary, Lecturer manifest completeness, Lecturer client boundary, Lecturer editor separation, injected cross-role marker detection, and shared-font/auth-motion boundary.
- **Fail-closed behavior:** missing `.next`/BUILD_ID/build manifests/chunks, malformed manifests, empty chunks, missing expected manifests and zero executed checks fail with diagnostics. Freshness compares build input mtimes with build completion markers; test/spec files under `src` are excluded, and existing `.env*` files are included. Ambient env variables are not tracked by mtime.
- **Token correction after first build:** shared DTO schema keys legitimately appeared in Student validation chunks. The verifier now uses Lecturer-only implementation identifiers, fixture markers and Lecturer-only UI copy with a positive control, preserving the student-answer/editor boundary intent.

## Screenshot policy
Before: seven unconditional manual `page.screenshot` calls in `e2e/audio-player.spec.ts` produced PNGs on every successful run and created `test-results/audio-player-screenshots` in `beforeAll`.

After: all seven calls use `captureScreenshot` in `e2e/support/screenshots.ts` and require `PLAYWRIGHT_CAPTURE_SCREENSHOTS=1`. Default execution returns before directory creation or image encoding. Existing names and `fullPage` choices are preserved. Playwright `screenshot: 'only-on-failure'` and `E2E_TRACE=1` tracing are unchanged. Helper-level verification confirmed default `{flag:false,result:false,called:0}` and opt-in `{flag:true,result:true,dirCreated:true}` with no default directory created.

## Authentication reuse
No new reusable session was introduced. Worker D confirmed the access spec has only one signed-in test and no reusable setup; existing safe reuse is already file-scoped where appropriate. Global storage state would authenticate unauthenticated journeys and requires a temp-file lifecycle not present here. Worker D also corrected Worker F's fixture note: browser fixtures and dashboard fixtures use different synthetic accounts, so their cookies cannot be shared. Dedicated auth-validation suites remain fresh. `e2e/support/auth.ts` was not changed.

## Fixed-wait inventory
Scope: affected R05 E2E specs (`audio-player`, `landing`, `r01-access-api`) and `e2e/support/*.ts`.

| Classification | Count | Evidence / disposition |
|---|---:|---|
| `REPLACEABLE_CONDITION` | 0 fixed delays | 13 existing `expect.poll` waits already use observable state; retained |
| `REQUIRED_TIMING_BEHAVIOR` | 4 | 2s/5s teardown race caps in audio-player; no normal-path delay; retained for WebKit/CoreAudio hangs |
| `MINIMUM_MEDIA_DURATION` | 2 | 0.55s clip / 10s poll bounds; retained; no fake timing |
| `RATE_LIMIT_WAIT` | 3 | `e2e/support/auth.ts` Retry-After cap (2–15s), `banners.ts`, `seed-dashboard-results.ts`; server clock cannot be faked; retained |
| `NEGATIVE_ASSERTION_WINDOW` | 0 | None in affected specs |
| `UNKNOWN` | 0 waits | Restricted `currentTime < 0.35` is a timing-sensitive assertion, not a wait; noted residual |

No fixed `waitForTimeout` or `sleep` exists in the three affected specs themselves. Historical R01 sleep candidates outside this affected selection remain under R01 REJ-007 and were not changed.

## Fixture setup changes
None. Global setup remains migration -> Lecturer bootstrap -> learning seed -> status reset -> browser fixtures -> dashboard results fixtures. Review found no narrow safe optimization within R05 scope; broader cache/session/statistics reuse requires full-suite validation and is deferred. No optional selection logic was added that could silently skip required setup.

## Browser matrix
| Target | Engine | Policy |
|---|---|---|
| Chromium Playwright project | Chromium | Always-available baseline; CI installs Chromium only |
| `firefox-desktop` | Firefox | Optional locally/CI unless installed; release requires binary plus `E2E_REQUIRE_CROSS_BROWSER=1` |
| `android-chrome` | Chromium | Pixel 7 emulation via baseline project |
| `webkit-desktop` | WebKit | Optional unless installed; release requires binary plus flag |
| `iphone-safari-webkit` | WebKit | Optional unless installed; release requires binary plus flag |
| `ipad-safari-webkit` | WebKit | Optional unless installed; release requires binary plus flag |

Missing binaries skip with an explicit reason by default; when `E2E_REQUIRE_CROSS_BROWSER=1`, missing binaries fail. No engine was removed. All three binaries were present locally and the targeted run used `E2E_REQUIRE_CROSS_BROWSER=1`.

## Structural before/after metrics
| Metric | Before | After | Basis |
|---|---:|---:|---|
| E2E spec files | 26 | 25 | `e2e/*.spec.ts`; `bundle-boundary.spec.ts` deleted |
| Browserless Playwright tests | 4 | 0 | Moved to standalone verifier |
| Standalone artifact checks | 0 | 8 | `test:artifacts` |
| Manual screenshot call sites | 7 unconditional | 7 gated/opt-in | Default generates 0 PNGs and no dir |
| Fixed waits in affected specs | 0 | 0 | Static inventory |
| Teardown/media/rate-limit waits | 4 / 2 / 3 | unchanged | Retained with rationale |
| E2E targeted cases | 25 (with bundle spec would be 29) | 25 selected | 24 grouped pass + 1 passing rerun |
| Fast-suite files/tests | 83 / 1,032 | 84 / 1,037 | Added artifact-boundary tests + WAV assertion |
| Authentication setup changes | n/a | 0 | No shared session introduced |
| Global fixture setup changes | n/a | 0 | Deferred |
| Application server startups during validation | n/a | 2 | One grouped E2E invocation + one isolated WebKit rerun |
| Production builds during validation | n/a | 1 | Fresh build; reused for artifact + E2E |

## Qualitative execution benefits
- Bundle boundary verification no longer needs Playwright, global setup, a server or a database, reducing moving parts and failure modes.
- Routine E2E runs avoid seven image encodes and screenshot-directory creation while keeping diagnostic artifacts.
- Missing cross-browser engines and skip reasons are visible; release verification can demand full engine coverage explicitly.
- Landing copy/model ownership is clearer in SSR unit tests while browser-only rendering guarantees remain in E2E.
- Standalone access E2E retains real server/auth boundary with stronger contract diagnostics.

## Measurement limitations
This was an implementation and targeted verification run, not a formal benchmark. Nominal removal of four Playwright test declarations, seven unconditional screenshots and browserless artifact checks cannot be converted into exact total-time savings without a matched R09 benchmark. The single fast-suite observation (Bun internal 7.32s, tool wall 7.65s) is not comparable to R04's historical 6.05s wall because the workload grew by five tests and environment conditions differed. Targeted E2E history had no matched R04 browser baseline. Future R09 should compare matched frozen selections with isolated browser/cache conditions and count screenshot/image encoding, fixture time and server startup separately.
