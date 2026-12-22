# R07.2 — Database and Realtime Identity

## Database

Lease/ownership/stale-run recovery inherit R07.1.1. Each managed run creates one `iserve_e2e_*_test`, runs migrations before direct seeds, runs direct seeds before Playwright HTTP fixtures, and bootstraps exactly one synthetic Lecturer with run-unique credentials. No credential or DB URL is logged. Drop occurs only after child exit and managed port closure; failures retain lease and record.

## Application identity (before fixture seeding)

Managed global setup checks `current_database()` against `E2E_DATABASE_URL`, verifies the run-unique Lecturer exists exactly once, signs in via `/api/auth/sign-in/email`, and asserts the session cookie uses the run-unique `BETTER_AUTH_COOKIE_PREFIX`. A stale/developer server on another DB lacks the run-unique Lecturer and fails.

## Realtime identity (before browser/dashboard fixture seeding)

After app identity, global setup obtains the fixture Student session once (no duplicate sign-in rate-limit hit), asserts its cookie prefix, creates a live conversation session through the app, and performs an authenticated WebSocket upgrade to the managed realtime port with the same Origin, cookie and `iserve.conversation.v1` subprotocol. The gateway accepts only after session/profile auth and conversation-row lookup in its configured DB; non-101 rejects setup. The probe runs before browser/dashboard fixture seeding (only the minimal fixture Student/session prerequisite is created first). Current gateway upgrade auth uses session cookie + DB role/session lookup; it does not consume a separate ticket in upgrade-auth, so the probe exercises the actual production auth path. Realtime runs loopback, managed port, app origin, queue dispatch disabled, no worker.
