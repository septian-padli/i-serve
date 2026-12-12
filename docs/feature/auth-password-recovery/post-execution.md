# Password Recovery — Post-Execution (Documentation and Contracts)

Status: implemented and documented; live delivery, shared limiting and the
browser gate remain OPEN.

## 1. Delivered artifacts

- `src/infrastructure/auth/index.ts`: native email/password reset enabled with a
  30-minute token expiry, session revocation on reset and a `sendResetPassword`
  hook that delegates to the recovery mailer; per-path limits added for
  `/request-password-reset` (5 per 60 seconds) and `/reset-password` (10 per 60
  seconds).
- `src/infrastructure/auth/http.ts`: both native reset paths allowlisted behind
  the existing 64 KiB transport cap; `POST /request-password-reset` consults the
  per-address cooldown and returns the generic `200` without calling the library
  when suppressed.
- `src/infrastructure/auth/cooldown.ts`: bounded in-memory cooldown keyed by
  normalized email, with a test reset helper.
- `src/features/password-recovery/mailer.ts`: build of the same-origin reset URL,
  locale-aware delivery through the shared `Mailer`, and failure handling that
  logs only the user ID.
- `src/features/password-recovery/email-template.ts`: bilingual English-first,
  Indonesian-second branded email with the 30-minute expiry and security notice,
  reusing `src/infrastructure/email/template.ts` and `EMAIL_THEME`.
- `src/features/auth-ui` and the `(public)` pages: forgot-password and
  reset-password forms now submit real requests, render cooldown and invalid-link
  states, and localize every message.
- `docs/contracts/auth-managed.yaml`: the recovery rows name the native
  `requestPasswordReset` / `resetPassword` clients and record generic responses,
  the per-address cooldown, native per-path limits, the 30-minute single-use
  token, session revocation and the no-secrets-in-logs rule.
- `docs/DECISIONS.md`: `ADR-053` records the lifecycle decision and its
  limitations. `docs/REQUIREMENTS.md` adds the `FR-106` traceability paragraph.
  `docs/ARCHITECTURE.md` §6 and `docs/TEST_STRATEGY.md` §4 describe the
  implemented foundation and the recovery test matrix.

## 2. Key technical decisions (ADR-053)

1. Native Better Auth endpoints rather than custom routes or a second auth path.
2. Generic recovery responses for known and unknown addresses, plus a bounded,
   early per-address cooldown that suppresses library invocation and mail.
3. A 30-minute, exactly-once verification row; no custom reset table.
4. Session revocation on reset, no automatic sign-in, no account reactivation and
   no role/status/profile mutation.
5. Brevo delivery through the shared `Mailer`, scheduled off the response path
   so SMTP latency is not an enumeration oracle; delivery errors are swallowed
   for the public response and logged with the user ID only.
6. No password, token, reset URL or email body in logs; the link is same-origin
   and no redirect parameter is trusted.

## 3. Verification evidence

| Check                                                        | Result                                                                                                                                                 |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `bun run contracts:verify`                                   | Pass: contract checks, fixtures, parity, generated types and Redocly lint completed; Redocly reported 13 pre-existing `no-unused-components` warnings. |
| `bunx prettier --check` on the changed source and test scope | Pass: all matched files use Prettier code style.                                                                                                       |
| `bunx eslint` on the changed source and test scope           | Pass: 0 errors, 0 warnings.                                                                                                                            |
| `bun run typecheck`                                          | Pass: `tsc --noEmit` reported no errors.                                                                                                               |
| `bun test tests/auth/password-recovery-*.test.ts`            | Pass: 26 tests, 0 failures, 169 assertions across four files.                                                                                          |
| `bun test tests/auth`                                        | Pass: 139 tests, 0 failures, 919 assertions across thirteen files.                                                                                     |
| Playwright recovery E2E                                      | Written (`e2e/password-recovery.spec.ts`); not run here — the release/browser gate owns the run.                                                       |
| Live Brevo delivery                                          | Not verified; tests substitute a fake `Mailer`.                                                                                                        |

## 4. Remaining gates

- Live Brevo delivery, SPF/DKIM/DMARC and relay credential rotation.
- Shared cooldown/limiter state or a trusted ingress before multi-instance
  deployment; both current limits are per process.
- Playwright recovery scenarios are run by the release/browser gate, not by this
  change.
- Google OAuth, account linking and verification policy remain OPEN under `O-09`;
  `requireEmailVerification` stays `false`.

## 5. Security properties

- No account enumeration: identical body and status for known, unknown,
  inactive and cooldown-suppressed addresses; the suppressed response adds an
  explicit `cache-control: no-store`.
- Single-use, 30-minute tokens stored as managed `verifications` rows; a replay or
  expired token cannot change a credential.
- Password reset deletes every session for the user, so stolen sessions do not
  survive recovery.
- Recovery delivery is non-blocking, so known and unknown addresses are not
  separated by SMTP latency.
- Inactive accounts stay inactive; recovery never changes role, status or profile
  data.
- No secret material in logs, responses or fixtures; the reset link is
  same-origin only, so no open redirect is introduced.
