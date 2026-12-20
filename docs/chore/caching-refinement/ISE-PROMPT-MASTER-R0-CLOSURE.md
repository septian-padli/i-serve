# Master Prompt — R0 Closure (Runtime Benchmark & Evidence)

## Mission and authority

Work autonomously in the AI English Learning repository on `caching-refinement`. Complete **R0 only** by establishing reproducible, measured before/after runtime evidence. R01 is frozen: do not implement, refactor, fix, retune, finish, or otherwise change it. This is not a new optimization wave or an R01 acceptance run.

Owner-approved decisions in this prompt supersede the previous R0/R01 execution instructions wherever scope conflicts. Read the applicable repository AGENTS.md, project context, roadmap and existing caching documents before acting. Follow repository conventions and verify actual paths, versions, commands and Git references rather than assuming they are unchanged.

### Immutable targets

- BEFORE: `e7d3696` (pre-R01 baseline).
- AFTER: `7941076` (R01 snapshot).
- Resolve and record full Git commit IDs. Use separate detached worktrees; never benchmark an arbitrary branch HEAD as either target.
- Record the current `caching-refinement` HEAD and working-tree status. Preserve unrelated work. Do not reset, rebase, merge, force-checkout or alter the owner's worktree or history.
- No application code, dependency/lockfile, API contract, DB schema, authentication, academic/assessment-policy, caching or R01 changes in either snapshot or the integration branch.
- Test-only benchmark harnesses, fixtures, instrumentation, isolated services, temporary test configuration and R0 documents/evidence are allowed. Keep any test-only artifacts clearly isolated; record their versions/hashes and prove that application source and locked dependencies remain unchanged.
- Local Git commit of R0 artifacts is approved after verification. No pushing, deployment, PR, or staging/production activity.

## Orchestration

Main OMP model (exact identifier): `9router/fr/deepseek/deespeek-v4.1-flash`.

All delegated OMP subagents, OpenCode workers and OpenCode subagents must use `opencode-go/subq-savant-1.4-free`. Main plus at most **two concurrently active delegated agents in total**, including descendants. No recursive fan-out beyond this limit. Verify the actual available orchestration interface and model; do not invent tool calls or silently substitute models.

Efficient split:
1. Main reads instructions, verifies refs, writes a concise execution plan and assigns disjoint files/tasks.
2. Delegate A: isolated DB/bootstrap/fixture preflight, diagnose the previous lecturer mismatch; propose/run authorized test-only setup.
3. Delegate B: benchmark harness and telemetry design, instrumentation and measurement-validity review.
4. Integrate and review both outputs; stop/wait for delegates before measured windows. Main builds and runs benchmarks serially, one measured app/DB/browser workload at a time. No concurrent builds, tests, agent jobs or other avoidable heavy tasks.
5. After measurement, delegates may help review independent evidence/analysis. Main owns final decisions, cleanup, docs and commit.

If delegation is unavailable, execute serially using the main agent and document what actually happened. Do not stop merely because a worker is unavailable. No routine approval requests within the authorized scope; never bypass a safety boundary.

## Phase 1 — Preflight and recover R0 blockers

Read the roadmap and current implementation-plan, baseline-evidence, post-execution and relevant architecture/ADR documents. Inspect actual Makefile, Playwright config/global setup, account helpers, integration DB safeguards, seed/fixture scripts, environment validation and mock-provider settings.

Previous R0 failure: Playwright global setup could not find the synthetic lecturer after bootstrap. The previous E2E DB reportedly contained `lecturer-qa@example.test`, while `BOOTSTRAP_LECTURER_EMAIL=lecturer@example.test`. A first-lecturer bootstrap may not create another lecturer when one already exists. Verify the cause in source rather than assuming it is still present. Development server and `make db-reset` have already been run by the owner; this does NOT prove E2E bootstrap is fixed.

- Create fresh dedicated, local, test-named R0 E2E databases satisfying repository guards (including any required e2e naming convention). Use equivalent separate databases per snapshot or restore the same deterministic synthetic fixture state before each snapshot. Prove the effective DB URLs, host, names and server ports point only to those isolated resources before any migration, seed, truncation or reset. No real credentials in logs.
- Never run `make db-reset` against the existing development DB, reuse a retained E2E DB with unknown state, mutate development/staging/production data, or weaken authentication or DB safety checks.
- Align effective E2E lecturer credentials (including overrides such as E2E_LECTURER_EMAIL/PASSWORD and BOOTSTRAP_LECTURER_EMAIL/PASSWORD if applicable), student fixture credentials, bootstrap configuration and fixture identity. Verify lecturer/student existence, active role, successful login and protected-route access through supported setup. Use synthetic test-only credentials.
- Use existing E2E fixtures with an equivalent **six-unit published catalog**; verify actual visible counts and pagination. Add only deterministic benchmark-specific synthetic records if needed (e.g. valid published unit/scenario/activity hierarchy, progress, completed and applicable pending results). Same IDs/data shape, role permissions, search/pagination and starting academic state across snapshots. Do not alter global product seed content.
- Use existing test-supported mocks for AI/LLM, speech, TTS, object storage, and any required realtime/evaluation workers; prevent real SMTP, paid provider calls and remote side effects. Verify mocks are actually active, no production credentials leaked or passed through, and required test services work. Do not add application-code mock switches.
- Use isolated worktree dependencies with frozen lockfiles and the repository's supported production build/start scripts; verify the actual bundled app, port and SHA for each run. Playwright must use the intended production build, not an already-running development server or another app. Verify dependencies and runtime versions; exclude installs, builds, login/setup and startup from navigation measurements.
- Inventory current app-dev process ownership, command, cwd, configuration and ports without exposing secrets. Pause the owner's project dev process gracefully only if verified and only for the benchmark window; do not stop unidentified or unrelated services. Keep a reliable finally/trap restoration path and verify the original dev server has restarted with its original launch configuration after completion/failure. Do not modify its DB or its environment. If ownership/restoration cannot be safely established, leave it untouched and account for interference; block affected measurements if necessary.
- Prefer dedicated R0 PostgreSQL and other test services with unique names, networks, volumes and ports; test-only pg_stat_statements configuration/restart is permitted. Avoid shared-global stats resets and changes to existing services.
- Record OS, CPU/RAM, Node/Bun/Next/PostgreSQL/browser versions, commit SHAs, lockfile hashes, test service configuration, fixture counts, mock settings and measurement protocol (sanitized). Perform production-build and focused login/auth/bootstrap/API smoke tests for both snapshots before claiming benchmark readiness. No full R01 implementation/regression task.

## Phase 2 — Reproducible benchmark design

Produce a shared, versioned test-only harness using identical observable journey definitions and metric boundaries across both snapshots. Inspect valid routes, accessible read views and readiness selectors in source.

Required primary read journeys (cover both roles; split into named, repeatable journeys as needed):
- Student dashboard → catalog (full six visible units) → unit detail → conversation/scenario introduction → back to catalog/dashboard; history → result detail → history; include content reuse in focused practice where a safe read-only or fully mocked synthetic fixture can support it.
- Lecturer overview → unit management → overview; result monitoring with stable seeded filters → authorized result detail → return; representative user/banner read views and navigation back. Cover other material roadmap read journeys if needed. Do not modify records during read measurements.

For each main journey/configuration and each SHA, target **20 valid independent repetitions**, with a cold and warm observation inside each repetition. Cold means a fresh browser context/app cache after equivalent authentication (storage state may be used safely only for the same test identity); warm means same context/session, client-side navigation away and back inside the applicable freshness window. Distinguish browser HTTP cache, in-memory query-cache behavior, server-side cache/DB warm state, mandatory access validation, and route prefetch. Do not confuse a browser reload with a normal client-side revisit. Predefine identical warm-up, settle time and measurement boundaries; document observed TTL window and elapsed time. A controlled server restart/cold-start scenario, if added, must be labeled separately; do not mix it into navigation samples. Use stable fixtures, browser/version, viewport, data, network, workload and timing. Perform a short pilot to validate instrumentation and readiness before collecting samples; do not pool pilots/warmups into primary results.

Measure navigation start to **meaningful content ready** using stable, semantically equivalent visible data assertions (not only load/networkidle or the first shell). Separate initial loading, cached rendering, background refresh and eventual settled state. Record route failures, incomplete/incorrect content, timeouts and all failed samples separately; never discard them silently or hide selection bias. If a safe environmental fix permits reruns, retain traceability of discarded invalid attempts and reasons.

Run targeted slow-network and disconnect/reconnect scenarios under controlled reproducible browser throttling, for both snapshots and both roles where applicable. Use a minimum of five targeted repetitions per applicable scenario/SHA as a practical supplementary sample set; report separately rather than combining with the main 20. Verify the network condition was actually applied. Record available/correct content, recovery time, duplicate requests, polling/retries, and mandatory access checks; do not treat cached content as authorized if access is not valid.

Use a separate deterministic test-only mocked pending→terminal/polling journey if needed to observe provider/queue behavior, resetting its initial test state identically. Never trigger actual AI/speech/TTS billing, send external email or replay real student material. If an existing runtime path cannot be fully mocked without changing application code, report that boundary explicitly; continue independent measurements.

## Phase 3 — Comprehensive measurement

Collect raw sanitized timestamped data per snapshot, journey, cold/warm condition, repetition and phase. Use identical instrumentation and measurement windows, and document known limitations/overhead.

Required metrics:
1. Meaningful-content navigation duration (ms), p50/p95 with actual sample counts and failures; distinguish time to cached display from background refresh completion when observable.
2. Actual JSON GET counts grouped by endpoint and intended purpose; distinguish data reads from auth/access revalidation, prefetch, polling, errors, retries and mutations. Count RSC/Flight and media/assets separately, plus other relevant traffic, without double-counting categories.
3. Actual transferred/encoded bytes by category and total, including cache-served requests where observable. State browser/CDP/Playwright measurement method and whether headers/compression are included; do not use decoded body size as wire bytes or invent zero for missing size.
4. PostgreSQL statement count and total execution duration (ms) using pg_stat_statements deltas in dedicated test DBs or an equally defensible isolated measurement mechanism. Scope by database and measurement window; account for setup, instrumentation, background jobs and session/auth traffic. Use before/after delta snapshots rather than resetting global/shared stats. Do not pretend aggregate statement timing proves exact endpoint causality; record coverage/limitations. Redact sensitive SQL text/parameters.
5. CPU time and utilization, plus baseline/peak RAM (RSS/working set) for the measured app and PostgreSQL processes/containers; separate worker overhead when applicable. Use comparable sampling intervals and units, not uncontrolled whole-machine totals. Document sampling limitations and environment load.
6. Cache reuse: repeat-read request counts/deltas, meaningful-content readiness and correctness on warm revisit, observable browser cache status and mandatory validation traffic. Do not infer an internal TanStack hit ratio without instrumentation or equate zero requests with correct authorization. No exposing private cached values.
7. Relevant polling, mocked provider invocation counts (LLM/TTS/Speech), external-call prevention, retries and queue latency where exercised by the controlled fixture. Distinguish real usage (must not occur), mock calls, not exercised/not applicable, and missing instrumentation. Do not call missing telemetry zero.

Correct prior static baseline documentation if source confirms the six-unit catalog fan-out: 1 list + 6 detail = 7 content GETs, plus 1 learner projection = 8 normal JSON GETs before other traffic. Verify actual routes (e.g. learning/units, not assumed public-unit paths). Label static estimates clearly; measured runtime results supersede estimates. Keep endpoint-level attribution and RSC/auth/media separate.

## Phase 4 — Serial measurement and analysis

1. Complete setup, pilot, telemetry checks, and both production builds before the measured windows where practical.
2. Quiesce owned dev workloads and delegates; measure BEFORE only, then AFTER only, using the identical protocol. Avoid concurrent measured instances/background work; ensure comparable server/DB/cache warm-up policy and fixture starting states. Record execution order and any machine/environment drift; targeted cross-checks may be used to investigate anomalies without hiding initial samples.
3. Collect targeted slow/reconnect and applicable mock polling observations serially.
4. Validate raw evidence completeness, sample counts, valid content and reproducibility. Analyze p50/p95 (descriptive with n=20), request/byte/SQL distributions or totals with denominators, CPU/RAM and relevant provider/queue usage. Show absolute values, units, absolute delta and relative delta only when valid. Explicitly distinguish improvements, unchanged measurements, regressions and unavailable metrics. No selective reporting or claims of statistical significance from this small sample.
5. Record environment/test failures, including on either snapshot, exact commands, root cause, safe remediation and rerun outcomes. Investigate reproducibility. Never fix R01 even when an R01 defect is discovered; log it separately as an observation for later work.

## Phase 5 — Strict R0 closure and deliverables

Read the roadmap's R0 definition in full. Review/update the existing data classification and evidence methodology (published metadata, personal projection, drafts, restricted/auth, live attempt/evidence; existing publish/unpublish, revoke, withheld assessment and retention policies). Keep all established safety/product policies intact. Document any unresolved policy or measurement gap without silently changing policy.

Produce:
- Updated `docs/chore/caching-refinement/baseline-evidence.md` with verified static findings and actual runtime results.
- New `docs/chore/caching-refinement/r0-closure.md` with executive summary, methodology, environment, fixture parity, benchmark matrix, before/after tables and interpretation, blockers, closure checklist, reproducibility commands and links to raw evidence.
- Sanitized raw CSV/JSON, compact aggregate outputs and reusable benchmark harness under suitable R0-only paths following repo conventions. Store no tokens, storage-state files, secrets, student transcripts, recordings, private evidence, oversized traces or private SQL. Keep noncommittable temporary artifacts private and clean them up.
- Update only the R0-related status of the existing post-execution/plan docs as necessary; preserve previous historical evidence and R01 status/decisions. Do not mark R01 complete or change its implementation/ADR policy. Changes must be limited to R0 test tooling/docs/evidence.
- Record test commands, statuses, build results, telemetry coverage, actual models/delegations and all remaining limitations.

**R0 COMPLETE** only if both exact snapshots run successfully enough for valid equivalent required primary journeys, each required main configuration has 20 valid paired cold/warm repetitions, all mandatory applicable metrics have credible measured evidence, and the applicable targeted slow/reconnect/polling scenario coverage plus R0 data classification and methodology are documented. Explicit N/A is valid only when a metric truly does not apply (with a reason), not when instrumentation/setup fails. The before/after results do not have to show improvements; a measured regression is legitimate R0 evidence. R0 is not an R01 acceptance gate.

If any mandatory applicable measurement, comparable journey or evidence requirement remains missing after safe remediation, label **R0 BLOCKED / PARTIAL (NOT COMPLETE)**, list the precise remaining requirements and why they cannot be measured, and retain valid independent evidence. Do not declare closure from static analysis, builds or unit tests alone. If snapshot code prevents a required measurement, report it without fixing R01. No fabricated, inferred-as-measured or hidden results.

Finally, in success or failure, stop and clean up only agent-owned services/worktrees/temp artifacts (retain reproducibility/evidence as appropriate), restore the verified owner dev process with original configuration, verify no existing data was changed, and inspect git status/diff to prove R01/application source and locks are unchanged. Commit only verified R0-scoped artifacts locally on `caching-refinement`; preserve unrelated edits and report the commit hash or why commit was unsafe. No push.

Final report to owner (Bahasa Indonesia):
- R0 status (COMPLETE or BLOCKED/PARTIAL) and R01 untouched.
- Both measured SHAs, fixture parity and actual sample counts.
- Compact before/after results with cold/warm p50/p95, JSON/RSC/media, transferred bytes, SQL count/time, CPU/RAM and relevant cache/poll/mock-provider/queue results.
- Remaining blockers, observations for future R01 work, and limitations.
- Evidence/harness paths, executed verification commands/results, local commit hash, branch/working-tree state, teardown and dev-server restoration confirmation.
- Actual agent/model orchestration used.

Start immediately. Complete the authorized R0 workflow end to end; do not merely produce another plan.
