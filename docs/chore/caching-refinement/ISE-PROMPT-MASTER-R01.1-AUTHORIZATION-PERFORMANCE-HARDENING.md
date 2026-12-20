# Master Task — R01.1 Authorization Performance Hardening

## 1. Mission and binding owner decisions

You are the implementation lead for AI English Learning (i-serve), repository `septian-padli/i-serve`. Execute R01.1 end to end on branch `caching-refinement`. R01.1 is the authorized, narrowly scoped final refinement of R01: reduce authorization round trips and database work while retaining every security, correctness, caching and academic guarantee of R01.

R0 is COMPLETE. R01 implementation was reported COMPLETE at application candidate `74dd355`, with a documented authorization-performance tradeoff awaiting owner acceptance. Preserve those historical reports and evidence; do not claim R01.1 COMPLETE until the gates below pass. R02–R08 are out of scope.

The owner has explicitly approved:
1. Coalescing per navigation and authenticated scope, with minimal bounded batching; no reuse of completed authorization across revisits or session changes.
2. Frontend batching and optimization internal to existing access endpoint if supported by profiling; no database schema migration or unrelated backend optimization.
3. Strict fail-closed, no authorization TTL or grace period; only combine fresh validations in the same valid context.
4. On BOTH warm student catalog and warm student practice journeys, reduce mean access GETs at least 50% AND mean SQL calls at least 30% versus matched baseline. Measure other journeys; no security regression or unexplained material performance regression. If targets fail, do not claim full completion.
5. Full six-journey benchmark, 20 paired cold/warm repetitions per journey on both `74dd355` and final candidate, plus targeted slow-network/reconnect/security verification. Serial measured workloads.
6. Strict risk-based verification plus residual R01 gaps: targeted unit, API/DB integration, security E2E, lint, typecheck, contracts, build PASS; full unit parity and relevant historical failure attribution; investigate new dependency-hooks warning without disabling rule.
7. Main OMP exact model `9router/fr/deepseek/deepseek-v4.1-flash`; every delegated OMP/OpenCode worker AND descendant uses `opencode-go/subq-savant-1.4-free`. At most two concurrently active delegated agents TOTAL, including descendants. Separate frontend/backend worktrees; main owns integration and serial benchmark.
8. Local isolated test DB, synthetic fixtures, mock providers and storage, pause/restore verified project-owned dev process only as needed. Local commits per verified slice. No push, PR, deployment or modifications to development databases.

Routine implementation, testing, documentation and authorized local commits require no further approval. Never weaken authorization to achieve a request-count target. Stop only the unsafe or genuinely out-of-scope action, preserve evidence and continue independent safe work. Report real blockers, never fabricate success.

## 2. Repository context and boundaries

Verify actual branch, HEAD, working-tree status and ancestry. Resolve full refs via Git:
- pre-R01 historical baseline `e7d3696`;
- initial R01 snapshot `7941076`;
- R01.1 baseline `74dd355` (application candidate);
- historical R01 reporting commits `47e5433`, `43ab04d` if present. Verify actual HEAD rather than assuming those are latest.

Preserve owner-owned edits: historical run left deletion/untracked changes to master prompt files. Do not reset, rebase unrelated branches, overwrite user edits, commit unrelated files, force-checkout or force-push. Worktree integration may use reviewed local commits/cherry-picks; no merge into other project branches.

Read applicable AGENTS.md, project docs, requirements, coding/testing instructions and:
- `docs/ISE-ROADMAP-CACHE-OPTIMIZATION.md`
- `docs/chore/caching-refinement/{r0-closure,r01-closure,baseline-evidence,implementation-plan,post-execution}.md`
- `docs/ARCHITECTURE.md`, `docs/DECISIONS.md` (ADR-097/098 and relevant sections)
- existing access contract, route/service/repository/identity guards and DTOs, query foundation, `useAuthorizedQuery`, coordinator/in-flight dedup, scoped provider/keys, query options, access client and covered student/lecturer routes. Discover exact paths; do not assume implementation from reported descriptions.
- existing `scripts/benchmark/{r0,r01}/`, `r0-evidence/` and `r01-evidence/` and relevant tests.

Preserve R0 AND R01 historical documents, raw/aggregate evidence, and benchmark results byte-for-byte. Capture hash manifest and verify at final gate. Do not overwrite fixed historical output paths when invoking harnesses; use a new parameterized adapter/copy with separate output. Keep existing pinned TanStack Query dependency and balanced data TTL (45s default, 180s published/banner, 20s progress/lecturer management, 45s history/finalized safe summary, 300s inactive GC). TTL is for data only; authorization is fresh. Do not add dependencies or persistence, Redis, new provider, new endpoint or general API redesign. Preserve no-store, credentials/session semantics, role/status/revocation/eligibility checks, data allowlist, revision matching, safe finalized summaries, polling, pinned-attempt policy, ETag/If-Match, dirty draft and local invalidation. No migrations, schema/index changes, broad R02 catalog SQL/fan-out/summary, R03 distributed or worker invalidation, R04–R08 changes.

### Historical signal, not a substitute for profiling

R01 closure used 20 paired reps and six journeys. Its candidate warm means and medians (baseline for this task; see actual raw evidence):
| Warm journey | Data GET | Access GET | SQL calls | p50 ms |
|---|---:|---:|---:|---:|
| student_catalog_flow | 0 | 10 | 61 | 515 |
| student_history_flow | 1 | 4 | 28 | 284 |
| student_practice_reuse | 1 | 10 | 72 | 499 |
| lecturer_overview_flow | 0 | 4 | 21 | 463 |
| lecturer_results_flow | 1.2 | 2.15 | 22.2 | 238 |
| lecturer_admin_reads | 0 | 6 | 33 | 579 |

R01 initial vs final also showed slow-network warm catalog p50 421→1224 ms. Distinct resource validation requests were not merged; identical concurrent requests reportedly already deduped. Existing GET /api/v1/me/access accepts unit/scenario/banner/result IDs (reported max 20 per category — verify actual contract), returns authorized availability/finalized booleans and opaque revisions, not content/existence detail. Verify actual code and call graph before changing. Do not assume there is a backend N+1 or that every request can be merged; prove via request/SQL evidence. Do not treat the historical benchmark as fresh matched baseline.

## 3. Orchestration and worktree ownership

Verify actual OMP/OpenCode availability and model names. Use actual documented installed invocation, no invented CLI flags. Main retains decisions, shared interface/contract, shared test/harness/config, Git integration, lockfile and final evidence/docs. At most two active delegated agents including descendants. If unavailable or workers time out, obtain usable progress and safely continue serially; record actual orchestration. Do not keep retrying failing delegation. No worker processes or heavy parallel jobs during measurement.

Phase sequence:
0. Preflight, root cause profiling and baseline.
1. Design/contract freeze by main (coalescing and backend semantics, ownership and tests).
2. Parallel worktrees from same safe verified foundation/ref: suggested `r01.1/frontend` and `r01.1/backend`. Pick unused names. Assign actual disjoint paths and isolated fixtures/ports. No simultaneous edits to shared contract, API client interfaces, lockfile, docs/harness or test config. No parallel DB-heavy tests on the same DB or resource-constrained host. Main integrates common changes or resolves shared dependencies serially.
3. Reviewed integration (main), verification, iteration.
4. Serial matched before/after benchmark, target gate, final source identity and evidence.
5. Closure/report, local verified commits, cleanup and restoration.

Workers report exact changed paths, local commits, failing reproducers, tests, risks and performance mechanism; main reviews each and integrates only safe verified scope. Backend worker must not rewrite an already-efficient path without evidence. Catch integration bugs through end-to-end tests, not only worker-local tests.

## 4. Phase 0 — Preflight, baseline and root cause

- Inspect Git, runtime/tool versions, actual process ownership, existing harness flags, project coding/test docs. Record approved decisions, path ownership, baseline SHAs, reproducible commands, risk matrix, rollback and thresholds in new `docs/chore/caching-refinement/r01.1-plan.md`.
- Create detached baseline worktree at `74dd355` with frozen dependencies; compare full unit suite on clean baseline and eventual candidate under identical command/environment. Preserve relevant previous logs if available. Reproduce and attribute relevant inherited failures against `7941076` and `e7d3696` when needed; a failure existing on 74dd355 may have been introduced in R01 and cannot automatically be called unrelated. Record sanitized test IDs, errors, skips and cause, not just counts. Do not fix unrelated legacy failures.
- Create ONLY dedicated test/e2e-named local DB(s), unique ports, verified targets, six published visible units and identical synthetic data shape using existing benchmark fixture. No use/reset of existing dev/unknown/staging DB or real accounts. Align effective E2E lecturer bootstrap credentials, verify student/lecturer login. Mock AI/Speech/TTS/live/evaluator/storage, prevent actual paid/external requests and SMTP. No production credentials or sensitive evidence. Preserve fixture parity via counts and table hashes.
- Profile baseline on production build: trace actual /me/access request initiators, category/resource counts, navigation scope, timing, concurrent vs sequential arrivals, duplicate/overlap, batch capacity, failed/aborted requests and dependency chain. Inspect actual endpoint route, identity query/guard and resource DB calls. Use isolated pg_stat_statements and safe targeted instrumentation to attribute costs (do not log IDs or private SQL values; distinguish aggregate DB metrics vs per-request causal proof).
- Capture full matched baseline benchmark once under frozen harness protocol (or before/after consecutive serial measurement after implementation, with pilot profiling now). Distinguish network/DB overhead, correctness-required independent validation, avoidable duplicates/waterfalls and artifact. Define candidate changes based on this evidence, not speculation.

## 5. Phase 1 — Shared design contract (main)

Before parallel implementation, define/test how fresh validation belongs to an authenticated account+role+session generation AND current navigation/validation epoch. Bind each subscriber to exact resource kind, identifiers, relevant revision/availability requirements and fresh trigger. Never use TTL, previous cached boolean, cached /me, old router/SSR data or cached completed result to authorize a new revisit. Same URL revisited after leaving, reconnect/resume requiring validation, sign-out, account/role/session change or relevant mutation/revocation starts a new appropriate validation context. Do not join a request whose valid fresh validation window began before the new epoch. Preserve existing semantics for pinned in-progress attempts and typed resource eligibility. No relaxation of authorization lifetime.

Stable contract: queue requests arriving within the same eligible fresh context, dedup identifiers, partition by account/role/session generation, navigation epoch and semantically compatible validation needs. Use minimal measurable scheduling window (prefer same-turn/microtask if sufficient; otherwise tiny bounded window justified by profiling; no long fixed delay). Flush immediately as appropriate when capacity reached; cap queued items, batch size (actual per-category limits), encoded GET URL length and in-flight concurrency. Split oversized legitimate requests safely; never truncate identifiers, silently drop validation, introduce retries/loops, or widen resource scope. Avoid unbounded queue and timer leaks.

Map result by typed resource identity and exact requested generation/revision. Unknown/missing/malformed/denied/unavailable/mismatched response fails closed for affected subscriber. Unauthorized response never authorizes another resource; partial success must not implicitly grant denied members. On transport/auth failure, preserve whole-scope/account-level vs resource-level error semantics; hide restricted payload while pending, offline, denied or error. Cancel/invalidate old scope/generation and ignore late completions even when fetch cannot be aborted. One caller aborting must not abort another active subscriber; if all subscribers leave cancel/clean appropriate pending work. On generation change prevent stale queued or in-flight requests from being dispatched/applied. No completed authorization reuse beyond the logical validation that obtained it. Never weaken no-store/session guards/cache security to obtain lower request counts.

Decide interface and file ownership; preserve existing endpoint wire contract, limit, no-store response and deny semantics. Main updates any needed shared interface and tests before workers branch; no new endpoint or contract expansion is authorized. Reuse existing query/typed access transport and auth scope rather than parallel auth systems. Prove the observed context and timing rules in tests.

## 6. Phase 2 — Implementation slices

### Worker A: frontend authorization coalescing

Own actual access coordinator, access client usage, scoped-queries hook, related query feature-local tests and minimal consuming-view edits where profiling shows necessary. Confirm paths with main.
- Implement scoped navigation-aware batching/dedup with bounded minimal scheduling, typed response demultiplexing and per-subscriber cancellation, no auth TTL or new persistent storage. Reuse fresh in-flight work only for compatible current context; never reuse old authorization after new revisit/session/mutation. Honor abort using AbortSignal without poisoning a shared batch.
- Identify and remove avoidable waterfalls by registering independent checks together or parallelizing compatible requests; do not move validation after rendering restricted data, preauthorize unrequested resources, or interfere with dependent validations. Preserve cache/data TTL, localized safe background refresh, restricted pending/retry/error hiding, revision-driven eviction and all existing mandatory checks.
- Validate navigation/focus/resume/reconnect and active attempt lifecycle; maintain local mutation invalidation, no worker or distributed events. Ensure existing direct error handling and account logout cross-tab clear work with coordinator.
- Investigate reported dependency spread warning (`validationDeps` in `scoped-queries.ts`) and actual dependency correctness. Use stable canonical dependencies and appropriate regression tests; no hook lint disable, no hiding warning with an unsafe empty deps array. Do not fix unrelated pre-existing warnings.
- Add unit/regression tests for batching, split/limit, incompatible scope, errors, cancellation and generation races. Run target unit tests and lint, commit verified frontend slice locally.

### Worker B: backend internal authorization work

Own existing /api/v1/me/access handler and its resource validation service/repository, internal query logic, dedicated API/DB integration tests. Actual paths assigned by main. Preserve contract and all current guards.
- Profile current queries for account/role/status and requested resource categories. Only if evidence shows avoidable duplicate calls, batch DB lookups within the current authoritative request, reuse the verified identity within that request where semantically equivalent, avoid per-ID round trips where safe. Use current schema, relationships and domain checks; return equivalent availability and opaque revision per ID. No global identity cache, cross-request memoized authorization, schema/index migration, generic SQL tuning or disabling validation.
- Respect existing max per-category, encoded query/parser limits, invalid/empty/unknown/duplicate input semantics, authorization checks, account status, publication/version/availability, per-role visibility, assessment finalized/withheld rules and existing no-store/deny-by-default behavior. Preserve safe handling of nonexistent or unauthorized resource without existence/detail leakage. Mixed permitted/denied IDs must be evaluated individually; reject malformed input via existing contract. Ensure logically consistent reads under concurrent mutations as required by current policy; no weaker read consistency or new TOCTOU grant.
- For each optimized path, demonstrate semantic parity with actual API/DB tests on isolated PG, including oversize, roles, unknown IDs, denied records, revision change, revoke/unpublish, mixed batch and all required query categories. Show query/latency evidence for old vs new handler at representative one/many resource counts; do not claim improvements from source count alone. If existing batch internals are already efficient, keep them and document the evidence rather than refactor.
- Run target integration/unit/lint and contract checks as appropriate; commit verified backend slice locally.

## 7. Phase 3 — Integration and strict verification

Main reviews disjoint diffs, cherry-picks/integrates verified slices locally, resolves interface compatibility and adds missing tests. Capture actual task and test commands. No changes to historical docs/evidence or unrelated owner files. Repeat relevant gates after final code change.

Required unit/security/API/DB/E2E cases (use existing production-path guards and isolated real test DB for API/DB cases, not mocked authorization as proof):
1. Same valid scope/epoch overlapping/disjoint compatible consumers share batch; typed IDs dedup and correct revision/availability mapping. Multi-category IDs, limits/URL cap/split/capacity, no dropped members or unbounded scheduling. A genuinely independent later required check remains fresh.
2. Different account/role/session/nav generation never share; navigate away/back, rapid route/parameter changes, focus/resume/reconnect, late response after switch/logout/revoke, queued requests discarded. Old cached results cannot display unauthorized restricted data. Cache remains memory-only.
3. One subscriber cancel vs all cancel, disconnect, abort before/after flush, out-of-order success/error, queue cleanup, timeout, no unhandled rejection or retry storm; report expected cancellation separate from failed journey. No stale result applied to new epoch; no cancellation leakage.
4. Mixed permitted/denied/unknown/unpublished/disabled/withheld resource responses, wrong/missing revision, malformed/partial payload, 401/account-403/resource-403/404, offline/denied/error/recovery. No false grant, no stale restricted UI/DOM or unauthorized action during pending; no information leakage. Real multi-session lecturer revoke/unpublish/disable mutation followed by warm student revisit; preserve pinned active attempt behavior and authoritative new-start denial.
5. Actual API/DB integration for endpoint authorization by student and lecturer, all supported resource types, batch limit, response equivalence and existing guard/no-store contract; verify SQL counts for actual backend if modified. Safe retry after recovery must revalidate, never reuse old success.
6. Existing R01 regressions: logout A→B/cross-tab logout/role transition, cursor/filter/load-more and rapid search, practice reuse, finalized summary vs fresh sensitive result, pending→terminal/withheld/failed polling and stop, local mutation invalidation, ETag/dirty draft readiness, safe background refresh. Re-run relevant R01 E2E suites (auth-guards, banners, r01-access-api, r01-caching if present) plus new targeted cases. Do not expand into R03 distributed/worker infrastructure or real paid services.
7. Resolve relevant R01 verification gap: explicit API/DB integration evidence (not only contract static check or unspecified E2E); run full unit suite on clean 74dd355 and candidate, match failures/errors/skips and attribute relevant inherited failures against 7941076/e7d3696 where needed. Existing unrelated reproducible failures may remain documented; R01/R01.1-related defects must pass targeted tests. No new fail/error/skip; no weakened assertions/guards or blanket acceptance of prior counts. Investigate dependency-hooks warning without suppressing rule.

Mandatory lint, typecheck, existing contract verify/generation if applicable, production build, target unit, API/DB integration, security E2E and full unit matched comparison. Discover real repo commands/scripts. Record PASS/FAIL/BLOCKED/NOT RUN and exact evidence. No required checks may be silently waived. If necessary profile debugging and rerun safe tests, fix in-scope issues and iterate. No unrelated legacy cleanup.

## 8. Phase 4 — Benchmark and numeric acceptance

Reuse R01 harness in new `scripts/benchmark/r01.1/` adapter or repository-equivalent with explicitly separate `docs/chore/caching-refinement/r01.1-evidence/` output. Do not overwrite R0/R01 evidence or modify historical reports/scripts in place. Keep original comparable journey protocol, meaningful-content assertions, timing, settle, warm-up, workload script and classifications; extend with coalescing telemetry/targeted scenarios separately. Record deviations and comparable conditions. Do not adjust benchmark code to hide authorization calls, artificially make requests arrive simultaneously, exclude failed attempts, loosen content assertions or skip mandatory validation.

Run frozen production builds at baseline 74dd355 and exact committed candidate, independently installed frozen lockfiles, identical synthetic fixture state, environment/browser/host/network/ports and scoped pg_stat_statements. Capture source/lock SHA and fixture parity. No delegates/builds/other heavy jobs during measurements. If pausing dev process, verify owner/project process group, original command/cwd/ports/config without secrets; prefer safe existing harness approach, reliable try/finally/trap restore on success/failure. Never stop unrelated services or touch dev DB. Confirm original processes/health.

Six primary R01 journeys, identical registered steps: student_catalog_flow, student_history_flow, student_practice_reuse, lecturer_overview_flow, lecturer_results_flow, lecturer_admin_reads. 20 valid independent paired cold/warm repetitions per journey per ref; warm same context navigates away/back within applicable data TTL, but fresh access mandatory each revisit. Cold fresh context, exclude bootstrap/login/build/seed/setup. Use five supplemental repetitions per applicable slow-network/reconnect scenario as R01 did, separate from primary sample; repeat targeted authorization/freshness/security/batch/cursor probes with documented counts, mandatory test gate above. If any failure retain raw evidence and reasons for rerun; do not manufacture samples. Record timing p50/p95 and settled, JSON data GET vs access GET vs poll/auth/mutation/errors/retry/prefetch, RSC/assets/media, encoded transfer bytes (missing bytes not zero), SQL count/time, app/DB CPU/RAM, cancellation/failed counts, scope-safe dedup and actual batch size distribution, queue delay and request waterfall. Record provider counters only if exercised; no external calls. Report equivalent fixture/snapshot/command and limitations.

**Hard numeric gate, evaluated separately for BOTH warm student_catalog_flow and warm student_practice_reuse:**
- Access GET count mean per complete comparable journey: (baseline - candidate) / baseline >= 0.50.
- Total app-database SQL calls mean per complete comparable journey: (baseline - candidate) / baseline >= 0.30.
- Compute using actual unrounded matched sample totals/means, not historical rounded numbers, not averaging percentages across journeys. Count ALL actual access GET attempts including retries/failures/cancellations according to documented consistent methodology; show successful counts and aborted/error counts separately. Count SQL from actual journey measurement window as in comparator, not just endpoint SQL subset. If instrumentation classification requires correction, apply same rules to both snapshots and document transparently; preserve historical evidence.
- Historical illustrative values (not gate inputs): 10 access GET -> <=5 per journey; catalog SQL 61 -> <=42.7, practice SQL 72 -> <=50.4. Do not round thresholds up to 43/51 when judging actual means. Current matched baseline controls; baseline zero/invalid/missing denominator or irreconcilable protocol is BLOCKED, not automatic pass.
- All six journeys and supplemental cases must retain correct behavior, no security regression, zero unnecessary warm data GETs (required fresh reads allowed), no unexplained material latency/bytes/SQL/CPU/RAM regression. Report all p50/p95 and tradeoffs including slow-network. Explain genuine required work, quantify remaining costs and investigate outliers with matched reruns; no invented p-value/rigid latency threshold. If either numeric gate misses, continue profiling and safe optimization within scope; otherwise status PARTIAL/BLOCKED, even if security tests pass. Never loosen authorization or reuse completed decisions to make a gate pass.

## 9. Phase 5 — Closure, deliverables and cleanup

R01.1 COMPLETE only when every mandatory test/security gate and full benchmark gates pass, both reduction thresholds in both warm student journeys pass, no unexplained material resource/performance regression remains, and scope/immutability checks pass. Otherwise honestly label R01.1 BLOCKED/PARTIAL (NOT COMPLETE), list exact failing metric/test and safe next step. Preserve historical R0 COMPLETE and R01 reported outcomes; do not rewrite prior verdict/evidence.

Create:
- new `docs/chore/caching-refinement/r01.1-plan.md` (owner decisions, actual profiling, ownership, design/acceptance matrix);
- new `r01.1-closure.md` (root cause evidence, chosen batch semantics, frontend/backend scope/results, measured before/after tables, hard gate per journey, security/test matrix/full unit attribution, remaining costs, rollback, next roadmap item recommendation);
- separate `r01.1-evidence/` (sanitized raw observations/aggregate/endpoint+batch/SQL/system stats, environment, fixture parity, source integrity, test results and failure attribution, historical checksum manifest, dev restoration; enough evidence to reproduce and audit);
- reusable separate benchmark adapter/README, relevant targeted regression tests, necessary architecture/ADR update documenting coalescing if material, without rewriting old history. No actual sensitive payloads, credentials, storage-state files, private SQL, real student data or excessive traces in Git.

Commit verified frontend/backend slices (or main sequential equivalents), integration and final docs/evidence locally; record frozen app candidate SHA measured and final docs-only HEAD. Verify code remains identical to measured candidate or rerun impacted gates. Verify historical docs/evidence hashes, final diffs and working-tree status, no dev DB changes; remove only owned temporary worktrees/services/resources after retaining commits/evidence; restore verified dev process and health, even when blocked. Preserve unrelated owner prompt changes. No push/PR/deployment. R02–R08 unchanged.

Final owner report in Bahasa Indonesia:
- R01.1 COMPLETE or BLOCKED/PARTIAL; exact SHAs, branch and scope integrity.
- actual root causes (confirmed vs not confirmed), changes frontend/backend, fresh grant/cancellation semantics and remaining exemptions.
- before/after six-journey p50/p95, data/access/other GETs, total bytes, SQL calls/time, CPU/RAM and slow network/targeted results; explicit numerical pass/fail for each of the four reduction criteria, sample sizes and actual unrounded reduction.
- test commands/results, full unit clean-baseline and relevant historical attribution, hooks warning, API/DB and security evidence.
- local commit hashes, actual model/worker usage, evidence/harness paths, historical R0/R01 hashes, dev restore, worktree status; recommendation if ready for R02 (do not implement it).

Start now and execute end to end. Do not stop at a plan, do not declare full closure if a mandatory gate is missing or failed.
