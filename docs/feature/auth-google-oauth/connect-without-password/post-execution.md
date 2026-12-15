# Connect Google Without Password Confirmation — Post-Execution Record
> Version: 1.0 | Recorded: 2026-12-15 | Decision: [ADR-079](../../../DECISIONS.md) | Plan: [implementation-plan.md](implementation-plan.md)

## 1. Delivered Artifacts
| Area | Path |
| --- | --- |
| Decision | `docs/DECISIONS.md` `ADR-079`; `ADR-062` item 11 amended |
| Requirements and design | `docs/REQUIREMENTS.md` FR-106 traceability; `docs/DESIGN.md` §11.0 |
| Contracts | `docs/contracts/schemas/identity/GoogleLinkRequest.schema.json`, `docs/contracts/paths/account.yaml`, `docs/contracts/auth-managed.yaml`, regenerated bundle and API types |
| DTO and service | `src/contracts/dto/sign-in-methods.ts`, `src/features/sign-in-methods/service.ts`, link route |
| UI | `src/features/settings/sign-in-methods-card.tsx`, `src/features/settings/sign-in-methods-client.ts`, `src/features/settings/settings-copy.ts`, `src/components/patterns/google-mark.tsx` |
| Guided login | `src/features/application/auth-page.tsx` (sign-in required; link request sends `{}`) |
| Tests | `tests/auth/sign-in-methods-routes.test.ts`, `e2e/sign-in-methods.spec.ts`, `scripts/contracts/lib/parity-cases.ts` |

## 2. Behavior
- Signed-in `Connect Google` calls `POST /api/v1/account/sign-in-methods/google/link` with `{}` and opens the Google authorization URL directly. No password field or confirmation is requested.
- The Google row renders a Google-branded `Connect Google` button (shared `GoogleMark`) in place of the "Not connected" badge; the separate connect card below it is removed.
- Anonymous starts return `401 UNAUTHENTICATED`; untrusted origins return `403`; a legacy `password` field returns `422 VALIDATION_FAILED`.
- Google sign-in for an existing unlinked account still fails closed with `account_not_linked`; the guided flow still requires password sign-in first.
- Disconnect and initial password set keep fresh reauthentication.

## 3. Verification Executed
| Command / check | Result |
| --- | --- |
| `bun run contracts:bundle:write`, `bun run contracts:types:write`, `bun run contracts:verify` | PASS; 165 schemas, 96 paths, 117 operations, 386 parity cases, Redocly valid (10 pre-existing warnings) |
| `bun run contracts:test` | PASS; 473 tests, 1557 assertions |
| `bun test tests/auth/sign-in-methods-routes.test.ts` | PASS; 0 fail (route suite) |
| `bun run typecheck` | PASS |
| `bun run lint` | PASS |
| `bun run format:check` | PASS after formatting link route |
| Browser check on local dev (`/app/settings` as dev Student) | PASS; Google-branded Connect Google button in the Google row with SVG mark, no "Not connected" text, no separate connect card or password field; screenshot reviewed |

E2E spec was updated but not executed against the isolated E2E database in this session. Live Google consent-screen behaviour remains unverified.
