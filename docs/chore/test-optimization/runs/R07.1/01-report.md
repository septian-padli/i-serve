# R07.1 — Dedicated Testing Environment Foundation

**Status:** READY FOR REVIEW — R07.1
**Run:** R07.1 (R07.2+ not started)
**Branch:** `test-optimize`
**Starting HEAD:** `3a37f55e5f5f62e69b10f1170921eccb444478c41dfb03965097954d14e5c2ba`
**Implementation commits:**
- `81959c330fcccf5a5bfc14785b55afa7b6a13e933697a041ec3bbb1e982f2a2c` — lifecycle foundation
- `3eceb91b5cac657a7f57ccc965dccaa0d02213249222d7ec768b4ddc816352a8` — runner integration
- `ef03658be1676df7ee2650e9daa17a53827b345a727a86e286374a1cc1a10343` — regression coverage and fast-suite classification

## Outcome

Implemented the approved Architecture C first increment: dedicated slot `t1` with reusable PostgreSQL, lazy dedicated Garage, host-global ownership and locking, guarded lifecycle commands, opt-in non-E2E runner routing, disposable per-invocation databases, mock storage by default, and synthetic object smoke coverage. No production application behavior, schema, migration, dependency, CI, development Compose, environment file or development infrastructure changed. R07.1 is not owner-accepted; R07.2+ remain unauthorized.

## Public commands

```bash
bun run test:env:up t1
bun run test:env:up t1 --garage
bun run test:env:status t1
bun run test:env:doctor t1
bun run test:env:down t1
bun run test:env:reset t1 --confirm
bun run test:env:storage-smoke t1
ISE_TEST_ENV=t1 bun run test:unit -- tests/database/guard.test.ts
```

Exit codes: `0` success; `1` operational/refusal/doctor-not-ok/status-absent; `2` usage, unsupported slot or missing `--confirm`.

## Models and workers

Main model: `9router/opg/deepseek-v4.1-flash`. All delegated sessions used the session-configured task model resolving to `9router/opg/subq-savant-1.4-free` (recorded `:high` effort where the task runtime reported it); no persistent model configuration changed. Six implementation workers A–F ran in the first wave (peak concurrency 6). Review role H completed lifecycle/recovery review. Reviewer-role G spawn attempts failed at the provider runtime; read-only safety review was completed through existing worker sessions (Worker C final safety verdict `APPROVE`, Worker F independent negative-test review notes), with static review corrections applied before final live regression. Detailed verdicts and reviewer caveats are recorded in [`07-independent-review.md`](07-independent-review.md).

## Actual runtime result

The first t1 generation was created, reused and inspected; a validation helper mistake then invoked the guarded reset path against run-created t1 (no developer resources were affected). A complete second generation was created and validated end to end, followed by a final post-review live regression generation. Final state is **stopped/absent** with no t1 container, volume, network, listener, lease, metadata or secret file left behind.

Key measured evidence:

| Check | Result |
|---|---|
| Cold `up t1` PostgreSQL | 7.112 s first generation; 7.222 s final regression |
| Warm idempotent `up t1` | 1.446 s; same container ID and volume; no restart |
| Lazy Garage start (`up t1 --garage`) | 8.856 s; loopback ports 5601/5602; bucket identity verified |
| Banner group under `ISE_TEST_ENV=t1` | 11 pass / 0 fail in 3.102 s; disposable DB dropped |
| Small DB invocations | 14 pass in 0.857 s; 4 pass / migrations in 1.898 s; distinct disposable DBs |
| Failed invocation cleanup | exit 1 in 1.314 s; disposable DB and lease removed |
| Active lease contention | down/reset refused exit 1; competing lease refused; lease released |
| Stale lease recovery | status `stale`; doctor not-ok; next `up` cleared proven-stale lease and returned ready |
| Shutdown/reuse/reset | down 2.138 s; repeat down 0.377 s; restart reuse 7.454 s; reset 1.220 s |
| Static | typecheck pass, targeted ESLint 0 errors, Prettier pass, Compose config quiet pass, `git diff --check` pass |
| Pure tests | 68 pass / 0 fail across 12 files; targeted fast selection 18 pass |
| Developer services | All pre-existing development containers remained healthy and unchanged |

## Implementation summary

- Host-global state root `~/.local/state/i-serve-test-env` (0700; override `ISE_TEST_ENV_STATE_ROOT`); metadata/secrets 0600; atomic metadata writes; malformed/foreign metadata fails closed.
- Explicit Compose project `iserve-testenv-t1-<worktree8>`, owned labels on services/volumes/network, dedicated volumes, loopback-only ports inside 5600–5799 excluding development ports, local image verification without pulls.
- PostgreSQL readiness and cluster identity verified through `pg_control_system().system_identifier`; each runner invocation creates and drops its own `iserve_qa_<mode>_<stamp>_test` database; the persistent service database is `iserve_testenv_t1_test`.
- Garage is lazy (`--garage`), uses a unique per-generation bucket and synthetic credentials, and exposes `storage-smoke` for put/read/delete/absence verification only against its own random key.
- `down` preserves volumes and credentials; `reset --confirm` verifies ownership and removes only owned project resources; `down` after reset is a safe no-op.
- `ISE_TEST_ENV=t1` is fail-closed, non-E2E only, leases the environment, scrubs ambient DB/storage/SMTP/provider values, pins mock storage and offline AI, and leaves standalone commands unchanged.

## Reports

- [`02-change-inventory.md`](02-change-inventory.md)
- [`03-environment-architecture.md`](03-environment-architecture.md)
- [`04-validation.md`](04-validation.md)
- [`05-resource-measurements.csv`](05-resource-measurements.csv)
- [`06-isolation-and-ownership.md`](06-isolation-and-ownership.md)
- [`07-independent-review.md`](07-independent-review.md)
- [`08-known-limitations.md`](08-known-limitations.md)
- [`09-r07.2-proposal.md`](09-r07.2-proposal.md)
