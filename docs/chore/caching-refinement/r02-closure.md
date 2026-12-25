# Caching Refinement — R02 Closure (Catalog Optimization)
> Date: 2026-12-20 | Branch: `caching-refinement` | Status: **R02 COMPLETE**
> Application baseline (R01.1): `be204f593999f7385ee349ce5e10a31601d2f1f33355591eb3622e4f96340b23`
> Last reviewed pre-R02 HEAD: `869974c7cd56e61bb436688a1821248262026d898753d708f3e434726404541a`
> Frozen measured candidate: `b35f9b764c818d0c3bd4a04d93f38e48dca669759320247f39acdba75c281c8e`
> Frozen contract foundation: `6d2726e7ec656163c9569bdb012f0c45fbf8aaad75da9a4ac23de91b49aa2667`
> Branch HEAD after this closure docs/evidence commit: see Git log on `caching-refinement`; application source and dependency files between the measured candidate and final HEAD are identical (verified by `git diff`).

## 1. Verdict and scope
**R02 COMPLETE.** The student catalog now issues one lightweight card-page GET plus the existing projection GET instead of the list plus six eager detail GETs, while preserving R01/R01.1 fresh authorization, scoped cache, TTL and fail-closed behavior. All mandatory R02 numeric, correctness, security, quality and integrity gates pass, with the first-click detail cost explicitly measured and explained.

- **Cold catalog step (6 cards):** data GET `8 → 2` (max 2 in all 50 cold samples), total app-DB SQL `67 → 31` (**53.731%** reduction; required ≥50%) **PASS**.
- **Warm fresh catalog step:** data GET `0 → 0` (max 0), access GET `1 → 1`, SQL `8 → 9` (+1 page-scoped collection-revision query in the existing access validation) **PASS** on mandatory gates.
- **Authorization:** cold `2 → 2`, warm `1 → 1`; no TTL, grace period or authorization-cache weakening.
- **First-click cost:** cold first-unit detail p50 `110.55 → 148.52 ms` (+34.35% in the 20-pair run; +24.50% in the 5-rep repeat), driven by the full unit detail GET (+6 SQL) moving from the catalog prefetch to the click. Across catalog + first-unit steps, SQL `93 → 63`, data GET `9 → 4`, and summed p50 is +4.21% (20-pair) / −4.08% (5-rep). Detail p95 improved `188.71 → 162.25 ms` (−14.02%).
- No schema change, index/migration, dependency, TTL, provider, business-rule or R03–R08 change. Historical R0/R01/R01.1 evidence and harness files remain byte-identical (107/107 checksum entries verified).

## 2. Implementation delivered
1. **Frozen contracts (`6d2726e`):** `UnitCard`, `UnitCardPage` (page-scoped revision), optional `AccessSnapshot.catalog.revision`, `GET /api/v1/learning/units?view=card`, `GET /api/v1/me/access` catalog context, canonical JSON schemas/fixtures/registry/OpenAPI bundle, generated API types and typed `m02Client.listPublicUnitCards`.
2. **Backend (`6feeaab`):** `view=card` handler/service; PostgreSQL computes eligibility (published unit with at least one published scenario having enabled published activity config), case-insensitive literal substring search over title/slug/summary (`strpos` with bound params), stable title/slug ordering with unique slug tie-breaker, offset/limit, total count and bounded page-only aggregation (objectives preview max 2 + total, scenario count and available activity types). Default response shape, pagination, errors, guard and cache headers preserved. One SQL statement for the card page; no per-card statement.
3. **Collection revision and access validation (`6586db3`):** page-scoped collection revision covers exact page/search/sort/direction context, total, page membership, card metadata and unit versions. It is computed inside the existing `/api/v1/me/access` validation (no extra HTTP request) and checked fail-closed; mismatch resets/refetches through the validated path and the projection key is revision-bound. No polling or TTL-only invalidation.
4. **Frontend (`a4ad69a`):** catalog consumes the card view/key only; removes the per-detail `Promise.all`; full unit detail is fetched only when a unit opens. Separate card key/type from `UnitPublic`; projection keeps fresh validation and 20s TTL; published content/warm detail retains 180s/valid cache reuse; SSR/hydration, search debounce/cancel, page reset, rapid-typing stale response guard, empty/loading/error/retry states and accessibility preserved.
5. **QA and harness (`5424a20`, `56fd8d2`, `2acbd18`, `b35f9b7`):** deterministic fixtures/oracles for 6/100/1000 units, real isolated PostgreSQL integration tests, R02 Playwright journeys, R02 benchmark harness (6 journeys × 20 paired cold/warm + 30 extra cold catalog + 5-rep supplementary probes), fatigue-free reporting, query-plan profiling and historical integrity verification.

## 3. Work division and orchestration (actual)
| Role | Model | Worktree / branch | Delivered |
|---|---|---|---|
| Main OMP | `9router/fr/deepseek/deepseek-v4.1-flash` | main worktree, `caching-refinement` | Contracts, shared keys/access/revision integration, reviews, integration, serial benchmark, docs/closures, cleanup |
| Worker A (Backend/API/PostgreSQL) | `opencode-go/subq-savant-1.4-free` via OpenCode `2.6.6` | `.tmp/r02-worktrees/api`, `r02/catalog-api` (`ac68e51`) | Card endpoint, SQL aggregation, revision helpers, backend tests; integrated as `6feeaab` |
| Worker B (Frontend/cache) | `opencode-go/subq-savant-1.4-free` via OpenCode `2.6.6` | `.tmp/r02-worktrees/ui`, `r02/catalog-ui` (`ff9e2b4`) | Catalog card UI/keys/projection/cache tests; integrated as `a4ad69a` |
| Worker C (QA/fixtures/tests) | `opencode-go/subq-savant-1.4-free` via OpenCode `2.6.6` | `.tmp/r02-worktrees/qa`, `r02/catalog-qa` (`1a2aa63`) | Fixtures/oracle, API/DB integration, E2E spec, E2E stabilization; integrated as `5424a20`, `56fd8d2`, `b35f9b7` |

Maximum three delegated agents including descendants was respected; no worker spawned subagents. Main integrated and reviewed each slice serially before commit. All performance measurements were serial with the owner `make dev` process group paused through the verified guard and restored in `finally`.

## 4. Benchmark method and environment
- Harness: `scripts/benchmark/r02/` (test-only parameterized adapter of R01.1), identical protocol across snapshots, `R02_CANDIDATE_REF=b35f9b7…`.
- Host: macOS 26.6.2 arm64, Apple M1 Pro, 16 GB RAM; Bun `1.3.14`; Node `v26.13.0`; Next `16.5.1`; Playwright `1.65.2`; Chromium `159.0.8154.6`.
- Isolated PostgreSQL: container `iserve-r02-postgres`, image `postgres:18.3-trixie`, `127.0.0.1:5546`, `pg_stat_statements` preloaded. Databases `iserve_e2e_r02_before_test` and `iserve_e2e_r02_after_test`; separate scale DBs `iserve_e2e_r02_scale100_test` / `iserve_e2e_r02_scale1000_test`; never the development DB.
- Fixtures: synthetic six-unit/six-scenario/four-account/banner shape (`fixture-parity.json`: identical, 21 tables), simulated auth identities, mock AI/provider/Speech/TTS/storage, SMTP `127.0.0.1:1`, no queue/realtime service. Zero external or mutation requests in measured main rows.
- Cohort: six primary journeys × 20 paired cold/warm repetitions per snapshot (240 observations/snapshot), plus 30 extra cold-only `student_catalog_flow` runs (50 cold total per snapshot; reported separately), plus 5-rep slow-network, reconnect and polling scenarios. Each snapshot: **1,175 rows, 1,175 valid, 0 failed**. Content-ready uses 200 ms settle idle; p95 is nearest-rank over valid samples.
- Reproduced historical step baseline (`67 SQL cold`, `8 data / 2 access`, `8 SQL warm`, `0 data / 1 access`): exact match on re-measured baseline. Journey totals differ from step totals because dashboard (2 data), unit detail (1) and conversation intro (1) are additional steps; historical R01.1 cold journey p95 `1737.41 → 2181.87 ms` (recorded as `1.737 → 2.182`) is a journey-level figure, not the catalog step.

## 5. Mandatory gates
| Gate | Target | Result | Verdict |
|---|---|---|---|
| Cold catalog data GET | ≤2 per normal sample (list + projection) | mean `8 → 2`; max `2`; cohort50 max `2`; 0 failed | **PASS** |
| Cold catalog total SQL | Mean reduction ≥50% vs matched baseline | `67 → 31`, `0.537313` (53.731%) | **PASS** |
| Warm fresh data GET | 0 on normal fresh revisit | `0 → 0`; max `0`; 0 failed | **PASS** |
| Authorization GET | Not increased cold or warm | cold `2 → 2`, warm `1 → 1` | **PASS** |
| Scalability | No SQL/HTTP per card; bounded page | 1 page SQL statement; page rows bounded; 6/100/1000 plans, no temp I/O | **PASS** |
| Latency | Investigate catalog/first click >10% p50 or >15% p95; no unexplained material regression | catalog p50 `194.12 → 168.98 ms` (−12.95%), p95 −4.25%; first-unit detail increase explained/reproduced as deferred detail GET; warm p95 spikes not reproduced; see §7 | **PASS (documented first-click cost)** |
| Security/correctness | All §4 gates pass; no unauthorized data flash | 31/31 targeted probes; E2E 16/16 + 19/19; integration 31/31 + 11/11; full parity no new failure | **PASS** |
| Dataset scale | Deterministic 100/1000 profiling separate from 6-unit sample | 100: 100 total / 90 published / 63 eligible / checksum `e6d82f37…`; 1000: 1000 / 900 / 603 / checksum `c5462820…`; partial last page 3/8; 0 HTTP/SQL per card | **PASS** |
| Index decision | Add only if proven; reversible | **No additive index/migration**; existing indexes sufficient; single statement 0.10–2.58 ms across 6/100/1000 contexts | **PASS** |

## 6. Six primary journeys (mean per complete journey unless p50/p95)
| Journey / condition | p50 ms B→A | p95 ms B→A | Access GET B→A | Data GET B→A | Bytes B→A | SQL calls B→A | SQL ms B→A |
|---|---:|---:|---:|---:|---:|---:|---:|
| `student_catalog_flow|cold` | 1520.55→1497.06 | 1912.06→1632.90 | 8.95→9.00 | 12.00→7.00 | 1,459,331→1,456,515 | 145.85→116.00 | 5.090→4.097 |
| `student_catalog_flow|warm` | 500.52→478.62 | 1309.50→823.26 | 5.00→5.00 | 0.00→0.00 | 11,317→11,348 | 38.00→39.00 | 1.137→1.207 |
| `student_history_flow|cold` | 690.12→654.14 | 754.70→736.58 | 4.10→4.05 | 3.00→3.00 | 736,893→737,596 | 38.30→37.15 | 1.460→1.144 |
| `student_history_flow|warm` | 297.95→261.52 | 376.43→319.81 | 4.00→4.00 | 1.00→1.00 | 6,541→6,542 | 28.00→28.00 | 0.906→0.673 |
| `student_practice_reuse|cold` | 2368.96→2370.80 | 2518.33→2441.28 | 8.00→7.95 | 11.00→6.00 | 1,297,887→1,295,024 | 129.00→98.85 | 4.727→3.652 |
| `student_practice_reuse|warm` | 434.94→461.63 | 1242.24→1226.24 | 5.00→5.00 | 1.00→1.00 | 11,034→11,070 | 42.00→43.00 | 1.336→1.404 |
| `lecturer_overview_flow|cold` | 900.71→859.45 | 927.45→914.25 | 4.00→4.00 | 16.00→16.00 | 740,903→741,642 | 122.00→122.00 | 3.255→3.162 |
| `lecturer_overview_flow|warm` | 423.72→463.36 | 485.11→495.57 | 4.00→4.00 | 0.00→0.00 | 6,757→6,752 | 21.00→21.00 | 0.493→0.516 |
| `lecturer_results_flow|cold` | 722.68→681.20 | 802.64→747.71 | 2.00→2.00 | 5.00→5.00 | 743,886→744,615 | 40.00→40.00 | 1.524→1.557 |
| `lecturer_results_flow|warm` | 228.72→227.35 | 290.56→280.30 | 2.30→2.30 | 1.40→1.20 | 5,218→4,962 | 23.05→20.85 | 0.603→0.497 |
| `lecturer_admin_reads|cold` | 1080.01→1034.02 | 1160.87→1112.05 | 6.00→6.00 | 7.00→7.00 | 840,826→841,634 | 84.00→84.00 | 2.864→2.836 |
| `lecturer_admin_reads|warm` | 589.47→592.51 | 666.00→708.47 | 6.00→6.00 | 0.00→0.00 | 11,450→11,455 | 33.00→33.00 | 0.804→0.886 |

Warm student journeys keep zero data GETs in the catalog (and one required data read in practice reuse). Warm catalog SQL is +1 (`8 → 9`) because the page-scoped revision is computed inside the existing fresh access GET; warm practice SQL is `42 → 43` for the same reason. This is a small, bounded cost of the owner-approved revision design, with no new HTTP request and no authorization GET increase.

## 7. Step residual and first-click cost (cold/warm `student_catalog_flow`)
| Condition / step | p50 ms B→A | p95 ms B→A | Access GET B→A | Data GET B→A | SQL calls B→A |
|---|---:|---:|---:|---:|---:|
| `cold` dashboard | 225.44→227.40 (+0.87%) | 293.13→270.11 (−7.85%) | 1.95→2.00 | 2.00→2.00 | 27.85→28.00 |
| `cold` catalog | 194.12→168.98 (−12.95%) | 230.85→221.05 (−4.25%) | 2.00→2.00 | 8.00→2.00 | 67.00→31.00 |
| `cold` unit_detail | 110.55→148.52 (+34.35%) | 188.71→162.25 (−14.02%) | 2.00→2.00 | 1.00→2.00 | 26.00→32.00 |
| `cold` conversation_intro | 866.35→870.93 (+0.53%) | 936.21→914.41 (−2.33%) | 2.00→2.00 | 1.00→1.00 | 18.00→18.00 |
| `cold` back_to_dashboard | 95.75→87.73 (−8.38%) | 416.84→122.92 (−70.51%) | 1.00→1.00 | 0.00→0.00 | 7.00→7.00 |
| `warm` dashboard | 101.17→91.68 (−9.38%) | 148.76→120.35 (−19.10%) | 1.00→1.00 | 0.00→0.00 | 7.00→7.00 |
| `warm` catalog | 95.35→101.84 (+6.81%) | 176.14→117.27 (−33.42%) | 1.00→1.00 | 0.00→0.00 | 8.00→9.00 |
| `warm` unit_detail | 96.09→97.93 (+1.91%) | 112.32→137.79 (+22.68%) | 1.00→1.00 | 0.00→0.00 | 8.00→8.00 |
| `warm` conversation_intro | 81.79→79.44 (−2.87%) | 857.77→117.78 (−86.27%) | 1.00→1.00 | 0.00→0.00 | 8.00→8.00 |
| `warm` back_to_dashboard | 86.19→90.77 (+5.31%) | 877.86→404.95 (−53.87%) | 1.00→1.00 | 0.00→0.00 | 7.00→7.00 |

- **Historical residual:** R01.1 cold journey p95 was `1737.41 → 2181.87 ms` (`1.737 → 2.182` in the task convention). The re-measured baseline journey p95 is `1912.06 ms` and candidate `1632.90 ms`; the catalog step p95 residual is `230.85 → 221.05 ms` cold and `176.14 → 117.27 ms` warm. Step and journey values are kept separate; no 75% latency-claim is inferred from GET reduction.
- **First-click investigation (`latency-investigation.json`):** cold unit_detail p50 increase is reproducible (`+34.35%` at n=20; `+24.50%` in a 5-rep equal comparison) and matches the moved full-detail GET: baseline cold catalog had fetched all 6 details eagerly, while R02 fetches the clicked unit's detail once (`data 1 → 2` includes projection, `SQL 26 → 32`). The catalog step is faster by `25.14 ms` p50 in the paired sample; catalog + first-unit summed p50 `304.67 → 317.50 ms` (+4.21%) at n=20 and `330.79 → 317.31 ms` (−4.08%) at n=5; SQL `93 → 63`, data GET `9 → 4`.
- **Warm p95 investigation:** the 20-pair warm unit-detail p95 spikes (`+22.68%` catalog flow, `+17.55%` practice reuse) were repeated with 5 equal pairs: p50/p95 were lower (`103.15 → 91.44 / 117.18 → 100.73 ms` and `100.66 → 96.77 / 101.56 → 97.01 ms`), with identical requests/SQL/bytes (`0 data, 1 access, 8 SQL, ~2317 B`). They were sampling tail variance, not a reproducible R02 regression. No material unexplained regression remains.

## 8. Cold-50 cohort, supplementary probes, resources and scale
- **Cold-50 cohort (20 paired + 30 extra cold, separate):** p50 `190.25 → 164.10 ms`; p95 `292.81 → 223.71 ms`; mean `200.45 → 165.71 ms`; settled p50/p95 `419.98/520.95 → 391.20/471.96 ms`; data `8 → 2`; access `2 → 2`; SQL `67 → 31`; JSON data bytes `7314 → 3241`; total bytes `35,970 → 31,995`; 50/50 valid both.
- **Slow network (5 reps):** student catalog cold p50 `4720.50 → 4216.25 ms`, warm `1198.72 → 1194.26 ms`, data `8 → 2` cold, SQL `67 → 31` cold, `8 → 9` warm; lecturer overview cold/warm `4246.27 → 4264.58` / `1335.19 → 1330.08 ms` (unchanged requests/SQL).
- **Reconnect (5 reps):** student initial load p50 `505.37 → 450.16 ms`, p95 `606.26 → 495.46 ms`, SQL `67 → 31`; offline revisit `0` access/data/sql; recovery p50 `2244.50 → 1800.97 ms`, p95 `2419.78 → 1846.41 ms`; lecturer recovery `2534.97 → 2538.47 ms`.
- **Polling:** pending initial `455.32 → 431.75 ms`; pending→terminal `869.69 → 834.51 ms`; post-terminal quiet window `0` requests both; errors 0.
- **Targeted correctness/security (5 reps):** `31/31` passed: warm authorization freshness, validation failure hides cache, availability revocation/restore, history cursor/filter reset, TTL expiry/revalidation, warm catalog batching, warm practice batching.
- **Resources:** app RSS baseline/peak `329,872/394,624 KB → 322,224/379,536 KB`, CPU utilization `13.94% → 13.46%`; PostgreSQL mem `878,026,752 → 876,367,872 B`, CPU `8.81% → 8.69%`. No material CPU/RAM regression.
- **Scale:** main benchmark uses six equivalent units only. Separate profiling datasets: 100 units (90 published, 63 eligible, 93 added, checksum `e6d82f37c20de07de3dcdc839253ca54d48c418757495b6fed6a4cbe40e38bf8`, last page 3/11); 1,000 units (900 published, 603 eligible, 993 added, checksum `c546282093ac8ffeab76444c3ac1fb67d0ecee53b6e4e4d6c7ff5242fafb5c6e`, last page 3/101).
- **Index decision:** no additive index or migration. Existing indexes suffice; single-statement candidate plans return bounded 1–6 rows with zero temp reads and 0.10–2.58 ms execution across 6/100/1,000 contexts (full details in `index-decision.json`).

## 9. Verification gates and evidence
| Gate | Target | Result | Verdict |
|---|---|---|---|
| Targeted unit/component | All R02 + R01.1 cache/auth regression tests pass | 12 files, **156 pass, 0 fail**, 1,479 expect calls | **PASS** |
| API/DB integration (real isolated PostgreSQL) | Old and new contracts, statement instrumentation | catalog **31 pass / 0 fail** (620 expects); access regression **11 pass / 0 fail** (131 expects); `pg_stat_statements` enabled | **PASS** |
| E2E | Catalog/practice/security/freshness/navigation + R01.1 suites | R02 **16/16**; R01.1/security regression **19/19** | **PASS** |
| Quality | Lint, typecheck, OpenAPI/contracts, production build | lint **0 errors, 2 pre-existing warnings**; typecheck pass; contracts:verify pass (OpenAPI valid, 10 pre-existing Redocly warnings); candidate build pass (`xgEDnL_s8XOfVVrhSC6DR`) | **PASS** |
| Full unit parity | Same command/env both snapshots; compare failure IDs/types/skips | baseline **1406 pass, 2 skip, 56 fail, 3 errors** (1464 tests/153 files); candidate **1523 pass, 2 skip, 56 fail, 3 errors** (1581 tests/158 files); **failure IDs identical 56/56**, no new failure, +117 new tests across 5 files, no required skip | **PASS** |
| Integrity | Historical checksums, fixture parity, no external/provider calls | historical **107/107** entries unchanged, 0 mismatches/missing; fixture parity `identical: true`; 0 provider/external requests; snapshots clean; app source + pinned deps unchanged | **PASS** |
| Benchmark | All R02 numeric gates on frozen candidate | 1,175 valid rows/snapshot, 0 failed; all `r02HardGates` pass | **PASS** |

Inherited full-unit failures are unchanged (mostly styling/auth/realtime pre-existing failures; e.g. `student-views.test.tsx` same failure ID at candidate line 360 vs baseline line 331). No historical test or evidence was edited.

## 10. Limitations, residual risks and rollback
- **First-click cold detail cost** is explicitly measured and accepted: one detail GET and 6 SQL move from the catalog prefetch to opening a unit; warm detail remains cache-reused. This is visible in catalog + first-unit totals (SQL still 32% lower; data GETs 56% lower).
- **Warm catalog SQL +1** (`8 → 9`) is the page-scoped collection revision query inside the existing access validation; it replaces no mandatory auth guard and adds no HTTP request. Warm authorization GET stays 1 and warm data GET stays 0.
- Real providers, realtime gateway/queue scaling, staging/pilot telemetry and R03–R08 are out of scope; measurements use deterministic synthetic fixtures, mock providers and local isolated PostgreSQL. No production or development database was modified. Scale profiling is separate from the primary six-unit cohort.
- **Rollback:** revert local commits `b35f9b7`, `2acbd18`, `56fd8d2`, `5424a20`, `6586db3`, `a4ad69a`, `6feeaab` and `6d2726e` (or squash-equivalent) on `caching-refinement`; there is no DB migration/index to undo. Owner dev is restored; no deployment/push/PR performed.
- **Cleanup:** R02 worktrees (before/after/api/ui/qa), worker branches, `iserve-r02-postgres` container and run temp directories were removed after evidence preservation; `task.md` and historical evidence were preserved. Owner `make dev` restored 13/13 processes, ports `3002,3003`, health `200` (`cleanup-audit.json`).

## 11. Evidence locations
All under `docs/chore/caching-refinement/r02-evidence/`:
- Benchmark: `raw-observations-{before,after}.csv`, `endpoint-totals-{before,after}.csv`, `raw-system-{before,after}.csv`, `access-batching-{before,after}.json`, `measurement-run-{before,after}.json`, `aggregate.json`, `measurement-execution.json`, `environment.json`, `benchmark-run.log`, `dev-server-pause.json`, `dev-server-restore.json`, `latency-recheck/`, `latency-investigation.json`.
- Correctness/security: `targeted-scenarios-after.json`, `e2e-r02-summary.txt`, `e2e-regression-summary.txt`, `integration-catalog.log`, `integration-access.log`, `targeted-unit.log`, `full-unit-{baseline,candidate}-summary.txt`, `unit-failures-{baseline,candidate}.txt`, `unit-parity.json`, `test-verification.json`.
- Quality/integrity/fixtures: `build-candidate.log`, `fixture-parity.json`, `fixture-manifest-before.json`, `historical-manifest-before.txt`, `historical-integrity.json`, `source-integrity.json`, `verify-integrity.log`, `query-plans.json`, `query-plans-{6,100,1000}.json`, `scale-fixture-{100,1000}.json`, `index-decision.json`, `cleanup-audit.json`.
- Harness reproduction: `scripts/benchmark/r02/README.md`.
- Plan/closure: `docs/chore/caching-refinement/r02-plan.md`, this file; ADR: `docs/DECISIONS.md` ADR-100; architecture: `docs/ARCHITECTURE.md`.
