# R07.2.1 — Report
**Status:** `R07.2.1 FIXTURES: READY FOR REVIEW`; `R07.2.1 RECOVERY: READY FOR REVIEW`; `R07.3 PREPARATION: READY FOR REVIEW`. Owner acceptance not claimed; `owner_decision` remains PENDING. R07.3 is not implemented or authorized.
**Branch / starting HEAD:** `test-optimize` at `a0ec451e1592c8d7096984a92124c233fa4776a5efc75f4e033faf0b7583c920`. No switch, reset, rebase, push, deploy or PR.
**Scope delivered:** selective E2E fixture preparation, descendant-aware stale-run recovery hardening, read-only R07.3 preparation. No production app/schema/migration/API/dependency/CI/development Compose change; no R07.2B warm reuse.

## Baseline and profiling
Temporary env-gated profiling instrumentation was added only for the matched baseline, then reverted with `git checkout` before implementation edits.
Matched command: `ISE_TEST_ENV=t1 bun run test:e2e -- e2e/banners.spec.ts -g "Lecturer creates"`.
- Historical R07.2 total wall: 21.79 s / 21.81 s. Matched baseline child wall 19.132 s; setup stages create-db 57 ms, preflight 145 ms, prepare-db 1,852 ms (migrate 422 ms, bootstrap 1,300 ms, seed 130 ms); derived command total ~21.7 s.
- Startup-to-global-setup 1,387 ms; application identity 185 ms; realtime probe 147 ms; HTTP fixtures **13,490 ms**.
- HTTP fixture split: Student authentication 1,030 ms; `seedBrowserFixtures` 184 ms (conversation 123 ms, activity 57 ms); `seedDashboardResultsFixtures` **13,306 ms**.
- Dashboard split: **account setup 12,897 ms** (dominant individual cost; two fixture accounts through auth sign-up/sign-in), sessions/assessments 345 ms, statistics recompute 51 ms.
- Baseline test passed; no behavior change during measurement.

## A. Selective fixture implementation
- New `scripts/test/e2e-fixtures.ts` owns the verified positive-opt-in map, strict CLI selection parsing, profile parsing, managed profile resolution, fixture plan, and sequential adapter executor.
- Eligibility is explicit and source-verified. Map capabilities: `banners` base-only; `route-matrix`, `lecturer-journeys` browser; `remediation`, `aa-dashboard-results` browser+dashboard; `b10-b11-finalization`, `r01-access-api`, `r01-caching`, `r02-catalog` dashboard; `navigation-locale`, `student-journeys` realtime. All other spec files fall back to full setup.
- Managed runner `scripts/test/run-suite.ts` resolves test args (exact existing spec file paths only) and sets `ISE_E2E_FIXTURE_PROFILE`; `base`/selected profiles drive `e2e/global-setup.ts` and `playwright.config.ts`.
- Direct Playwright/CI invocation ignores ambient profile env and always uses full setup (realtime included). Managed explicit override supports `ISE_E2E_FIXTURE_PROFILE=full` only; subset env does not override CLI-derived needs.
- Unknown/ambiguous patterns, unlisted files, mixed known+unknown, empty/broad selection, unsupported flags/projects/shard/missing flag value all retain full setup. `-g`/`--grep`/`--grep-invert` and `--project chromium` remain safe narrowing filters.
- Base selection still runs disposable database lifecycle, migrations, Lecturer bootstrap, learning seed, Lecturer active reset and application identity verification (DB check + Lecturer sign-in + cookie prefix). Realtime server and identity probe run only when required.
- Adapter execution preserves failure propagation and never calls disabled fixture groups. Existing assertions unchanged.

## B. Descendant-aware recovery hardening
Confirmed R07.2 limitation: stale recovery trusted a dead direct Playwright child and port closure was checked only in normal cleanup, so a SIGKILLed runner plus dead Playwright direct child could leave Next.js/realtime descendants alive while recovery dropped the disposable database.
- Managed E2E run records now persist `managedPorts` before Playwright spawn and `environmentGeneration` at creation; child identity remains `pid + startTime`.
- Stale recovery for E2E records fails closed on: missing/mismatched environment generation, missing/malformed current metadata, missing managed-port metadata outside setup phase, open managed app/realtime port, or port-probe errors/timeouts. Diagnostics include slot, record path, owner pid/start time, phase/database, and open ports.
- Port probes treat only `ECONNREFUSED` as closed; timeout and other socket errors reject (fail closed). Recovery and normal cleanup both require a quiet closed-port confirmation across two scans (125 ms recovery, 50 ms cleanup).
- Ports are used only to block cleanup; no process is identified or killed from a port signal. Foreign processes are never terminated; foreign listeners block recovery until operator verification. Port helpers live in `scripts/test-env/ports.ts` (no layer inversion).
- Non-E2E recovery behavior is unchanged. Lifecycle passes verified `metadata.generation` into recovery to avoid a metadata re-read/TOCTOU gap.
- Live scenario V4 verified parent+Playwright SIGKILL with surviving Next/realtime descendants: recovery refused with open-port evidence and retained DB/record/lease; after stopping only the verified listener PIDs, the next invocation recovered and passed.

## Performance outcome (banner selection)
| Metric | Baseline | Optimized |
|---|---:|---:|
| Total wall (matched) | ~21.7 s (historical 21.79/21.81 s) | **~7.3 s** (tool-measured) |
| Child wall | 19,132 ms | **4,130 ms** |
| Startup-to-global-setup | 1,387 ms | 1,035 ms |
| HTTP fixture setup | 13,490 ms | **0 ms** |
| Realtime probe | 147 ms | 0 ms |
| Global setup total | 14,866 ms | 228 ms |
| Selected test duration | 2.2 s | 2.2 s |

Absolute wall reduction ≈ 14.4 s; ≈ 66% reduction; ≈ 2.97× speedup (derived from matched baseline vs measured optimized wall; single selection, not repository-wide). Build was reused (0 production builds; existing key `57bde6d37e5a`, BUILD_ID `6nt24hGtR9KpL-PpziDsR`; artifact guard passed each E2E run). HTTP fixture setup target ≤ ~3 s was exceeded for verified base selection because expensive dashboard/browser groups are skipped entirely.

## Validation summary
- V1 grouped pure: **210 pass / 0 fail / 888 expect across 21 files** (`bun test tests/test-env`), no skips.
- V2 optimized banner: 1 passed in 3.8 s Playwright / 4.13 s child / ~7.3 s wall; profile base; identity verified; no realtime server/probe; cleanup clean.
- V2 supporting profiles: full profile banner passed (1 pass, 18.6 s Playwright); realtime-only navigation-locale continuity passed (1 pass, 24.6 s Playwright); browser+dashboard grouped route-matrix + r01-access-api passed 9 tests.
- V3 corrected fixture-dependent run: remediation selected test passed with profile browser+dashboard; `aa-dashboard-results` 'Lecturer results filters' failed at line 500 and reproduced identically under full profile (pre-existing/unrelated; tracked below).
- V4 recovery live scenario: refusal exit 1 + safe recovery pass (1 pass, 3.5 s Playwright).
- V5 static: typecheck 0 errors; targeted ESLint 0; targeted Prettier pass; `git diff --check` pass.
- Build count: 0; t1 brought up once; final cleanup restores t1 absent state and preserves developer containers.

## Remaining limitations / risks
- `aa-dashboard-results.spec.ts:497-500` failure (date-range filter expects 2 items after Reset; page kept Withheld/empty From date) is reproduced under explicit full profile, so it is pre-existing/independent of selective fixtures and remains visible.
- Map is manually maintained positive opt-in; new spec drift requires updating `E2E_SPEC_FIXTURE_REQUIREMENTS`. Unknown files always fall back to full.
- Quiet-window port probing is heuristic; descendants alive without a listener or booting slower than the quiet window remain undetectable, and forced `DROP DATABASE` can still terminate any unnoticed session. Foreign listeners require operator verification.
- Legacy E2E run records without `environmentGeneration` now refuse automatic recovery and require explicit operator cleanup after verifying owned processes.
- Direct Playwright remains full-setup (safe, no per-spec optimization); Linux `ps`/`flock` and cross-browser matrix not rerun in this run.

## Execution efficiency
- Delegation: 8 agents total — 6 domain (`task`, OPG DeepSeek: A mapping, B fixture impl, C recovery impl, F R07.3 prep, G/H independent reviewers) and 2 specialist (`sonic`, SubQ Savant: D/E regression tests). Peak concurrency 6 (baseline stage A+F; implementation wave B+C+D+E with A/F overlap).
- Routing limits: nested delegation depth 1; per-call model overrides conflicted with configured agent models, so agent-configured session models were used (`9router/opg/deepseek-v4.1-flash`, `9router/opg/subq-savant-1.4-free`); no persistent model config change. Main orchestrator ran `9router/fr/deepseek/deepseek-v4.1-flash`.
- Wall-clock stages (approx, UTC): preflight/baseline 01:27–01:29; parallel implementation 01:29–01:37; independent review first pass + runtime validation 01:37–01:47; corrections/re-review/profile evidence 01:47–01:56; documentation/packaging after. Total ~45 min (overlapping agent durations not summed).
- Validation invocations: 1 t1 up; 0 production builds; 1 matched baseline E2E; 2 optimized banner E2E (base + full profile); 1 grouped fixture-dependent (route-matrix+r01-access-api); 1 corrected grouped/repro; 2 pre-existing failure repros; 1 realtime-only; 1 live recovery scenario (kill + refusal + recovery); pure grouped runs after corrections; one final static sweep. Failures kept visible.
