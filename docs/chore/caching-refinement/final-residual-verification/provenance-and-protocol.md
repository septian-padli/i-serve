# Provenance, Candidate Identity, and Frozen Protocol
**Campaign:** `final-residual-verification-20261223` · **Branch:** `caching-refinement` · **Date:** 2026-12-23 (WIB)
**Owner decision:** 6C (session-authorized; not separately defined in repository docs before this campaign)
## Candidate and reference identities
| Role | Commit | Tree / note |
|---|---|---|
| Repository HEAD / preparation reference | `6504afe4b84e409d4717eaf049de96d67f21d6324ae1de2f98455567de3f7b0c` | Tree `e6da7d39833424040a97ee6a2e36e7ddf794bf071b75c67c7482088526d6a93a`; branch `caching-refinement`; clean, upstream +0/-0; git object format sha256 |
| Previous measured candidate | `25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178` | Tree `6e0c203200cc701e1ce9739a36f348d6d224f9ca1baa795cb794a3ece036ce47`; ancestor of HEAD; `25a04e08..6504afe` is documentation-only (`docs/chore/caching-refinement/final-performance-acceptance/**`) |
| Baseline B | `bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f` | Tree `2ee33409d1ba8986a2bc730dcdcf6ec47803699766c5ee29eef869049c23c486` |
| Historical candidate C | `cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d` | Tree `afce72c5864d1ceea8916aec53b7c0e1a827a92a833c42b059b471459f00709c` |
| Previous candidate F | `13d7f482a89a69a1d98a39a5a5c85d5d588d8d8c2d3df109d67428c60dd8d1c7` | Tree `6e93444a40a813d1b95a3fbce43c876332ee56670d01a285a5a83402fd66aeb6` |
| R05 baseline | `f4e7c914537e99bfbfc3c5985b0355cc3fd7217c6ae3d4301a0d2004340945f8` | Documented R05 baseline (`docs/chore/caching-refinement/r05-closure.md`) |
## Integrated candidate delta (working tree on 6504afe)
| File | Change | RV | Runtime impact |
|---|---|---|---|
| `e2e/r02-catalog.spec.ts` | +168 lines; 4 new deterministic Playwright tests | RV-06 | Test-only; no app runtime source change |
| `scripts/benchmark/r06/media-reuse-bench.ts` | -2 lines; removed unused `now` declaration/assignment | RV-08 | Dead-variable removal only; no measurement semantics |
| `docs/chore/caching-refinement/final-residual-verification/**` | New campaign documentation/evidence | RV-09..RV-12 | Documentation only |
- Tracked modification patch SHA-256 (without docs): `05f451795e0be6bc495b33f4517358c077fee07e041ef2ec345b4a912457541d`.
- `git diff --name-only HEAD -- src/` = 0 files; `scripts/benchmark/r04` and `scripts/benchmark/r05` = 0 files. `HEAD:src` tree `75a95c42236f338ad0845f464decfdcb8c8318c755e867ae43331d6393fa0b90`.
- **Runtime equivalence:** current working tree `src/` is byte-identical to `25a04e08` and to `6504afe`; `6504afe` differs from `25a04e08` only in documentation. R04/R05 harness scripts are unchanged. Therefore previous formal R04/R05 + regression evidence remain bound to the same runtime source; new measurements ran against unchanged runtime source.
- **CASE definitions used by this campaign (per owner 6C):** **CASE A** = no runtime source changes (docs/tests only): verify runtime equivalence and reuse valid formal evidence; **CASE B** = test/benchmark tooling changes: judge measurement-semantics/evidence validity impact; **CASE C** = application runtime changes: invalidate affected evidence and rerun required regression/formal confirmation. This campaign is **CASE A for application runtime** plus a **CASE B non-semantic** benchmark-script dead-variable removal (`scripts/benchmark/r06`, not used by R04/R05 scoring); no formal measurement semantics changed.
- Build note: R05/R04 snapshot builds were made from exact refs for measurement; no production build gate was rerun for the test-only delta (runtime source unchanged). Baseline B requires the documented temporary type-only annotations in `scripts/benchmark/caching-closure/{evaluate,integration}.test.ts` for build; patch applied only to the temporary `.tmp/r04-worktrees/before`, then restored byte-for-byte before measurement (worktree status clean).
## Previous evidence integrity and applicability
- Previous private evidence `$HOME/i-serve-evidence/final-performance-acceptance-20261223/`: `SHA256SUMS` has 172 entries; `shasum -a 256 -c` verified **172/172 OK**. Previous evidence directory was not modified.
- New private evidence: `$HOME/i-serve-evidence/final-residual-verification-20261223/` (isolated; checksum manifest generated at close).
| Previous evidence | Applicability now | Reason |
|---|---|---|
| Formal R04 B vs 25a04e08 strict PASS (n=30; 16/16 mandatory, 5/5 historical required, 3/3 supplementary, integrity 16/16) | REUSABLE_WITH_VALID_PROVENANCE | Runtime source and R04 harness unchanged; 25a04e08 -> 6504afe docs-only; integrated delta test/benchmark-script only |
| Combined regression G01-G18 (unit 2175/4/0, integration 57/2/0 t1/t2, E2E 158/0/0, build/artifacts, evidence gate) | REUSABLE for unchanged runtime; targeted new checks executed for changed test/script | No app runtime/config/contract change; new E2E spec/static/contract checks run |
| R05 scale-6 targeted/db-flow (previous campaign) | REUSABLE + fresh scale-6 included in new run | Runtime/R05 scripts unchanged; new run executed scales 6/100/1000 |
| R05 scale-100/1000 | PREVIOUSLY MISSING / now executed on HEAD runtime | Previous attempt failed from unseeded scale DBs; new run seeded and verified |
| Counterbalanced supplementary previous campaign | HISTORICAL supplementary; new pre-registered confirmation executed | Small samples/order/environment residual |
| Historical F1 B-vs-C INVESTIGATE | PRESERVED unchanged | Decision 2A; not rewritten or relabeled |
| Historical R05 aggregate D02 UNVERIFIED | PRESERVED unchanged | D02; replacement evidence does not retroactively verify historical aggregate |
| Source integrity (historical R08 manifest checks) | Historical preserved; worktrees verified clean/exact refs | No historical file modified |
## Frozen latency confirmation design (pre-registered before execution)
- Harness unchanged: `scripts/benchmark/r04/balanced-diagnostic.ts` (diagnostic only; never passed to acceptance evaluator). Baseline B; candidate ref `6504afe` (runtime-identical integrated candidate).
- Catalog: `--journey student_catalog_flow --reps 12 --rounds 4` → 16 blocks (ABBA/BAAB/ABBA/BAAB), 8 blocks/arm, 96 warm journeys/arm, 480 warm step rows/arm. Primary warm journey p50 (reference ≤+10%); secondary journey p95 (reference ≤+15%), per-step p50/p90/p95/max, band counts, block p50s, SQL/access/request means, cold p50 environment control. Exact block-label permutation on block p50 (two-sided; all 12,870 / 70 label assignments enumerated); bootstrap Python `random.seed(20261223)`, 10,000 pooled per-journey resamples within arm, percentile 2.5/97.5, secondary descriptive only (ignores block pairing).
- Practice: `--journey student_practice_reuse --reps 8 --rounds 2` → 8 blocks, 4 blocks/arm, 32 warm journeys/arm, 160 warm step rows/arm; same metrics.
- Fixed sample; no interim peeking/optional stopping; no rerun-to-favorable. Invalidation: block exit != 0; failed rows >0 or totalRows != validRows; non-200; settleTimedOut; missing step index; commit mismatch; fixture parity not identical; warm request/SQL/access means off expected (catalog 2.0/7.8/1.0; practice 2.0/8.6/1.0).
- Execution note: attempt 1 was interrupted by the tool's 300 s background deadline after 4 valid blocks; it was preserved as `balanced/catalog-confirm-interrupted-attempt1` and excluded. Attempt 2 ran the full pre-registered 16 blocks with a 1900 s job deadline; practice ran the full 8 blocks. No result was selected by outcome.
## Offline controls
See [offline-verification.md](offline-verification.md). Summary: `.env.local` + `tests/setup/offline-ai.ts` mock modes; R04/R05 `serverEnvironment` forces mock AI/storage, queue dispatch off, SMTP `127.0.0.1:1`, loopback DB/HTTP; `externalRequests` empty in balanced raw data; process-scoped `sandbox-exec` loopback-only egress profile used for installs, builds, fixture seeding, R05 db-flow/recompute/plans, static checks; limitation where `ps` is blocked by `sandbox-exec` (R04 browser measurement, E2E, contracts:test ran with application-level offline controls, not OS network isolation).
