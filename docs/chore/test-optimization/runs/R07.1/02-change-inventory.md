# R07.1 — Change Inventory

## Implementation files

| Path | Change | Purpose |
|---|---|---|
| `compose.test-env.yaml` | New | Dedicated test-only PostgreSQL/Garage Compose template with explicit project, labels, named volumes, dedicated network and loopback port variables. No fixed container names. |
| `scripts/test-env/types.ts` | New | Shared config, metadata, secrets, lease, lock, command result and error types plus ownership label constants. |
| `scripts/test-env/config.ts` | New | Canonical worktree identity, slot parsing (`t1` only), state root override, Compose project identity, development-port denylist, label construction and secret redaction. |
| `scripts/test-env/metadata.ts` | New | Metadata/secrets schema validation, canonical paths, 0700/0600 state writes, atomic writes, generation/secrets synthesis, metadata/config ownership check. |
| `scripts/test-env/ports.ts` | New | Loopback port probe, deterministic 5600–5799 allocator excluding development ports, injectable availability probe for pure tests. |
| `scripts/test-env/locking.ts` | New | Atomic mkdir lifecycle lock, process-start identity verification, atomic lease acquisition/release with token checks, stale-lease detection and conservative reclaim. |
| `scripts/test-env/ownership.ts` | New | Docker CLI wrappers, local image check, Compose project denylist, pure label/snapshot ownership validation, live container/volume/network ownership report. |
| `scripts/test-env/compose.ts` | New | Compose process environment, bounded process runner with secret redaction, local-image check, up/down, service status, health polling and published binding verification (including unexpected ports). |
| `scripts/test-env/postgres.ts` | New | Credentialed loopback URL construction, maintenance connection identity query (`system_identifier`, role privileges), bounded readiness polling and redacted errors. |
| `scripts/test-env/garage.ts` | New | Garage bucket/generation/slot identity checks, admin/S3 readiness polling, isolated synthetic put/get/delete/absence smoke. |
| `scripts/test-env/lifecycle.ts` | New | `up`, `status`, `doctor`, `down`, `reset`, `smokeStorage` and runner context lease; ownership and lease guards around mutations. |
| `scripts/test-env/cli.ts` | New | Agent-facing CLI parsing, output formatting and exit codes. |
| `scripts/test/test-env-runner.ts` | New | `ISE_TEST_ENV` selection, fail-closed slot resolution, runner context preparation and ambient service-environment scrubbing. |
| `tests/test-env/config-metadata.test.ts` | New | Config, metadata, malformed shapes, foreign Compose file, redaction. |
| `tests/test-env/config.test.ts` | New | Configuration and metadata validation basics. |
| `tests/test-env/garage.test.ts` | New | Garage identity, ports, bucket/generation checks. |
| `tests/test-env/lease.test.ts` | New | Lease acquisition, release tokens, stale handling, malformed lease. |
| `tests/test-env/lifecycle.test.ts` | New | Malformed metadata refusal, reset confirmation. |
| `tests/test-env/locking.test.ts` | New | Lifecycle lock mutual exclusion and release safety. |
| `tests/test-env/metadata.test.ts` | New | Metadata/secrets round-trip, permissions, foreign ownership. |
| `tests/test-env/ownership.test.ts` | New | Pure ownership label/snapshot evaluation and Compose project safety. |
| `tests/test-env/ports.test.ts` | New | Port allocation, development-port rejection, collisions, exhaustion. |
| `tests/test-env/regression-negative.test.ts` | New | Malformed lease fail-closed, stale lease blocking, double release, unsafe project, exhausted ports, unknown runner slot. |
| `tests/test-env/reset.test.ts` | New | Unconfirmed reset exits 2 before state creation. |
| `tests/test-env/runner.test.ts` | New | Opt-in selection, E2E rejection, ambient scrubbing, placeholder URL. |

## Modified tracked files

| Path | Change | Purpose |
|---|---|---|
| `package.json` | Modified | Added six `test:env:*` scripts; no dependency or lockfile change. |
| `scripts/test/run-suite.ts` | Modified | Added opt-in t1 path, fail-closed selection, lease release checks, setup interruption handling, own-signal-handler cleanup, ambient-scrubbed child environment; standalone path retained. |
| `scripts/test/fast-suite.ts` | Modified | Classified 12 infrastructure-free `tests/test-env/*.test.ts` files in the fast allowlist. |

## Documentation files

Created under `docs/chore/test-optimization/runs/R07.1/`: `01-report.md`, `02-change-inventory.md`, `03-environment-architecture.md`, `04-validation.md`, `05-resource-measurements.csv`, `06-isolation-and-ownership.md`, `07-independent-review.md`, `08-known-limitations.md`, `09-r07.2-proposal.md`.

Updated planning documents: `roadmap.md`, `state.md`, `decisions.md`, `baseline.md`, `coverage.md`.

## Explicitly unchanged / out of scope

- No application source or tests under `src/`; no production schema, migration SQL, contract or API implementation change.
- No `compose.yaml`, development environment file, lockfile, dependency version, CI workflow or Docker Desktop configuration change.
- No image pulls, builds, package installs, Docker prune/cache cleanup or development container mutation.
- No t2/t3, template database cloning, shared persistent application database, app/realtime standby, build cache, Playwright integration, global scheduler or 24-worker execution.
- Ignored runtime artifacts and owner review ZIPs are not committed.

## Rollback

Stop/remove the owned slot with `bun run test:env:down t1`; remove owned volumes only with explicit `bun run test:env:reset t1 --confirm`. Revert the three implementation commits (`ef03658`, `3eceb91`, `81959c3`) and the documentation commit if needed. No production data migration is required. The development stack and its volumes are untouched.
