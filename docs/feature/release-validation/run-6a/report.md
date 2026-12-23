# RUN 6A — Offline Pre-Validation and Release Readiness Report

> Project: i-Serve English Learning | Branch: `offline-pre-validation` |
> Repository: `septian-padli/i-serve` | Date: 2026-12-24 |
> Mode: strict offline, synthetic fixtures, deterministic mocks, no live provider.

## 1. Executive summary

Run 6A prepared and verified an offline release-validation package for P03 (Azure
Speech validation tooling), P15 (AI cost/usage accounting), P23 (bounded capacity and
defensive readiness) and P24 (UAT preparation). Four child harnesses implemented
isolated tooling in Orca child worktrees; M0 integrated their commits, ran offline
gates, and commissioned independent review.

No Azure Speech, Gemini Live/Evaluator/TTS or real TTS call was made. No external
network test, production/owner development database access, Docker workload, browser
suite, real participant data, deployment or Git push occurred. Offline statuses do not
validate provider accuracy, actual pricing, production capacity, final security
approval, physical devices or participant acceptance.

## 2. Domain status

| Domain | Verdict | Summary |
| --- | --- | --- |
| P03 — Offline speech validation | **COMPLETE OFFLINE — LIVE PENDING** | 49 tests pass; CLI summary 17 PASS_OFFLINE, 2 PREPARED_NOT_EXECUTED (A12 retry/aggregation policy, A19 real-provider matrix), 1 BLOCKED_ENVIRONMENT (A20 Azure config/privacy/research). Real Azure accuracy unverified. |
| P15 — Cost/usage accounting | **COMPLETE OFFLINE — ACTUAL COST PENDING** | 30 tests pass; 18 PASS_OFFLINE, A17 PARTIALLY_VERIFIED_OFFLINE (existing guards; global cost kill-switch/max duration open), A20 PREPARED_NOT_EXECUTED. Actual pricing `UNCONFIGURED`. |
| P23 — Capacity/defensive readiness | **PREPARED OFFLINE — PRODUCTION/SECURITY PENDING** | 19 tests pass; 9 PASS_OFFLINE, 7 FIXED_AND_VERIFIED_OFFLINE, 3 PARTIALLY_VERIFIED_OFFLINE, A08 BLOCKED_ENVIRONMENT (real smoke NOT_RUN). No production capacity or final security approval. |
| P24 — UAT preparation | **PREPARED — NOT EXECUTED** | 17 scenarios, researcher prerequisites UAT-RS-01..09, device checklist, incident/retest and sign-off templates; 21 tests + package validator pass. No participant UAT, feedback or signature. |

## 3. Branch, SHA and local delivery

| Item | SHA / value |
| --- | --- |
| Dedicated branch (actual) | `offline-pre-validation` |
| Initial HEAD | `423cbc48931e1beb1d9b0e83d1fcf172bc3ce2cdea415e86dd94539a5f2e22ea` |
| Child base | `423cbc4` |
| Integration merges | `5b5ef5c` (H3), `85697b2` (H1), `65f6232` (H2), `1239dac` (H4), `5fc801e` (H4 corrections) |
| Candidate before final evidence | `94cee54` (plus final H5-related commits) |
| Final HEAD | Recorded in `gates.csv` / final chat after final commit |
| Remote operations | None (no push, fetch, pull, rebase, reset, deploy) |

## 4. Worktrees, harnesses and models

See [orchestration.md](orchestration.md) and [worktree-integration.md](worktree-integration.md).
WT1–WT4 were created as Orca child worktrees of WT0 with dedicated branches
`validation-r6-speech`, `validation-r6-cost`, `validation-r6-capacity`,
`validation-r6-uat`. H1–H4 resolved to `9router/opg/hy4-flash` with fallback false;
M0 used `9router/opg/deepseek-v4.1-flash` after explicit override. All implementation
subagents used `9router/opg/subq-savant-1.4-free`; H5-I1/I2 initial sessions hit
upstream `410 ModelDeprecated` and recovery reviewers used the H5 authorized route
`9router/opg/hy4-flash` with documented deviation (no silent substitution).

## 5. Subagents

See [orchestration.md](orchestration.md) §3. Fourteen role assignments (M0-S1/S2,
H1-S1/S2/S3, H2-S1/S2/S3, H3-S1/S2, H4-S1/S2, H5-I1/I2) produced read-only findings;
material findings were delegated to harnesses or fixed by M0 and recorded in child
commits and `review.md`.

## 6. Parallel implementation evidence

- H1: 3 commits (`bf28a4c`, `421d55c`, `93ba161`), 49 tests, speech validation + fixture matrix.
- H2: 2 commits (`2ed4c60`, `e7731a6`), 30 tests, cost accounting + scenarios + oracle.
- H3: 4 commits (`bbc7b13`, `44a8c4e`, `349c2da`, `35463d5`), 19 tests, capacity harness + defensive evidence.
- H4: 4 commits (`69fea15`, `58c0fc2`, `55de9b0`, `7a12faf`), 21 tests + validator, UAT package.
- M0: shared offline isolation check (5 tests), integration merges, fast-suite registration, formatting, final evidence.

## 7. Run 4 / Run 5 isolation

Snapshot comparison is in [run-4-5-compatibility.md](run-4-5-compatibility.md). Run 6A
touched 70 files in isolated validation/docs paths plus `scripts/test/fast-suite.ts`;
only the fast-suite allowlist overlapped with Run 4's changed files (`conversation-production`
snapshot `f043209`) and none overlapped Run 5 refs. No unattached runtime `src/**`,
schema, migration, API contract or provider config change was made. Other worktrees'
private files and uncommitted contents were not read. Comparison is provisional while
concurrent runs are active.

## 8. P03 speech validation harness and results

Evidence: [speech-validation.md](speech-validation.md), [speech-fixture-matrix.md](speech-fixture-matrix.md).
Commands: `AI_PROVIDER_MODE=mock AI_SPEECH_MODE=mock bun --no-env-file test tests/validation/speech`
(49 pass, 0 fail, 5 files); `bun scripts/validation/speech/run.ts --format json`
(exit 0; summary 17/2/1). Fixtures are deterministic synthetic WAV/PCM and fake Azure
responses injected through `fetchImpl`; no network. Real Azure accuracy is not claimed.
A01–A20 statuses are in `acceptance.md` §2 and the domain matrix.

## 9. P15 cost accounting and simulation

Evidence: [cost-accounting.md](cost-accounting.md), [cost-scenarios.md](cost-scenarios.md).
Commands: `AI_PROVIDER_MODE=mock bun --no-env-file test tests/validation/cost`
(30 pass, 0 fail, 4 files); `bun scripts/validation/cost/run.ts --json`
(exit 0, deterministic; actual pricing `UNCONFIGURED`). Covers provider-independent
usage inventory, rational arithmetic with HALF_UP to micro-units, independent BigInt
oracle, replay keyed only by operationKey/replayOf (never correlationKey), retry
accounting, cache hits, missing/partial usage, budget block/warn and report hygiene.
No actual provider pricing or spend was measured.

## 10. Synthetic prices versus unknown actual costs

`pricing.illustrative.v1.json` is explicitly labelled illustrative synthetic rates
(`actualPricingStatus: UNCONFIGURED`, USD, precision 1,000,000 micro-units). It is not
a price quote, invoice or budget approval. Real Azure/Gemini/TTS price cards, tiers,
currency, failed-request billing policy and budget caps require owner approval and
Run 6B measurement (see `run-6b-prerequisites.md` and `remaining-decisions.md`).

## 11. P23 capacity and defensive readiness

Evidence: [capacity-readiness.md](capacity-readiness.md), [defensive-readiness.md](defensive-readiness.md).
Commands: `bun --no-env-file test tests/validation/capacity/capacity-readiness.test.ts`
(19 pass, 0 fail); `bun scripts/validation/capacity/run.ts --simulate` (exit 0, mode
`simulation`, `networkIo=false`, target `simulation://local`, bounded sessions/retries).
A08 real loopback smoke is NOT_RUN/BLOCKED_ENVIRONMENT; A09/A13/A17 are partial.
Only pure simulation metrics exist; no production capacity or final security approval.

## 12. P24 UAT package

Evidence: UAT plan and role documents in `docs/feature/release-validation/run-6a/`.
17 scenarios (UAT-ST-01..11 student, UAT-LC-01..06 lecturer), 9 researcher
prerequisites, mobile/desktop device checklist, incident/retest and blank sign-off
templates, P24 acceptance matrix and P01–P24 traceability. All actual-result/evidence/
signature fields are blank; scenario status is `PROPOSED`; P24 IDs are
`PREPARED_NOT_EXECUTED`. No participant UAT was executed.

## 13–16. Acceptance matrices

Full per-ID matrices are in `acceptance.md` (§2 P03, §3 P15, §4 P23, §5 P24) and the
domain documents/CSV; final chat provides the row-level summaries and status counts.
No status implies live accuracy, actual pricing, production security or participant
acceptance.

## 17. Cross-domain journeys J6-01..J6-20

Full mapping: [cross-domain-journeys.md](cross-domain-journeys.md). J6-01..J6-14 are
verified offline (with A09/A13/A17 partials documented); J6-15..J6-19 are
PREPARED_NOT_EXECUTED; J6-20 traceability is PASS_OFFLINE via the UAT validator and
`roadmap-traceability.md`.

## 18. Quality gates

See [gates.csv](gates.csv) (G00–G21). Executed offline: format, typecheck, lint,
contracts verify, fast suite, all validation tests, targeted defensive and existing
assessment/speech regression tests, CLIs, isolation check, independent review.
Not run: full unit/integration (infrastructure/resource), full browser suite (no UI
runtime changes, resource contention). These remain release/integration gates for the
combined candidate.

## 19. Initial failures, retries and corrections

- H1 first matrix used its own A01–A20 semantics; corrected to brief IDs in `421d55c`.
- H1 CLI hung due recursive `runCli` from `probes.ts`; fixed in `93ba161` (exit 0).
- H2 initially treated shared `correlationKey` as replay; fixed in `e7731a6` (dedupe only operationKey/replayOf; retry priced; partial usage/report hygiene fixed).
- H3 initial defensive rows mis-mapped A16–A18 and over-claimed; corrected in `44a8c4e`; capacity metric/cleanup/bounds/redaction fixes in `349c2da`/`35463d5`, canonical status labels normalized by M0.
- H4 initially used non-brief P24 IDs; corrected in `58c0fc2`/`55de9b0`; mapping/dependency/A15/UAT templates fixed in `7a12faf`; M0 fixed a duplicate import and formatting after merge (`94cee54`).
- M0 shared helper had TypeScript `NodeJS.ProcessEnv` errors after integration; fixed and rechecked (`bcc3962`/`94cee54`).
- H5-I1/I2 initial model sessions returned `410 ModelDeprecated`; recovery reviewers launched on H5 route `9router/opg/hy4-flash` (documented deviation).

## 20. Independent review

See [review.md](review.md). H5 coordinator and recovery reviewers (`H5-I1`, `H5-I2`)
audited the integrated candidate; findings, dispositions and re-review are recorded
there. No finding is marked fixed without a post-fix check.

## 21. Run 4 / Run 5 compatibility

See [run-4-5-compatibility.md](run-4-5-compatibility.md): common base `423cbc4`; only
`scripts/test/fast-suite.ts` overlaps; recommended sequence is integrate Run 4 + Run 5
candidate first, then Run 6A validation, union fast-suite entries, rerun targeted and
full release gates. Audit is provisional.

## 22. Roadmap traceability P01–P24

See [roadmap-traceability.md](roadmap-traceability.md). All 24 IDs are traced to
existing offline evidence, Run 6A validation, or explicit pending Run 4/Run 5/decision
dependencies; UAT validator enforces 24/24 coverage.

## 23–27. Prerequisites and decisions

Future live validation requires integrated Run 4/5 candidate, confirmed release SHA,
academic decisions, provider config approval, privacy/consent approval, authorized
test accounts, cost budget and actual prices, approved region/device readiness,
rollback/monitoring and explicit stop conditions. See
[run-6b-prerequisites.md](run-6b-prerequisites.md) and
[remaining-decisions.md](remaining-decisions.md). Required owner/researcher decisions
include D6A-01..D6A-10 (academic policies, Azure locale/mode, privacy/consent, actual
pricing/budget, Run 6B environment/accounts, devices, security/capacity scope, Run 4/5
integration, explicit live activation, UAT sign-off).

## 28. Evidence files

See [README.md](README.md) for the complete evidence index and reproducible commands.

## 29. Resource cleanup and Git state

- No Docker, PostgreSQL, browser, SMTP or load-test resource was started by Run 6A.
- No other run's process, container, slot, database or worktree was stopped or mutated.
- Child worktrees `Run6A-Speech`, `Run6A-Cost`, `Run6A-Capacity`, `Run6A-UAT` and their
  branches remain preserved for ancestry inspection; no push/deploy.
- WT0 slot metadata was not mutated; `.local/run6a` scratch role reports remain
  external to git (not committed); no secret/private data committed.
- `git status` after final commit is clean except untracked `.local/` scratch.

## 30. Recommended next integration

1. Complete Run 4/Run 5 gates and obtain final candidate SHAs.
2. Integrate Run 4 + Run 5 candidate first; then merge `offline-pre-validation` (or
   the validation paths) and union `scripts/test/fast-suite.ts`.
3. Rerun `tests/validation`, `test:fast`, targeted Run 4/5 suites and full release
   gates; confirm no secret/PII and offline isolation remain intact.
4. Execute Run 6B only after explicit approvals in `run-6b-prerequisites.md`.

## 31. Handover to main i-Serve chat

Starting point: `docs/feature/release-validation/run-6a/README.md`,
`report.md`, `acceptance.md`, `review.md`, `gates.csv`, and
`run-6b-prerequisites.md`. Bring the owner/researcher decision register
(`remaining-decisions.md`), and the compatibility/merge sequence. Treat all live
provider, actual pricing, production capacity/security, device and participant UAT
claims as unverified until an approved Run 6B provides evidence.
