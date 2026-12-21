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
