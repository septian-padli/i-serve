# R07.0 — Recommended Architecture

**Status:** PROPOSED — Architecture C (hybrid), pending owner acceptance and independent review disposition. No infrastructure is implemented by R07.0.

## Recommendation summary

Target **two standby testing environment slots** (`t1`, `t2`) on the existing host, with **an optional third slot on demand** (`t3`) only after resource admission and owner approval. **Sequencing is gated:** start with `t1` only (R07.1). `t2` is conditional on measured F1 capacity, High-risk remediation and owner approval; independent review did not approve two always-on envs or two concurrent E2E lanes yet. Each environment owns its infrastructure identity and isolation boundaries, while expensive immutable build work can be built once per canonical worktree and copied safely after relocation proof.

```mermaid
flowchart TB
  subgraph Host["MacBook Pro M1 Pro 16 GB"]
    Dev["Developer stack (untouched):<br/>dev PG 5434, dev Garage 3900/3903"]
    subgraph T1["Standby environment t1 (exclusive lease)"]
      PN1["PostgreSQL t1<br/>unique port/volume"]
      GN1["Garage t1<br/>unique port/bucket/key"]
      AR1["App + realtime t1<br/>lazy, unique ports"]
      DB1["Disposable test DBs<br/>per invocation/worker"]
      PN1 --> DB1
      AR1 -. same invocation DB identity .-> DB1
    end
    subgraph T2["Standby environment t2 (exclusive lease)"]
      PN2["PostgreSQL t2"]
      GN2["Garage t2"]
      AR2["App + realtime t2"]
      DB2["Disposable test DBs"]
      PN2 --> DB2
      AR2 -. same invocation DB identity .-> DB2
    end
    BuildCache["Immutable verified build cache<br/>content hash + manifest"]
    BuildCache -->|copy per env| AR1
    BuildCache -->|copy per env| AR2
    Global["Host-global lease registry<br/>+ 24-permit admission semaphore"]
    Global --> T1
    Global --> T2
  end
```

## Resource classification

| Resource | Class | Decision |
|---|---|---|
| Docker images/runtime, host package cache | Persistent and shared | Reuse installed images/binaries; no container changes in R07.0. Never prune dev volumes. |
| PostgreSQL instance + volume | Persistent and isolated per environment | One dedicated instance per env slot; unique project/volume/port/role; never shared with dev. |
| Garage instance + volume | Persistent and isolated per environment | One dedicated instance per env slot; unique port/volume/bucket/access key/secret; native `--single-node --default-bucket`. |
| Environment metadata, lease, ownership labels | Persistent and shared registry, host-global | One host-wide registry so concurrent OMP sessions/worktrees cannot own the same slot or exceed limits. |
| Immutable production build snapshot | Persistent shared cache keyed by content hash, scoped to canonical worktree | Verify manifest and absolute-path relocation before use; copy into per-env runtime artifact directory. Never share mutable `.next` while servers run. Keep build snapshot alive until last env using it stops. |
| Test database | Disposable per invocation (and per worker/file where safe) | `CREATE DATABASE` on env PG, run, drop with `FORCE`; optional template clone only after validation. |
| SMTP stub | Disposable per invocation | Current process-local loopback stub with ownership marker; no shared inbox. |
| Next.js app + realtime process pair | Dedicated per environment, lazily started, disposable per E2E/standby lease | Spawn against the same invocation DB identity and verified artifact; stop on release/crash cleanup. Optional warm reuse is a later validated optimization. |
| `tests/garage` containers | Disposable per test file | Already self-provisioned; cap/serialize under global admission. |
| Real Garage bucket/objects | Persistent isolated per environment, explicit tests only | Normal unit/integration/E2E pin mock storage; no ambient `s3` routing. |
| Environment lease (E2E, DDL, conflicting suite) | Exclusive during execution | One owner per environment at a time; busy env refuses/fails closed rather than sharing. |
| Third environment slot | Lazily started, on demand | Never always-on; requires admission and cleanup of host resources. |
| Build artifact | Rebuilt only after relevant input changes | Content hash covers tracked/staged/unstaged/untracked/deleted build inputs, lockfile, configs, build env fingerprint and tool versions. |

## Database isolation strategy

1. Each env owns a dedicated PostgreSQL instance (B2 outer). Do not share dev PG or another env's PG. Unique DB role/password per env; unique Garage access key/secret, admin token, RPC secret and SMTP credentials too; mode `0600` files, never inherit ambient secrets.
2. Keep the current B3 lifecycle: one disposable database per invocation (`iserve_qa_<env>_<mode>_<stamp>_test` / `iserve_e2e_<env>_<stamp>_test`) created by the runner and dropped `WITH (FORCE)` only after ownership validation.
3. Run each concurrent Bun worker in its own OS process with its own database. Never switch `DATABASE_URL` in a process after the auth pool exists (`src/infrastructure/auth/database.ts:10-15`; `src/infrastructure/database/client.ts:21-29`).
4. An E2E app/realtime process receives the same `E2E_DATABASE_URL` as the runner/global setup. Do not reuse an existing app server across a different DB identity: remove `reuseExistingServer` behavior for managed envs, write a per-invocation DB run-token row and expose its hash on health, and assert it in global setup before seeding. `E2E_BASE_URL` is refused without that proof.
5. Protect templates with exact-name denylist and never target them with reset/drop/migrate paths. If templates are introduced (B4), they must carry a migration/schema fingerprint and be rebuilt on mismatch; clone only pays off when tests can skip destructive reset on a pristine clone.
6. DDL/historical migration, multi-process and schema-destructive suites always get a completely isolated database and exclusive env/lane authority.
7. Size `max_connections` and per-env DB worker caps from measured connection counts before R08; default 100 connections is risky at high concurrency (Bun SQL pool default 10; auth pool/pg-boss spikes).

## Garage and object storage strategy

1. Per-env Garage container and unique bucket/keys/ports/volumes (C1). Unique bucket name is required: matching bucket names make a mispointed endpoint look healthy under `HeadBucket`.
2. Default all fast/unit/integration/E2E suites to `ASSET_STORAGE_DRIVER=mock`; explicitly opt in only for `tests/garage` and seed/storage workflows (C4). This removes ambient dev `.env` `s3` leakage from `run-suite.ts`.
3. Real-storage tests reserve exclusive env lease and use unique containers/buckets; never run bucket-wide purge/backup prune against a shared or unverified bucket. Guards must verify endpoint+bucket ownership, not just DB name.
4. Keep mock storage map isolation as a process guarantee: one process per test file or namespace the map. Deduplicate the private key constant and assert preconditions in a future hardening run.

## Next.js and realtime strategy

1. **Build:** create production build in an isolated snapshot/worktree (D4 pattern already used by R05 benchmark) keyed by content hash **and canonical worktree path**. Add `NEXT_DIST_DIR` support to `next.config.ts` and `verify-artifacts.ts`; validate embedded `appDir`/`turbopack.root` paths and add a relocation smoke test before claiming "build once, copy". Publish an immutable artifact with a manifest (HEAD, dirty flag, all build inputs including public/generated files and `.env*` content fingerprints, tool versions).
2. **Runtime:** copy artifact into per-env runtime directory (or per-env `distDir` after implementation); never share a mutable `.next` across running servers. Disable `reuseExistingServer`. Verify manifest and relocated paths before every start; refuse or replace stale server. Atomic replacement uses blue/green on a new port with lease update, or explicit measured downtime; never two servers on one dist dir/port.
3. **Freshness:** HEAD alone is insufficient. Dirty-tree hash includes tracked/staged/unstaged/untracked/deleted files, lockfile, configs, all build-affecting env `*.env*` content and Bun/Next versions. Exclude generated `.next`, `node_modules`, `test-results`, `playwright-report`, `.tmp`; hash without logging values.
4. **App server:** one production `next start` process per env, unique loopback port, environment-specific `BETTER_AUTH_URL`, unique `BETTER_AUTH_COOKIE_PREFIX`, realtime URL and origins. Start lazily for E2E/standby lease, stop on release/crash cleanup. No dev server for standby. `NEXT_PUBLIC_*` is absent in `src/`; runtime env is parsed per call, but process env is fixed at spawn.
5. **Realtime:** one Bun realtime process per env bound to its own port/origin, started/stopped with app context; queue dispatch disabled unless explicit. Do not share realtime across envs; session state is process-local and cross-instance behavior is not verified.
6. **Artifacts:** per-env evidence dir, Playwright `outputDir`, report dir, fixtures path (`E2E_FIXTURES_PATH`), screenshot dirs; no shared fixture JSON or `.tmp/iserve-evidence`.

## Realtime and Playwright execution model

- E2E stays serial (`workers: 1`, `fullyParallel: false`) per environment initially. **One E2E lane only** until F1 measurements and High-risk fixes; two envs may run one serial E2E lane each only after that gate, with distinct ports, DBs, output dirs and env leases.
- Browser parallel-safe category has no confirmed members; keep `BROWSER_SERIAL` exclusive. Validate rate-limit/account/content hazards before raising workers.
- Keep standalone `test:unit`, `test:integration`, `test:e2e`, `test:fast` behavior unchanged by default. Standby mode is opt-in and fail-closed.

## Application freshness strategy

For clean and dirty trees: compute content-hash build key from working tree content, not mtime or HEAD alone; store manifest inside artifact; verify at server start; mark server record with build key/PID/port/start time; require restart on mismatch. Rebuild after any relevant source/config/dependency/lock/env build-input change. Never pass a test because a standby server runs old code.

## Environment lifecycle summary

Proposed commands (not implemented in R07.0): `bun run test:env:up`, `test:env:status`, `test:env:doctor`, `test:env:down`, `test:env:reset`. One host-global registry (0700) with **kernel `flock` lifetime lease**, owner worktree/session/PID/boot/heartbeat diagnostics/token, ownership labels on containers/volumes, host-global port allocator holding reservations until bind, loopback unique ports, unique credentials, readiness checks for PG/Garage/bucket/artifact/DB identity, fail-closed ambiguous ownership, stale recovery only for exact owned resources, explicit destructive reset. Full detail is in `07-environment-lifecycle.md`.

## Why this is the smallest sufficient architecture

It gives every environment isolated PostgreSQL, Garage, app and realtime authority; preserves developer environments; reuses expensive build work safely through immutable copies; and keeps disposable test state. It avoids shared infrastructure risk (B) and avoids duplicating full stacks/worktrees always-on (A), while staying within the host's realistic F1-now / F2-conditional budget. It also leaves a clear path to R08 weighted parallel admission and optional template clones without changing the isolation boundaries. All independent-review conditions in `10-independent-review.md` must be resolved or explicitly retained as blockers before claiming the next capability.
