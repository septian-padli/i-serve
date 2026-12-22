# R07.0 — Proposed Environment Lifecycle

**Status:** Design only. No script, command, container, port or state directory was created in R07.0.

## Conceptual command surface

Names follow existing `bun run test:*` conventions; final names remain owner-reviewable.

| Command | Purpose | Default safety behavior |
|---|---|---|
| `bun run test:env:up [slot]` | Create/start one environment slot's owned PG/Garage/identity/metadata; idempotent; optionally announce readiness. | Uses fixed slots `t1`, `t2`; optional `t3` only with explicit `--on-demand`/owner gate. Refuses to touch unowned resources or dev ports. |
| `bun run test:env:status [slot]` | Show slot state, owner, lease, ports, build key, DB/Garage identity, readiness, health. | Read-only; sanitized output; never prints secrets. |
| `bun run test:env:doctor [slot]` | Verify ownership labels, loopback ports, PG/Garage readiness, bucket identity, artifact manifest, DB identity, stale leases, resource pressure. | Exit non-zero on any mismatch; fail-closed. |
| `bun run test:env:down [slot]` | Stop/remove only resources whose ownership matches the current owner/lease. | Refuses if active lease belongs to another session; never broad-prunes. Explicit volume removal only with owner token/flag. |
| `bun run test:env:reset <slot>` | Destructive reset of that environment's disposable DB/state/storage under ownership proof. | Requires exact slot + `--confirm`; refuses active foreign lease, dev resources, ambiguous ownership, or non-loopback endpoint. |
| (future) `test:env:run` / suite opt-in `--env` | Acquire lease, verify freshness/DB identity, run selected tests with child worker caps, release. | Not part of R07.1 beyond minimal unit/integration routing if approved. |

## Identity and ownership metadata

Host-global state root (proposed): `${XDG_STATE_HOME:-$HOME/.local/state}/i-serve/test-env` (overridable by env var), mode `0700`. One host-global registry/lock root is required because port/semaphore coordination cannot be per-worktree; per-worktree metadata lives under it keyed by canonical worktree path. Values and tokens are generated with restrictive permissions; secret material is never printed or committed.

| Field | Meaning / check |
|---|---|
| `slot` | `t1` / `t2` / on-demand `t3`; unique host-wide. |
| `envId` | Stable `iserve-test-<slot>` prefix for compose project, container labels, volumes, DB names, bucket names. |
| `worktree` | Canonical real path of owning worktree; compared on every mutating command. |
| `ownerPid`, `ownerStartTime`, `sessionId` | Process identity includes boot/session id; PID reuse alone cannot prove ownership. |
| `bootId` | Host boot identity; stale after reboot. |
| `leaseToken` | Random token stored in metadata and passed to children; required for release/reset; stored with restrictive permissions. Kernel `flock` held on lease file for env lifetime; heartbeat is diagnostics only. |
| `leaseMode` | `exclusive` (E2E/DDL/conflicting) or `idle/standby`; shared test work uses lane DB on the leased env. |
| `heartbeatAt` | Periodic liveness timestamp; stale after TTL. |
| `ports` | `pg`, `garageS3`, `garageAdmin`, `app`, `realtime`; all loopback; verified free and outside dev ranges. |
| `composeProject`, `containerLabels` | `iserve-test-<slot>` plus ownership labels (`i-serve.test-env`, slot, worktree hash, generation). |
| `dbUrlRef` / `garageEndpointRef` | References to secret/config sources, never plaintext secrets in status output. |
| `buildKey`, `artifactDir`, `manifestHash` | Current verified build identity and per-env artifact path. |
| `state` | `stopped | starting | ready | busy | stopping | error`; transitions guarded atomically. |
| `generation` | Monotonic generation for resource ownership/restart; old metadata cannot stop new generation. |

## Startup, lease and recovery behavior

```mermaid
stateDiagram-v2
  [*] --> stopped
  stopped --> starting: up (atomic slot lock acquired)
  starting --> ready: ownership + PG/Garage readiness + identity verified
  starting --> error: mismatch/unowned port/timeout
  ready --> busy: acquire exclusive lease (token, heartbeat)
  busy --> ready: release lease; cleanup disposable DB/processes
  busy --> error: crash/stale heartbeat
  ready --> stopping: down (matching owner/lease token)
  error --> ready: doctor + explicit recovery of owned resources
  error --> stopping: down (matching ownership labels only)
  stopping --> stopped
```

- **Idempotent startup:** `up` either returns already-ready status for the same owner/generation or repairs only owned resources. Unknown/partial resources cause a fail-closed error. Unique DB role/password, Garage access key/secret, admin token, RPC secret and SMTP credentials are generated per env (`0600`), never inherited from ambient env.
- **Atomic reservation:** use an OS file lock / lock directory on the host-global registry plus atomic metadata write+rename. Slot ownership and lease acquisition are serialized; no check-then-act race between two sessions. Port allocation runs under the same host-global lock and holds the reservation until the server binds; Docker may use random host ports read back via `docker port`, with `EADDRINUSE` retry.
- **Lease acquisition:** verify slot state `ready`, owner/worktree permission, resource readiness and freshness; mint token; hold exclusive **`flock` on the env lease file for the environment lifetime** (kernel releases it on crash); write lease/heartbeat for diagnostics; transition to `busy`. Busy behavior: fail fast with clear "busy by worktree/session" or bounded wait when explicitly requested; never steal a live lease. Stop/reset/janitor must acquire the kernel lock first.
- **Code freshness verification:** before starting/using an environment, verify build manifest content hash from current working tree inputs; if changed, rebuild in isolated snapshot (once) and atomically replace per-env artifact/runtime processes. Never serve stale code. If verification cannot complete, fail closed.
- **Database identity verification:** every suite/app/realtime process tree receives one immutable DB URL at spawn. Manager records DB name/role/server identity; no reuse across DB names or recreated databases. `E2E_BASE_URL` in managed mode is refused unless explicit identity proof is added in a future run.
- **Storage identity verification:** verify endpoint, unique bucket name and ownership via a manager marker/`HeadBucket`+identity check—not `HeadBucket` alone. Unit/integration/E2E pin mock storage unless explicit real-storage opt-in.
- **Artifact output isolation:** per-env `.tmp/iserve-evidence`, Playwright `outputDir`, screenshot/report paths and test-results directory; merge/report collection is outside concurrent writers.
- **Crash/stale recovery:** flock release plus heartbeat expiry or bootId/pid/start-time mismatch identifies a stale lease. Reclaim only processes/containers/volumes/DB names with exact env ownership labels/prefix and matching generation. App/realtime spawn in a dedicated process group; before signalling, verify executable, cwd, start time and token; on mismatch fail closed and report orphan instead of killing. Never kill arbitrary processes on a port. If proof is incomplete, report "requires manual recovery" and leave resources untouched.
- **Graceful shutdown:** signal owned process tree, wait bounded grace, stop containers with compose project labels, remove disposable DBs (FORCE only for expected names), remove runtime artifact/pids, retain volumes unless explicit remove. Handle SIGINT/SIGTERM/EXIT; errors during one cleanup step still attempt remaining owned cleanup and report.
- **Explicit destructive reset:** requires exact slot, current owner/lease token, kernel lock, confirmation flag, and `doctor` ownership proof; reject active foreign lease, dev/non-loopback endpoints, template names, and any unlabeled resource. Reset clears env disposable DBs/storage/bucket/content and rebuilds template/marker. Explicit compose project and ownership labels are mandatory; reject empty/default project before any `down -v`.
- **Development environment exclusion:** hard denylist for known dev compose projects (`iserve-foundation`, `iserve-ui-refinement`, etc. discovered by owner labels/paths), dev ports (5434, 5433, 3900, 3903, 5533, 5534, 3910, 3913), and any resource not bearing env ownership labels. Test slots use a dedicated port range (proposal: 5600–5799 loopback) allocated under the host-global lock and held until bind. Never touch containers started outside manager.
- **Cross-worktree / multi-OMP protection:** slot cannot be stopped/reset by a different canonical worktree or lease token. Status is readable; mutations fail closed. Two OMP sessions requesting same slot get first-owner wins and busy/refusal for the other. Cross-worktree environments use different slots, not alternate names overlapping ports/volumes.
- **Resource pressure handling:** before acquiring/starting, check swap free, memory pressure, Docker memory usage, load and disk free against provisional thresholds. Refuse new lease / shed optional third slot rather than risk host thrash; still allow cleanup/status/doctor under pressure. Admission is weighted by resource class (E2E lane vs Bun worker), not flat process count.
- **Failure behavior:** state `error` is explicit in status/doctor; no silent fallback to dev services or another slot. Recovery must be deliberate and ownership-proven.

## Concurrent-session scenario

1. OMP session A acquires `t1`; metadata records worktree, session, PID/start, token, generation, ports.
2. Session B calls `down t1` or `reset t1`: registry lock shows active foreign token/worktree → refuse, print owner status, exit non-zero.
3. Session B calls `up t2`: independent slot with disjoint ports/volumes/buckets; succeeds if resources/admission allow.
4. Session A dies hard: heartbeat expires; doctor reports stale lease with owned resource list. Explicit recovery (or guarded janitor after TTL) stops only PIDs/containers whose recorded identity + labels match; unowned resources left untouched.
5. Host reboot: bootId mismatch invalidates leases; `doctor` reports stale metadata; `up` reconciles only labeled containers/volumes for the slot or asks for explicit recovery.

## Fail-closed rule

If ownership, generation, worktree, lease token, DB identity, storage identity, or artifact freshness cannot be verified, the manager must refuse the mutating action and report the mismatch. It must not guess, reuse a default port, attach to an unknown server, or fall back to a developer database/Garage.
