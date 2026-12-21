# R07.0 — Independent Review

**Reviewer:** Worker G (independent challenge session; read-only static inspection)
**Resolved model:** configured session override `9router/opg/subq-savant-1.4-free` (Worker A delivery metadata recorded `9router/opg/subq-savant-1.4-free:high`; Worker G same delegated task override)
**Verdict:** **APPROVE_WITH_CONDITIONS**
**Scope of approval:** Architecture C core for **one** standby environment first (per-env PostgreSQL/Garage, mock-by-default storage, lease/ownership lifecycle). Approval does **not** cover two always-on standby environments or two concurrent E2E lanes; those remain **INSUFFICIENT_EVIDENCE** pending measurement and High-finding remediation.

## Evidence verified by reviewer

- `run-suite.ts` creates ephemeral DB and drops `WITH (FORCE)`, default `--parallel=1`; child env copies ambient env and never pins `ASSET_STORAGE_DRIVER` (`scripts/test/run-suite.ts:40-44,46-84,173-220`).
- 39 test files mutate `DATABASE_URL`; auth pool singleton (`src/infrastructure/auth/database.ts:10-15`).
- Mock asset storage one process-global map (`src/infrastructure/storage/mock-asset-storage.ts:10-18`); banner support clears it (`tests/banners/support.ts:7,20-21`).
- Purge guard checks only `NODE_ENV`, opt-in and DB target (`scripts/storage/purge-staging-bucket.ts:31-59`); backup code lacks staging identity guard (`backup-object.ts:61-94`); full-seed guard hardcodes Garage port/bucket (`seed-full-guard.ts:60-77`).
- Playwright `workers:1`, `fullyParallel:false`, `reuseExistingServer:!CI`, no `outputDir` (`playwright.config.ts:63-64,101-121`); `E2E_BASE_URL` removes managed servers and preflight returns early (`preflight.ts:197-201`).
- `.next` hardcoded, mtime freshness (`verify-artifacts.ts:15-19,253-286`); `.next/required-server-files.json` embeds absolute `appDir`/`outputFileTracingRoot`/`repoRoot`/`turbopack.root`; `.next` ~1.6 GiB (1.4 GiB dev).
- `compose.yaml` defaults project `iserve-foundation`, project-prefixed volumes, no ownership labels.

## Findings and dispositions

| Severity | Finding | Evidence | Required remediation | R07.0 disposition |
|---|---|---|---|---|
| High | Artifact relocation/cross-worktree cache poisoning unproven | Absolute paths in `.next/required-server-files.json`; no `distDir` | Scope cache by canonical worktree; add `NEXT_DIST_DIR` to Next config + verifier; validate manifest paths; keep build snapshot alive; relocation smoke test | Recorded as blocker/correction in R-01; build reuse deferred until proven |
| High | Flat 24 leaf-worker admission is not memory-safe | E2E lane estimate ~1.55 GiB vs Bun 150–500 MiB; swap pressure | Weighted semaphore by memory class + separate E2E-lane cap; pressure-based admission; start F1 | Accepted: flat unit rejected; 08/06 updated to weighted admission |
| High | Port allocation is check-then-bind | Garage tests bind-close; fixed defaults; preflight probe only | Host-global allocator under lock holding reservation until bind; Docker random port + read-back; retry EADDRINUSE | Accepted; added to lifecycle/R07.1 guards |
| High | PID+start+heartbeat lease weaker than kernel lock | Metadata-only lease design | Exclusive `flock` for env lifetime; heartbeat diagnostics only; verify process proof before signal | Accepted; lifecycle corrected to flock + process-group proof |
| High | E2E database identity not enforced | `E2E_BASE_URL` bypass; global setup seeds separate URL | Per-invocation DB token row + hashed identity on health; assert in global setup; refuse unverified external URL; remove `reuseExistingServer` | Accepted; recorded R-02; E2E reuse deferred |
| High | Per-env E2E output dirs unsupported | No `outputDir`; fixed `.e2e-fixtures.json`; shared test-results | `E2E_FIXTURES_PATH`, Playwright `outputDir`/report dir from env, distinct dirs | Accepted; recorded R-08; needed before two E2E lanes |
| High | Garage purge/backup guards do not verify endpoint/bucket | Purge guard DB-only; backup no guard | Verify endpoint host/port, bucket, key id against env metadata; unique admin/RPC secrets; negative tests | Accepted; per-env unique identity + guard requirements recorded |
| Medium/High | Unique buckets conflict with seed workflows | `seed-full-guard.ts` requires port 3900 + `iserve-dev-assets` | Parameterize from env metadata or explicitly restrict seeding to dev env without weakening production refusal | Recorded R-13; owner decision |
| Medium | Ambient `ASSET_STORAGE_DRIVER=s3` can leak into unit/integration | `run-suite.ts` copies env; no mock pin | Pin mock in runner child env; explicit real-storage flag | Accepted; R-12 + R07.1 opt-in routing |
| Medium | Auth singleton + DB-switching survives per-env PG | 39 mutators; auth pool cached; Bun process/global unproven | Prove/force one file per process; close/reset pool; forbid mutation after pools exist | Recorded R-09; blocker for parallel DB tests |
| Medium | B4 template clones conflict with reset semantics | 52 reset modules; 6 migrate-without-drop modules | Exact-name denylist; fingerprint; clone disposable; drop FORCE; measure clone vs migrate | Accepted; template work deferred to R08 |
| Medium | Compose ownership can collide with dev stack | Default project no labels | Generated explicit project + ownership labels; reject default/empty project on `down -v` | Accepted; R07.1 mandatory guard |
| Medium | Two-standby capacity unsupported by measurement | Next/Chromium/PG-load RSS unknown; swap/disk pressure | Gate t2/second E2E lane on measured p95 RSS, swap delta, pressure, disk; keep thresholds | Accepted: t1 first; t2 conditional; independent review not approving t2 yet |
| Medium | Cookie isolation only by URL | Cookies not port-scoped; no per-env prefix | Unique `BETTER_AUTH_COOKIE_PREFIX` per env + assert | Accepted R-15 |
| Medium | Build content-hash inputs incomplete | Verify-artifacts hashes limited inputs | Hash public/generated/build inputs, env content, tool versions; scrubbed build env; manifest | Accepted R-27 |
| Medium | Hidden startup costs unmeasured | Next/realtime/Chromium/Garage/copy unmeasured | Measure before claiming reuse wins; include R08 benchmark | Recorded R-16/blocker |
| Medium | Atomic restart ambiguous | Fixed port cannot hand off without downtime | Blue/green new port + lease update, or explicit measured downtime; never two servers same dist dir | Accepted R-22 |
| Medium | State-dir scope contradictory | "outside repo or shared per-worktree" | One host-global registry/lock root, 0700; per-worktree metadata keyed under it | Accepted; 07 uses host-global state root |
| Medium | Credential isolation under-specified | `compose.yaml:38-40` seeds admin/RPC secrets | Unique DB role/password, garage access key/secret, admin token, RPC secret, SMTP creds; 0600; no ambient secrets | Accepted R-26 |
| Medium | Process ownership has no safe kill proof | PID/start/heartbeat only | Dedicated process group; verify executable/cwd/start before signal; mismatch fail closed report orphan | Accepted; lifecycle corrected |
| Low | Preflight TOML substring check | `preflight.ts:108-111` substring | Parse effective TOML or Bun loader; negative test | Accepted residual R-20 |
| Low | SMTP ancestor trust unauthenticated/depth 8 | `test-smtp-ownership.ts:34` | Keep per-invocation stub; document duplicate fallback; env-owned listener only with valid marker | Accepted residual R-19 |
| Low | Janitor cannot reclaim unlabeled orphans | Labels proposed | Report unowned orphans, never prune/guess | Accepted residual R-21 |

## Approval conditions

1. Measure F1 first: Next, realtime, Chromium, PG under load, Bun test, artifact copy. No t2 or second E2E lane before data.
2. Prove artifact relocation and scope build cache by canonical worktree; add `NEXT_DIST_DIR` support to `next.config.ts` and `verify-artifacts.ts`.
3. Implement weighted admission with separate E2E-lane cap; flat 24-worker process admission is rejected.
4. Implement one host-global port allocator and kernel-lock lease (`flock`) before standby reuse.
5. Enforce E2E DB identity with run-token health check; remove `reuseExistingServer`; require per-env output dirs.
6. Harden Garage purge/backup guards to endpoint+bucket+key identity; isolate admin/RPC secrets.
7. Pin mock storage in `run-suite.ts`; require explicit opt-in for real Garage.
8. Require explicit compose project name and ownership labels; reject empty/default project before `down -v`.
9. Prove Bun file/process isolation or force one file per process before raising unit/integration concurrency.
10. Resolve seed guard for per-env buckets, or explicitly limit seeding to dev env.

## Recorded blockers

- No measured Next/Chromium/PG-under-load RSS.
- No proof of Bun per-file process/global isolation.
- No proof copied Next artifact is relocatable across worktrees.

## Final disposition

- **Architecture C, one env (R07.1): APPROVE_WITH_CONDITIONS.**
- **Two standby envs: NOT APPROVED yet.** Start `t1` only; `t2` conditional on measured F1 capacity and High fixes. No `t3` always-on.
- **E2E lanes: one lane until measured.** Two lanes only with distinct envs, output dirs, verified DB identity and weighted admission.
- **Unit/integration lanes: start 2, at most 4, only after process-isolation proof.**

No runtime verification of unimplemented infrastructure is claimed. Conditions remain required work/validation gates for R07.1+ and R08.
