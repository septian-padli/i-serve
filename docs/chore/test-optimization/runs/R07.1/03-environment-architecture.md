# R07.1 — Environment Architecture

## Boundaries

Slot `t1` is a dedicated, test-only environment for the current canonical worktree. The default host-global state root is `~/.local/state/i-serve-test-env`; tests and tooling can point to an isolated temporary root through `ISE_TEST_ENV_STATE_ROOT`. The canonical worktree is resolved with `realpath`, hashed with SHA-256, and embedded in the Compose project name (`iserve-testenv-t1-<first 8 hex>`). The state directory is created with mode `0700`; metadata, secrets and lease files use `0600`.

The registry is intentionally host-global for this single-slot increment: one shared `metadata.json`, `secrets.json`, `leases/t1.json` and `locks/t1.lock` under the state root. A second worktree or slot cannot overwrite or take over an existing foreign registry; metadata mismatch fails closed. Multi-slot storage is a later R07.3 concern, not an R07.1 promise.

## Resources

| Resource | Identity / protection |
|---|---|
| Compose project | Explicit `-p iserve-testenv-t1-<worktree8>`; empty/default/development names rejected; no fixed container names. |
| Network | Explicit dedicated network `<project>-net`, labeled. |
| PostgreSQL | `postgres:18.3-trixie`, `127.0.0.1:<ports.postgres>:5432`, dedicated volume `<project>-pgdata-<gen8>`, healthcheck `pg_isready`. |
| Garage | `dxflrs/garage:v2.6.0`, lazy service, `127.0.0.1:<ports.garageS3>:3900` and `127.0.0.1:<ports.garageAdmin>:3903`, dedicated meta/data volumes, existing `deploy/local/garage.toml` mount, `server --single-node --default-bucket`. |
| Labels | `com.iserve.test-env.owner=1`, plus slot, worktree hash, generation and environment ID on services, volumes and network. |
| Ports | Deterministic loopback allocation inside 5600–5799; development ports (3000/3001/3003/3100/3101/3900/3903/3910/3913/5432/5433/5434/5533/5534) rejected; actual Docker bindings verified after startup. |
| Images | Checked locally before `up`; Compose runs `--pull never`; missing images fail with an actionable error and no pull. |

## Metadata and credentials

Metadata contains slot, environment ID, generation, canonical worktree path/hash, Compose project/file, status (`starting|ready|stopped|degraded`), ports, volume/network names, Garage enablement/bucket identity and PostgreSQL cluster system identifier. It contains no passwords or tokens.

Secrets are generated per generation with `crypto.randomBytes`: unique PostgreSQL role/password, template database `iserve_testenv_t1_test`, Garage RPC secret, admin token, S3 access/secret key and bucket name `iserve-testenv-t1-<worktree8>-<gen8>-assets`. Status/doctor/CLI output never prints secret values or credential-bearing URLs; command failures redact all synthesized secrets before truncation.

## Lifecycle

1. **`up t1`**: acquires lifecycle lock, refuses active leases, validates metadata, refuses foreign/malformed state, ensures Docker and local images. On first use it allocates free loopback ports, writes `starting` metadata and secrets, starts only PostgreSQL, waits for health, verifies published bindings and PostgreSQL cluster/system identity, then writes `ready`. Repeated `up` reuses the same generation, containers and volumes and only performs idempotent checks. `up t1 --garage` additionally starts Garage, verifies health/bindings/admin health and S3 bucket identity, and persists Garage enablement, bucket and generation parity.
2. **`status t1`**: read-only inspection of registry, lease, endpoints, services and ownership issues; never creates or repairs state.
3. **`doctor t1`**: read-only ownership, label, project, port, binding, health, secrets-parity, PostgreSQL identity and Garage identity checks; absent/stopped/degraded/malformed/foreign states are non-zero and actionable.
4. **`down t1`**: verifies lease/ownership and stops/removes only owned containers and network; retains metadata, secrets and all owned volumes; safe/no-op when already stopped.
5. **`reset t1 --confirm`**: refuses without confirmation before Docker work, refuses active/stale leases, verifies ownership/project/ports, runs owned Compose `down --volumes`, verifies no owned containers/volumes/network remain, then deletes metadata and secrets. No Docker prune and no development project deletion.
6. **`storage-smoke t1`**: requires a ready, owned, Garage-enabled environment; writes one random `test-env-smoke/<slot>/<generation>/<uuid>.txt` object, reads exact bytes, deletes it and requires NotFound. It never lists or purges the bucket.
7. **Runner opt-in**: `ISE_TEST_ENV=t1` is accepted only for `unit`/`integration`, acquires a lease under the lifecycle lock, verifies ownership/bindings/PostgreSQL identity, scrubs ambient `DATABASE_URL`, storage, SMTP and provider credentials, pins mock storage and offline AI, creates a unique disposable database on the t1 PostgreSQL instance, runs the existing serial suite, drops the database with `FORCE` fallback, closes SMTP, and releases the lease in `finally`. Unknown slots, E2E and non-ready environments fail closed with no development fallback.

## Recovery and failure behavior

- Lifecycle lock uses atomic `mkdir` with an owner token and process start-time identity; stale locks are reclaimed only after process-death/start-mismatch proof and token verification.
- Leases use atomic `open(wx)` with owner token, PID and start-time. Active leases block `up`, `down`, `reset`, smoke and competing leases. Proven-stale leases are reported by `status`/`doctor` and cleared by the next mutating lifecycle command under the lifecycle lock; malformed or unverifiable records fail closed.
- A failed readiness/startup leaves `degraded` metadata and never marks the slot ready. A failed runner invocation still attempts disposable database cleanup, SMTP close and lease release; a failed lease release converts a successful run to exit 1.
- Signals during runner setup abort before spawning child tests; after spawn the child is signalled and cleanup still runs. Only the runner's own SIGINT/SIGTERM handlers are removed.
- Ambiguous ownership, missing images, occupied ports, missing secrets or foreign resources cause a safe refusal before mutation.

## Configuration surface

- `ISE_TEST_ENV=t1` — explicit runner opt-in; unset/empty preserves standalone behavior.
- `ISE_TEST_ENV_STATE_ROOT` — isolated state-root override for tests/tooling.
- `bun run test:env:up t1 --garage` — explicit lazy Garage activation.
- `bun run test:env:storage-smoke t1` — isolated synthetic object smoke.
- No new package dependencies; existing Bun/Node APIs, Docker CLI and existing AWS SDK are used.
