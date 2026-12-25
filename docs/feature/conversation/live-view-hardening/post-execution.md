# Meet the Guest Live View Hardening — Post-Execution

Decision record: `ADR-120`. Completed on `dev` on 2026-12-25; not deployed at the time of writing.

## Delivered

- The live view shows only server transcript lines and no longer offers simulated speech against a real provider.
- Reconnect controller (`src/features/conversation/reconnect.ts`), browser heartbeat watchdog, and a gateway `1011` close after a retryable provider failure.
- Microphone retry, and corrected microphone-check copy that no longer promises simulated turns.
- Server fixes: resume refused after 15 idle minutes, evidence expiry refreshed during active sessions, late provider sessions closed. Each has a test that failed before the fix.

## Verification

- Type check, ESLint and Prettier on changed files pass.
- Targeted suites (realtime, conversation, reconnect, Student views, fast-suite inventory): 121 pass.
- Production build and 10 Meet the Guest, lifecycle and page-load Playwright journeys pass with mock AI, on a temporary PostgreSQL 18.3 container because slots `t1`/`t2` report a system identifier mismatch.
- After the server fixes: realtime and conversation suites pass, `test:fast` 1713 pass, ESLint has no errors, and the build plus the same 10 journeys pass.
- Not run: full regression, worker suite, live Gemini or Azure, physical devices, Safari, staging.

## Remaining

- Verify `REALTIME_PUBLIC_URL` on the staging server.
- A Student who never returns leaves the session `interrupted`; the incomplete-session policy is `OPEN`.
- A session left `active` by a gateway crash is not covered by the idle check and can reconnect without its swept history.
