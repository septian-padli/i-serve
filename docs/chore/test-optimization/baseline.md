# Evidence baseline

A01–A02 was a static audit of commit `95008decdc728bbfaa4e25817c09372298aac13f6e89992a885dbd3807f017f2`. Its report describes a clean worktree. Check the actual HEAD separately.

Existing evidence is in `docs/chore/test-optimization/audit-a01-a02/` or `ISE-TEST-AUDIT-A01-A02.zip`. The new planning package does not replace those files.

| Source | Use |
|---|---|
| 01-executive-summary.md | Scope, methods and delegation limitations |
| 02-test-inventory.csv | Declaration IDs, dependencies and proposed classifications |
| 03-audit-findings.csv | F-001 through F-017 with source references |
| 04-command-workflow-audit.md | Command graph and preflight overlap |
| 05-parallelization-analysis.md | Isolation hypotheses |
| 06-recommendation-backlog.md | BL-01 through BL-23, subject to review |

## Static observations

- 190 files, 1,276 declarations, 1,437 statically resolved cases plus one unresolved dynamic declaration. Do not compare counts from different scopes directly.
- KEEP 1,254, RECLASSIFY 8, REWRITE 5, DOWNGRADE 4, INVESTIGATE 3, OPTIMIZE 2. No confirmed REMOVE or MERGE.
- Candidate group sizes are 610 pure, 444 separate DB, 140 separate app, 47 shared with process constraints, 30 isolated fixture and 5 storage. These are hypotheses, not certified parallel safety.
- 52 files show schema reset or migration setup. Count runtime calls separately. The helper replays migrations twice.
- 103 benchmark files across 11 directories. Distinguish active tooling from preserved historical evidence.
- No tests ran during the audit. Three delegation attempts failed. The main agent performed its own second pass. The reviewed auth helper caps its specific retry wait at 15 seconds despite a 16-second summary claim.

## Measurement log for later authorized runs

No current runtime baseline has been established. Prior FIX audit logs reported 108.46s and 114.61s for different historical snapshots. Do not use those times as a matched speedup comparison.

| Run / revision | Workload and command | Environment / workers | Cold or warm | Repetitions | Wall time / setup | Pass, fail, skip | Peak memory / swap | Evidence |
|---|---|---|---|---|---|---|---|---|
| R02 initial reference — `95008de` + R02 changes | Targeted `bun run test:fast -- tests/conversation/scoring.test.ts tests/realtime/binary-frame.test.ts` | Bun 1.3.14; `--config=bunfig.fast.toml --no-env-file --parallel=1 --no-orphans`; 2 files; no services/workers | Warm local filesystem; serial | 1 final successful targeted run | 0.14s wall (Bun internal 78ms); no provisioning | 9 pass, 0 fail, 0 skip | Not measured | [`runs/R02/04-validation.md`](runs/R02/04-validation.md) |
| R02 initial reference — `95008de` + R02 changes | Full `bun run test:fast` | Bun 1.3.14; `--config=bunfig.fast.toml --no-env-file --parallel=1 --no-orphans`; 81 files; serial; no DB/Docker/Garage/server/SMTP/browser/provider services | Warm local filesystem; serial | 1 final full validation run after correction (earlier attempt invalidated by an R02 test assertion bug) | 5.47s wall (Bun internal 5.37s); no provisioning | 924 pass, 14 fail (incl. 12 module errors), 12 errors, 0 skip; exit 1 | Not measured | [`runs/R02/04-validation.md`](runs/R02/04-validation.md) |

| R02.1 corrective — `2842834` + R02.1 changes | Full `bun run test:fast` after `bun install --frozen-lockfile` and three stale assertion corrections | Bun 1.3.14; `--config=bunfig.fast.toml --no-env-file --parallel=1 --no-orphans`; 81 files; serial; no DB/Docker/Garage/server/SMTP/browser/provider services | Warm local filesystem; serial | 1 final full validation run after residual assertion correction (first run 1,006 pass / 1 fail) | 6.30s wall (Bun internal 6.06s); no provisioning | 1,007 pass, 0 fail, 0 skip, 0 errors; exit 0 | Not measured | [`runs/R02.1/02-validation.md`](runs/R02.1/02-validation.md) |
| R02.1 corrective — `2842834` + R02.1 changes | `bun run typecheck` | Bun 1.3.14; installed locked dependencies | Warm local filesystem | 1 | 23.46s | 0 errors; exit 0 | Not measured | [`runs/R02.1/02-validation.md`](runs/R02.1/02-validation.md) |

R02 measurements establish an initial reference only. Their failure causes (missing locked dependencies and stale component assertions) were resolved by the R02.1 corrective run: installed dependencies now match the unchanged lockfile, full `test:fast` is green at 81 files / 1,007 pass / 0 fail / 0 skip / 0 errors, and typecheck reports 0 errors. The case-count increase from 938 to 1,007 reflects previously module-blocked test declarations that now load. Do not compare these numbers to historical full-suite timings (108.46s/114.61s) as a matched speedup; workloads and environment differ.

R03 added two fast-eligible infrastructure-independent test files (16 SMTP ownership tests, 9 preflight root tests): full `test:fast` ran 83 files / 1,032 pass / 0 fail / 0 skip / 0 errors with 5.60s Bun internal / 5.84s wall under a concurrent contracts lane; typecheck reported 0 errors. `contracts:verify` passed with 168 schemas, 97 paths, 118 operations, 77 fixtures (38 valid, 39 invalid), 387 DTO parity cases, generated type drift and Redocly lint (10 existing warnings, 0 errors). R03 evidence is in `runs/R03/04-validation.md`; single-cycle timings are observations, not formal benchmarks. Wider suites, wrapper database smoke, E2E and evidence regeneration remain unexecuted.

R04 consolidated test coverage without application changes: affected files 12, changed 10, static declarations 125→115, runtime cases 125→118; `test:fast` remained 83 files / 1,032 pass / 0 fail / 0 skip / 0 errors with 5.94s Bun internal / 6.05s wall and expect calls 7,560→7,529; direct TTS test 18 pass; grouped DB-backed validation 6 files / 66 pass / 0 fail / 0 unhandled errors (11.56s Bun internal / 11.90s wall) using ephemeral loopback QA DB; typecheck, targeted ESLint, Prettier and diff checks passed. R04 evidence is in `runs/R04/04-validation.md`; no benchmark or broad-suite claim.

Record Bun/browser versions, fixture revision, build mode and resource conditions. Preserve raw values. Compare like workloads and report selection savings separately from faster execution. Mark unmeasured values unknown.
R05 did not establish a formal benchmark. It recorded a structural change (26→25 E2E spec files; 4 browserless Playwright tests→8 standalone artifact checks; 7 unconditional screenshot sites→opt-in) and one targeted validation observation: Bun 1.3.14, Playwright 1.65.2, macOS arm64, `test:fast` 84 files / 1,037 pass / 0 fail / 0 skip / 7,542 expect calls in 7.32s Bun internal (7.65s tool wall), one fresh production build 41s, `test:artifacts` 8/8 checks pass, targeted Playwright 25 selected cases (24 passed grouped, 1 WebKit desktop rerun passed after a transient 60s timeout, 0 skipped), typecheck 26s final, targeted ESLint/Prettier and diff-check pass. These observations are not matched historical speedup comparisons; R05 evidence is in `runs/R05/`.

| Run / revision | Workload and command | Environment / workers | Cold or warm | Repetitions | Wall time / setup | Pass, fail, skip | Peak memory / swap | Evidence |
|---|---|---|---|---|---|---|---|---|
| R06.0 — `f06a70d` + temporary instrumentation restored | Explicit `bun run test:unit -- -- tests/health/readiness.test.ts` (S1 wrapper baseline) | Bun 1.3.14; local Postgres 18.3; `--parallel=1`; ephemeral QA DB; loopback SMTP | Warm host caches; fresh ephemeral DB | 1 | 3,875.665 ms wall (wrapper 3,560.882); DB create 85.691, preflight 10.035, SMTP 3.766, drop 18.125 ms; test body 3,124.890 ms of which one S3 blackhole probe 3,010.0 ms | 8 pass, 0 fail, 0 skip | Not measured | [`runs/R06.0/01-report.md`](runs/R06.0/01-report.md), [`03-cost-breakdown.csv`](runs/R06.0/03-cost-breakdown.csv) |
| R06.0 — `f06a70d` + temporary instrumentation restored | Explicit `bun run test:unit -- -- tests/auth/invitations-routes.test.ts` (S2 auth/fixture) | Bun 1.3.14; local Postgres 18.3; `--parallel=1`; ephemeral QA DB; loopback SMTP | Warm host caches; fresh ephemeral DB | 1 | 2,765.338 ms wall (wrapper 2,494.711); auth fixture 623.344, first migration 455.426, schema drop 11.922, fixture residual 144.770, test body 1,003.313, DB create 36.385, drop 16.117, preflight 10.968 ms | 21 pass, 0 fail, 0 skip | Not measured | [`runs/R06.0/03-cost-breakdown.csv`](runs/R06.0/03-cost-breakdown.csv) |
| R06.0 — `f06a70d` + temporary instrumentation restored | Explicit `bun run test:unit -- -- tests/banners/banners-service.test.ts tests/banners/banner-image-service.test.ts` (S3+S4 grouped, first) | Bun 1.3.14; local Postgres 18.3; `--parallel=1`; ephemeral QA DB; loopback SMTP | Warm host caches; fresh ephemeral DB | 1 of 2 | 7,131.189 ms wall (wrapper 6,876.118); 11 resets, 22 migrations (11 first 4,581.335 / 11 replay 189.773), schema 797.334, fixture 64.593, test body derived 860.549, create 36.917, drop 45.482, preflight 10.174 ms | 11 pass, 0 fail, 0 skip | Not measured | [`runs/R06.0/01-report.md`](runs/R06.0/01-report.md), [`02-raw-timings.csv`](runs/R06.0/02-raw-timings.csv) |
| R06.0 — `f06a70d` + temporary instrumentation restored | Explicit `bun run test:unit -- -- tests/database/accounts-uniqueness.test.ts` (S5 beforeAll reset comparator) | Bun 1.3.14; local Postgres 18.3; `--parallel=1`; ephemeral QA DB; loopback SMTP | Warm host caches; fresh ephemeral DB | 1 | 835.844 ms wall (wrapper 559.771); 1 reset, 2 migrations (first 335.198 / replay 11.538), schema 9.308, fixture 1.033, test body 24.583, create 28.946, drop 13.008, preflight 11.229 ms | 6 pass, 0 fail, 0 skip | Not measured | [`runs/R06.0/03-cost-breakdown.csv`](runs/R06.0/03-cost-breakdown.csv) |
| R06.0 — `f06a70d` + temporary instrumentation restored | Explicit S3+S4 grouped repeat | Bun 1.3.14; local Postgres 18.3; `--parallel=1`; ephemeral QA DB; loopback SMTP | Warm host caches; fresh ephemeral DB | 2 of 2 | 6,821.054 ms wall (wrapper 6,548.081); 11 resets, 22 migrations (first 4,209.000 / replay 209.175), schema 738.893, fixture 74.546, test body derived 904.140, create 41.884, drop 46.115, preflight 12.896 ms | 11 pass, 0 fail, 0 skip | Not measured | [`runs/R06.0/03-cost-breakdown.csv`](runs/R06.0/03-cost-breakdown.csv) |

R06.0 sampled only five targeted invocations (57 executed cases; three samples n=1, banner group n=2) with temporary env-gated instrumentation and source restored byte-for-byte. Aggregate per-call medians: first migration 391.748 ms (n=24), replay 17.135 ms (n=23), schema drop 73.805 ms (n=24), inclusive resetAndMigrate 476.621 ms (n=23), replay-to-first ratio 0.0421. All databases were fresh ephemeral QA DBs on a warm host/PostgreSQL cache; no OS cache flush, no PostgreSQL restart, no p95/p99 claim, no extrapolation to all 444 DB-classified declarations. R03 database-backed SMTP ownership verification was PASS across the five invocations (one wrapper listener each; all child preloads reused parent endpoint; zero child listeners; all ports closed). R04.1 and R05 are accepted with observations; preserved limitations include WebKit intermittent timeout, mtime-based freshness, artifact manifest/Next naming dependency, deferred fixture/sleep work, structured TOML preflight observation, ancestor PID lookup optimization and runtime Docker WAV verification limitation. R06.0 is ready for review; no permanent optimization authorized; R06.1 remains a proposal. Evidence: `runs/R06.0/`.

### R06.1 focused matched comparison (banner group, 2 explicit files)

R06.1 re-measured its own baseline immediately before implementation on starting HEAD `95bcf503`, then re-measured after final hardening on final source `fa0f94e9`; do not compare these numbers directly to R06.0's historical 7,131/6,821 ms (different run/conditions). Both sides used the same wrapper, explicit files, loopback isolated test PostgreSQL 18.3 on port 5433 (ephemeral QA DB per invocation), `--parallel=1`, warm host caches, and Python `perf_counter` external wall-clock; n=2 per side; no p95/p99 or repository extrapolation.

| Run / revision | Workload and command | Environment / workers | Cold or warm | Repetitions | Wall time / setup | Pass, fail, skip | Peak memory / swap | Evidence |
|---|---|---|---|---|---|---|---|---|
| R06.1 baseline — `95bcf503` | `bun run test:unit -- tests/banners/banners-service.test.ts tests/banners/banner-image-service.test.ts` | Bun 1.3.14; PostgreSQL 18.3 loopback 5433; `--parallel=1`; ephemeral QA DB; loopback SMTP | Warm host; fresh ephemeral DB | 2 | 8,648.648 / 7,167.619 ms (median 7,908.1335); lifecycle source/R06.0: 11 resets, 22 migrations, 11 profiles | 11 pass, 0 fail, 0 skip each | Not measured | [`runs/R06.1/01-report.md`](runs/R06.1/01-report.md), [`03-benchmark.csv`](runs/R06.1/03-benchmark.csv) |
| R06.1 after final — `fa0f94e9` | same explicit grouped command; plus randomized isolation seed 20261222 | Bun 1.3.14; PostgreSQL 18.3 loopback 5433; `--parallel=1`; ephemeral QA DB; loopback SMTP | Warm host; fresh ephemeral DB | 2 matched + 1 randomized | 2,844.106 / 2,511.292 ms (median 2,677.6990); 2,619.467 ms randomized; lifecycle runtime counters: 2 resets, 2 migrations, 0 routine replays, 2 profiles | 11 pass, 0 fail, 0 skip each (58 expects) | Not measured | [`runs/R06.1/04-validation.md`](runs/R06.1/04-validation.md), [`05-isolation-review.md`](runs/R06.1/05-isolation-review.md) |

Observed median saving: 5,230.4345 ms; reduction 66.14%; speedup 2.9533x. Temporary instrumentation counters in `tests/database/helpers.ts` and `scripts/database/migrate.ts` were restored byte-for-byte (SHA-256 pre/post match); no instrumentation remains. Cleanup overhead is included in after wall but was not separately timed.

### R07.0 read-only host/resource snapshot (no test benchmark)
R07.0 executed no tests, builds, servers, DB connections/SQL or Docker state changes. The following sanitized values are measured host/runtime observations for architecture planning only, not matched performance evidence; see [`runs/R07.0/03-resource-inventory.md`](runs/R07.0/03-resource-inventory.md).
| Observation | Value | Basis |
|---|---|---|
| Host | MacBookPro18,3, Apple M1 Pro, Darwin 25.6.0 arm64, 8 logical CPU, 16 GiB RAM | measured read-only |
| Memory pressure / swap | 46% free percentage; swap 5,120 MiB total, 4,195 MiB used, 925 MiB free | measured read-only |
| Disk | root 461 GiB total, 424 GiB used, 37 GiB free (93% used) | measured read-only |
| Docker | 4 CPU / 3.825 GiB allocated; live i-serve dev containers ~608 MiB across 5 containers; 15.19 GiB reclaimable build cache | measured read-only |
| Existing listeners | dev PG/Garage 5434/3900/3903; other worktree dev/test PG/Garage 5533/5534/3910/3913; no i-serve Next/realtime app listening | measured read-only |
| Scenario estimates (unverified) | F1 one standby ~1.93 GiB peak; F2 two ~3.86 GiB; F3 three ~5.79 GiB burst-only; F5 shared infra ~5.45 GiB; Next/Chromium/PG-under-load RSS not measured | estimate / unknown |

### R07.1 dedicated t1 measurements (observations, not matched benchmark)
Measured with Bun 1.3.14, Docker Desktop allocation unchanged at 4 CPU / 3.825 GiB, PostgreSQL 18.3 and Garage 2.6.0, host-global state root `~/.local/state/i-serve-test-env`; no developer DB query or mutation. Raw values are in [`runs/R07.1/05-resource-measurements.csv`](runs/R07.1/05-resource-measurements.csv).
| Observation | Value | Basis |
|---|---|---|
| Cold t1 PostgreSQL up | 7.112 s first generation; 7.222 s final post-review regression | measured command wall |
| Warm idempotent up | 1.446 s; same container/volume, no restart | measured command wall |
| Lazy Garage start | 8.856 s; dedicated loopback ports 5601/5602 | measured command wall |
| Targeted banner runner | 11 pass / 0 fail / 58 expect; 3.102 s wall | measured wrapper invocation |
| Targeted DB cleanup | banner/guard/fk-index probes all left only template/postgres DBs; lease released | measured runtime/DB list |
| Shutdown/reuse/reset | down 2.138 s; repeat down 0.377 s; reuse restart 7.454 s; reset 1.220 s | measured command wall |
| Idle container memory | PostgreSQL 49.18 MiB + Garage 7.23 MiB when both ready (M3); PostgreSQL ~47.0 MiB + Garage 6.49 MiB just before down | `docker stats --no-stream`; do not double count 3.825 GiB Docker VM allocation |
| Peak observed test memory | PostgreSQL cgroup peak 154.75 MiB after banner group; 126.23 MiB after fk-index migrations on a later generation | measured cgroup `memory.peak`; Garage peak unavailable (no shell) |
| Host baseline → final | free 49% → 45%; swap used 3939 → 3109.94 MiB (swap total changed 5120 → 4096 MiB); `/` avail 37 → 35 GiB | measured read-only snapshots |
| Final t1 state | absent/stopped; no t1 containers, volumes, networks, listeners or leases; developer containers unchanged healthy (~608 MiB) | final audit |
Estimates/unknown: disk delta while t1 was running was not captured; Docker image/cache changed externally during the session (48→51 images, new unrelated image observed), not attributed to t1; Next.js/Chromium/realtime/Garage peak RSS are not measured by R07.1 and must not be extrapolated from PostgreSQL-only data.

### R07.1.1 hardening observations (not a matched benchmark)
Bun 1.3.14, macOS arm64, same test-optimize worktree; t1 generation `3f2ad37f` created once and reset at the end; developer containers healthy and unchanged. Raw values in [`runs/R07.1.1/06-overhead-measurements.csv`](runs/R07.1.1/06-overhead-measurements.csv).

| Observation | Value | Basis |
|---|---|---|
| Lifecycle lock acquire+release | median 3.735 ms (min 3.291, max 16.312; n=20) | temp isolated state root; includes `ps` identity, flock guard, atomic file |
| Lease acquire+release | median 3.692 ms (min 3.147, max 6.378; n=20) | temp isolated state root; includes `ps` identity, flock guard |
| Registry read metadata+secrets | median 0.050 ms (n=20) | running t1; no secrets printed |
| Ownership Docker inspection | median 166.507 ms (min 162.601, max 184.484; n=5) | running t1; read-only Docker ps/inspect/ls |
| PostgreSQL identity verification | median 6.259 ms (min 4.810, max 15.330; n=5) | running t1 |
| Runner context acquire+release | median 265.412 ms (min 253.495, max 268.232; n=3) | running t1; includes ownership+PG identity+lease (overlaps rows) |
| Targeted banner invocation | 2.724 s first, 2.541 s final after cleanup helper (child 1.86 s internal) | `ISE_TEST_ENV=t1`, 11 pass; includes runner start, DB create/drop, preflight, SMTP |
| Introspection/validation note | 149 pure test-env tests pass; live SIGINT 130 / SIGTERM 143 / SIGKILL 137 and fail-closed recovery verified | see `runs/R07.1.1/05-validation.md` |

These are small-sample observations under one host condition, not matched benchmark comparisons; historical R06.1 2.678 s and R07.1 3.102 s are not used to claim a regression or speedup. No permanent instrumentation remains.
