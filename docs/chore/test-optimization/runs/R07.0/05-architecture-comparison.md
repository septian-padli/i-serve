# R07.0 — Architecture Comparison

**Recommendation status:** PROPOSED; owner acceptance has not been recorded. This report compares complete architectures against the owner objectives and the source/resource evidence in this run.

## Complete alternatives

### Architecture A — Fully duplicated isolated testing stacks

Each testing environment owns a complete always-available stack: its own PostgreSQL server, Garage server, Next.js production build/worktree or distDir, Next server, realtime server, ports, volumes, credentials and artifact directories. Nothing except host kernel/Docker runtime and image cache is shared.

### Architecture B — Shared test-only infrastructure with isolated application, database and storage lanes

One test-only PostgreSQL server and one test-only Garage server are shared across 2–3 testing environments. Each environment or lane gets its own application context, database, bucket and restricted credentials. Application servers remain per lane (or are a shared verified build with isolated runtime config). No per-environment PostgreSQL or Garage container.

### Architecture C — Hybrid with standby services and disposable invocation resources

Two environment slots (`t1`, `t2`) can stay on standby. Each has its own loopback-only PostgreSQL instance and Garage instance, plus per-env metadata/lease and immutable build snapshot. Per-env application/realtime contexts are dedicated but lazy: they start only for an E2E/standby lease and always receive the same invocation DB identity. Test databases, SMTP stubs and app/realtime process lifetimes are disposable per invocation unless a later proven reuse mode keeps them warm. Build artifacts are created once per content-hash key in an isolated snapshot and copied immutable per environment. Normal tests pin mock storage; real Garage is explicit. A third slot is on-demand only (F4) under admission pressure, never always-on.

## Comparison criteria

| Criterion | A — fully duplicated | B — shared test infra | C — hybrid (recommended) |
|---|---|---|---|
| Isolation correctness | Strongest; independent failure domains and credentials | Weakest: shared PG failure/connection ceiling; Garage admin/cleanup shared; requires new guard/provisioning | Strong: per-env PG/Garage/volumes/buckets; shared items are immutable build/cache and global admission only |
| Development environment protection | Strong if naming/ports are correct | Strong if separate project, but shared server admin blast radius | Strong: separate project/labels/ports/volumes + dev denylist/ownership checks |
| Idle resource usage | Highest: 2–3 full stacks, duplicate builds/worktrees | Lowest: one PG + one Garage | Moderate: 2×(PG+Garage) ~0.86 GiB estimate + verified build cache; app/RT lazy |
| Peak resource usage | Highest, especially builds/restarts | Lowest among complete alternatives | Within F2/F4 budget; two E2E lanes ~3.9 GiB estimate plus OS/OMP reserve |
| Startup latency | Stack up but each already warm; build per env expensive | Infra up once; lane startup cheap | Infra standby; build once per content hash then copy; app/RT start cost measured later |
| Test invocation overhead | Low once warm, without cross-env contention | Low | Low: reuse PG/Garage/build, disposable DB create (~37 ms) and drop (~18 ms) |
| Code freshness | Per-env rebuild; risk of divergent stale builds | Shared build needs strict manifest/freshness | Content-hash manifest from dirty tree; immutable copy per env; refuse stale server |
| Database consistency | Strong per env | Shared server failure domain; max_connections pressure | Strong per env; disposable invocation DB; template clone later only after proof |
| Storage safety | Strong per env | Per-bucket keys possible, but admin/guard/purge risks | Strong with unique bucket+keys+volume per env and default mock routing |
| Agent usability | Simple once running; expensive to create/recover | Simple after provisioning; hidden shared failure | Simple commands proposed; busy/stale handling and fail-closed ownership |
| Failure recovery | Isolated; one env broken does not affect others | Single PG/Garage failure breaks all lanes | Per-env infra failure isolated; orphan cleanup scoped to env ownership |
| Implementation complexity | Medium-high (duplicate stacks, builds, per-env config) | High (multi-bucket/key provisioning, guards, connection sizing, shared cleanup) | Medium: new manager/registry/leases/compose file; reuses existing runner/guards |
| Maintenance burden | Highest: 2–3 builds/worktrees/volumes | High: shared infra couples all env changes | Moderate: one compose template per env slot; one build cache |
| Compatibility with existing commands | Requires command work | Requires guard/runner work | Opt-in env flag; standalone commands unchanged |
| Future scalability | Scales by duplicating everything | Scales lanes cheaply until shared ceilings/guards fail | Scales to optional third on demand; shared template clone path for R08 |

## Worker sub-option evaluations

- **PostgreSQL (Worker B):** B2 (separate instance per env) + B3 (disposable invocation DB) is the outer lifecycle; B4 prepared template clone is the right later optimization only when tests skip per-file reset. B1 (one server, DB per lane) is fallback under memory pressure only. B5 persistent reset database is rejected for QA; it saves only ~55 ms/invocation while adding stale-state and destructive-schema risk. DDL/migration and multi-process tests need full isolation.
- **Garage (Worker C):** C1 (per-env Garage) + C4 (mock routing) is the minimal safe design. C2 (shared Garage, per-env buckets/keys) is technically possible but conflicts with current single-bucket bootstrap, dev guard and purge guard assumptions; it needs tested provisioning and guard hardening. C3 (prefix-only) is rejected: S3 permissions and list/delete are bucket-scoped, not prefix-scoped. `tests/garage` self-provisions containers and races port allocation; cap/serialize it.
- **Next.js/realtime (Worker D):** D1 multiple dev servers in one worktree is rejected (shared `.next/lock`). D2 shared verified build is viable only as an immutable frozen artifact, not a live mutable `.next`; runtime image cache writes and no `next start` lock make direct sharing unsafe. D3 per-env distDir is good structural isolation but not implemented (`.next` hardcoded). D4 isolated worktree/snapshot for builds is proven by R05 benchmark tooling. C combines D4 build snapshot + immutable per-env artifact copy + dedicated app/realtime context; all E2E freshness checks and `reuseExistingServer: false` for dedicated envs.
- **Playwright (Worker E):** No `BROWSER_PARALLEL_SAFE` member is confirmed yet. Keep `workers: 1`, serial E2E per env, per-env output dirs, fixed `outputDir`, distinct fixture/report paths. Shared Lecturer/students/content mutations and production rate limits make parallel browser workers unsafe until proven otherwise.

## Rejected alternatives and reasons

- **A rejected as default:** strongest isolation, but duplicates build/worktree/disk and memory for no proportional gain over C; F2/F4 already near the host budget, and R05 build is ~41s. It remains a fallback if cross-env build/runtime isolation later proves insufficient.
- **B rejected for initial implementation:** unresolved shared failure domain, default PostgreSQL `max_connections` pressure (Bun SQL default pool 10; pg-boss spike; 24-worker ceiling), shared Garage admin token/bucket provisioning and dangerous bucket-wide purge/backup prune guards. It could become a resource-pressure fallback only after guard and provisioning proof.
- **Shared live `.next` or `E2E_BASE_URL` with unverified DB leftover:** rejected; stale application code and DB identity mismatch can produce false passes.
- **Persistent reset database (B5) for unit/integration:** rejected on measured benefit (~55 ms) vs contamination/destructive-reset/connection-lock risk.
- **Prefix-only Garage isolation:** rejected on S3 permission semantics and cleanup boundaries.
- **Three always-on standby environments:** rejected by F3 (5.79 GiB estimate) and current host pressure (swap already ~4.2 GiB used, disk 93% full). Third slot only on demand.
- **Parallel Playwright workers or `bun test --parallel` across shared DB/process state now:** rejected until categories and global admission are validated in R08.

## Criteria conclusion

Architecture C is the smallest architecture that delivers the owner objectives without unresolved serious isolation risk. It preserves the strongest parts of A (per-env DB/storage/process isolation) while avoiding duplicated builds and unnecessary always-on app processes, and it avoids B's shared infrastructure/guard/failure-domain risk until evidence justifies that tradeoff. Any future move toward B must be a separate owner decision after measured resource pressure and explicit isolation validation.
