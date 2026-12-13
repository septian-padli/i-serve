# Infrastructure Startup and Service Reliability Hardening — Post-Execution

## Delivered

- `compose.yaml`, `deploy/staging/compose.yaml`: Garage runs `server --single-node --default-bucket` with `GARAGE_DEFAULT_*` interpolated from `S3_*`; healthcheck `garage health`; `start_period` added.
- `deploy/local/garage-bootstrap.sh`, `deploy/staging/garage-bootstrap.sh`, `deploy/staging/stack-up.sh`, `Makefile`: bootstrap is verification and recovery only; `make garage-verify` added; `garage-up` waits then verifies.
- `src/infrastructure/queue/boss.ts`, `scripts/runtime/start-realtime.ts`, `scripts/runtime/start-worker.ts`: `startQueueBoss()` serialised by a PostgreSQL session advisory lock, duplicate-tolerant queue registration, realtime registers lazily, dispatch promise resets on failure.
- `src/features/email-verification/mailer.ts`, `src/infrastructure/email/*`, `src/infrastructure/auth/http.ts`, `src/features/auth-ui/*`, `src/features/application/auth-page.tsx`: typed delivery failure, pre-library `503` gate, EN/ID unavailable copy, distinct resend state.
- `src/app/api/health/*`, `src/infrastructure/config/env.ts`, `.env.example`: capability readiness, internal capability report, `HEALTH_INTERNAL_TOKEN`, `ISERVE_REQUIRED_CAPABILITIES`.
- `playwright.config.ts`: complete but unreachable relay so E2E registration stays offline.
- Docs: `ADR-064`, `ARCHITECTURE.md` §9, `DEPLOYMENT.md` §4, `TEST_STRATEGY.md` §4/§7, `docs/contracts/README.md` API-03 note.

## Verification (executed)

| Check | Result |
|---|---|
| `bun run typecheck` | pass |
| `bun run lint`, `bun run format:check` | pass |
| `bun run contracts:verify` | pass (schemas 156, parity 368 cases, bundle and types unchanged) |
| `docker compose config -q` (root), staging with a dummy `APP_IMAGE` | pass |
| `bun test tests/garage tests/integration tests/infrastructure tests/health tests/auth` (qa DB) | pass except two `tests/auth/sign-in-methods-routes.test.ts` cases that time out only when the whole batch runs; they pass 13/13 in isolation and are unrelated to this change (no touched file) |
| Consumer suites (`activity`, `conversation`, `results`, `vocab-focus`) with `ASSET_STORAGE_DRIVER=mock` and no SMTP | pass |
| Local Garage and capability report | `HeadBucket` healthy with the configured key, `403` with a wrong key; report shows `storage: healthy`, `queue: disabled` / `healthy` with dispatch |
| Email gate | no SMTP → generic 503 contract tests pass |

## Open gates / limitations

- Per-recipient transport failure after sign-up commits still answers `200` with an unverified account, because the library runs the callback after commit; recovery is resend.
- `garage-bootstrap.sh` keeps its name because `.github/workflows/deploy.yml` (`EXTRA_DEPLOY_FILES`) still references it; only its content changed.
- Staging still needs complete SMTP values or registration answers `503` by design.
