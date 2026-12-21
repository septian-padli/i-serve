# R07.1 — Isolation and Ownership

## Host-global ownership

The registry lives outside the repository at `~/.local/state/i-serve-test-env` by default, mode `0700`, with metadata/secrets/lease files `0600` and atomic writes. The slot is explicit (`t1` only in R07.1). The canonical worktree path is realpath-resolved and hashed; metadata must match the current worktree, slot and recomputed Compose project or all mutating commands fail closed. Foreign, malformed or missing metadata never triggers destructive recovery.

## Compose and Docker ownership

`compose.test-env.yaml` is a separate project template with explicit `name` via `TEST_ENV_COMPOSE_PROJECT`; empty/default/development project names are rejected. Services, volumes and network carry all five ownership labels (owner, slot, worktree hash, generation, environment ID). Expected containers are selected by Compose project + service labels and inspected without returning environment variables; volumes/network are checked by expected name, project label and complete ownership labels. Unexpected labels, missing labels, foreign project resources or failed inspection fail the ownership report. No fixed container names, no external network, no development volume reuse and no development credentials are used.

## Ports and endpoints

All published ports are passed as `127.0.0.1:<port>:<container-port>`. Allocation scans deterministic candidates inside 5600–5799, rejects the repository development set and probes local availability under the lifecycle lock. After startup, `verifyPublishedBindings` requires exactly the expected loopback mapping for every declared container port and rejects unexpected published container ports. Status and doctor show only loopback host:port strings, never credentials or full DB URLs.

## PostgreSQL

The PostgreSQL instance is dedicated to slot `t1`, with a dedicated volume (`<project>-pgdata-<gen8>`), generation-bound synthetic superuser/password, and template database `iserve_testenv_t1_test`. Readiness checks the actual loopback endpoint, current role, current database, `CREATEDB`/superuser capability and `pg_control_system().system_identifier`. The system identifier is stored in metadata and must match on reuse and before runner use, preventing accidental use of a different cluster. Runner invocations always create a unique `iserve_qa_<mode>_<stamp>_test` database, retain existing `assertIsolatedTestDatabase` and preflight checks, execute serially with `--parallel=1`, and drop only that invocation-owned database with `FORCE` fallback. The persistent PostgreSQL service is separate from disposable invocation data; no template cloning is introduced.

## Garage

Garage is lazy: ordinary PostgreSQL/mock-storage work never starts it. `up t1 --garage` starts the dedicated service and verifies admin `/v2/GetClusterHealth` and S3 `HeadBucket` with synthetic per-generation credentials. Identity requires matching slot/generation, a test-env bucket name containing slot, generation prefix and unique suffix, reserved/development port rejection and loopback endpoints. `storage-smoke` touches one random key under `test-env-smoke/<slot>/<generation>/<uuid>.txt`, verifies exact bytes on read, deletes only that key and requires NotFound. No bucket list/purge, development bucket/credential reuse or prefix-only isolation is used as the security boundary. Full real-storage test-suite routing remains out of scope for R07.1.

## Destructive operation guards

- `down` verifies lease, metadata/worktree/slot, safe Compose project, Docker availability, full ownership report and matching secrets before stopping owned containers; it preserves volumes by default and is idempotent.
- `reset` requires `--confirm` before any Docker work, verifies no active/stale lease, performs the same ownership checks, removes volumes only through the explicit owned Compose project, verifies no owned containers/volumes/network remain, then deletes metadata/secrets. It never calls Docker prune and never deletes development volumes.
- Active leases block `up`, `down`, `reset`, storage smoke and competing leases; `status`/`doctor` are read-only. Proven-stale leases are reported and safely cleared only under the lifecycle lock by a mutating command after process-death/start-mismatch proof.
- Failed readiness/startup marks metadata `degraded` and never marks ready; failed runner cleanup still attempts DB drop, SMTP close and lease release; a false lease release fails cleanup.

## Credentials and output hygiene

All PostgreSQL/Garage credentials are generated per generation with `crypto.randomBytes`, stored only in the 0600 secrets file and passed to Compose through process environment. Status, doctor, errors and logs redact all synthesized secret values before slicing output. Runner child environments scrub ambient DB, S3/Garage/AWS, SMTP, PostgreSQL and AI provider variables, pin `ASSET_STORAGE_DRIVER=mock` and offline AI modes, and use a closed-port loopback placeholder as the comparison `DATABASE_URL`; explicit `ISE_TEST_ENV` failures never fall back to development infrastructure.

## Preserved development boundary

Development Compose, `.env`, containers and volumes are not read or mutated by the test-env modules. All runtime validation used the unique `iserve-testenv-t1-*` project; final audit confirmed all five existing development containers remained healthy with unchanged identities and ports, no t1 resources/listeners/leases remained, and all run-created volumes were removed by guarded reset.
