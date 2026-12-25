# RUN 6A — Offline Pre-Validation and Release Readiness Report

> Project: i-Serve English Learning | Branch: `offline-pre-validation` |
> Repository: `septian-padli/i-serve` | Date: 2026-12-24 |
> Mode: strict offline, synthetic fixtures, deterministic mocks, no live provider.
> Verified candidate SHA (all final gates): `603a3ac116f8e94a4b1253152d3a3084b9258388efffac090a8a1559ca15ce50`.
> The final evidence-only commit following this file adds no runtime or test behavior.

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
| P03 — Offline speech validation | **PARTIALLY VERIFIED OFFLINE — LIVE PENDING** | 50 tests pass; CLI summary 14 PASS_OFFLINE, 1 PARTIALLY_VERIFIED_OFFLINE (A13), 4 PREPARED_NOT_EXECUTED (A12/A17/A18/A19), 1 BLOCKED_ENVIRONMENT (A20). A17/A18 verified by `determinism.test.ts` but kept PREPARED in generated probe; A13 has no caller cancellation hook; out-of-range partial-valid adapter classification awaits researcher decision. Real Azure accuracy unverified. |
| P15 — Cost/usage accounting | **PASS OFFLINE — ACTUAL COST PENDING** | 32 tests pass; 18 PASS_OFFLINE, A17 PARTIALLY_VERIFIED_OFFLINE (existing guards; global cost kill-switch/max-duration OPEN), A20 PREPARED_NOT_EXECUTED. Actual pricing `UNCONFIGURED`. |
| P23 — Capacity/defensive readiness | **PREPARED OFFLINE — PRODUCTION/SECURITY PENDING** | 20 tests pass; 9 PASS_OFFLINE, 7 FIXED_AND_VERIFIED_OFFLINE, 3 PARTIALLY_VERIFIED_OFFLINE, A08 BLOCKED_ENVIRONMENT (real smoke NOT_RUN). Exact loopback allowlist, smoke opt-in guard, bounds/cancellation/cleanup and redaction verified. No production capacity or final security approval. |
| P24 — UAT preparation | **PREPARED — NOT EXECUTED** | 17 scenarios (UAT-ST-01..11, UAT-LC-01..06), prerequisites UAT-RS-01..09, blank device checklist, incident/retest and sign-off templates; 27 tests + validator CLI pass. Route literals verified against `src/app/(lecturer)/admin`; Run 4/5 dependency ownership enforced; P01–P24 traceability CSV validated. No participant UAT, feedback or signature. |

## 3. Branch, SHA and local delivery

| Item | SHA / value |
| --- | --- |
| Dedicated branch (actual) | `offline-pre-validation` |
| Initial HEAD | `423cbc48931e1beb1d9b0e83d1fcf172bc3ce2cdea415e86dd94539a5f2e22ea` |
| Child base | `423cbc4` |
| Integration merges | `5b5ef5c` (H3), `85697b2` (H1), `65f6232` (H2), `1239dac` (H4), `5fc801e` (H4 corrections) |
| Integration hygiene | `bcc3962` (fast-suite/format/types), `154b929` (initial evidence docs), `94cee54` (H4 format/status) |
| H5 review corrections | `ad7bd08` (primary H5 fix commit), `603a3ac` (H5 re-review evidence/gates/cleanup) |
| Final evidence-only commit | Adds this final report/gates update; see `git log --oneline -1` / final handover |
| Remote operations | None (no push, fetch, pull, rebase, reset, deploy) |

## 4. Worktrees, harnesses and models

See [orchestration.md](orchestration.md) and [worktree-integration.md](worktree-integration.md).
WT1–WT4 were created as Orca child worktrees of WT0 with dedicated branches
`validation-r6-speech`, `validation-r6-cost`, `validation-r6-capacity`,
`validation-r6-uat`. H1–H4 resolved to `9router/opg/hy4-flash` with fallback false;
M0 used `9router/opg/deepseek-v4.1-flash` after explicit override. Implementation
subagents used `9router/opg/subq-savant-1.4-free`. H5-I1/I2 initial sessions hit
upstream `410 ModelDeprecated`; recovery reviewers and H5 coordinator used the
H5-authorized route `9router/opg/hy4-flash` with explicit deviation recorded (no silent
substitution to another provider or `subq-savant-1.5`).

## 5. Subagents and parallel implementation

Fourteen role assignments (M0-S1/S2, H1-S1/S2/S3, H2-S1/S2/S3, H3-S1/S2, H4-S1/S2,
H5-I1/I2) produced read-only findings; material findings were fixed by harnesses/M0 and
recorded in `orchestration.md` §3, child commits, and `review.md`.

- H1: `bf28a4c`, `421d55c`, `93ba161` — speech harness, 50 tests.
- H2: `2ed4c60`, `e7731a6` — cost harness/oracle/scenarios, 32 tests (2 added in M0 H5 fix).
- H3: `bbc7b13`, `44a8c4e`, `349c2da`, `35463d5` — capacity/defensive harness, 20 tests (1 added in M0 H5 fix).
- H4: `69fea15`, `58c0fc2`, `55de9b0`, `7a12faf` — UAT package, 27 tests (5 added in M0 H5 fix). H4 branch later advanced by `de04d25`, `f269da4` (06:15 +0700) after integration; preserved unmerged on `validation-r6-uat` as superseded by the reviewed WT0 UAT fixes (`ad7bd08`/`603a3ac`), recorded in `worktree-integration.md` §4 and `gates.csv` G19.
- M0: shared offline isolation check (5 tests), integration merges, fast-suite registration, final evidence; H5 recovery reviewers `H5-I1`/`H5-I2` and coordinator closure note are in `.local/run6a/` (external to git).

## 6. Run 4 / Run 5 isolation and compatibility

Final snapshot (2026-12-23T23:44:29Z) is in
[run-4-5-compatibility.md](run-4-5-compatibility.md): Run 4 local ref
`conversation-production` `47871a3` (74 changed files), Run 5 integrated
`conversation-resilience` `1c594ec` (46 changed files), common base `423cbc4`. Run 6A
touched 78 files in isolated validation/docs paths plus `scripts/test/fast-suite.ts`;
only the fast-suite allowlist overlaps. Run 4 adds 4 allowlist lines
(`tests/privacy/research-consent.test.ts` in fast; three tests in known-excluded); the
integration must union them with Run 6A's 15 validation entries and rerun
`assertManifestValid`/`test:fast`. Other worktrees' private/uncommitted contents were
not read; comparison is provisional while concurrent runs remain active.

## 7. P03 speech validation harness and results

Evidence: [speech-validation.md](speech-validation.md), [speech-fixture-matrix.md](speech-fixture-matrix.md).
Commands: `AI_PROVIDER_MODE=mock AI_SPEECH_MODE=mock bun --no-env-file test tests/validation/speech`
(50 pass, 0 fail, 5 files); `bun scripts/validation/speech/run.ts --format json`
(exit 0; 14 PASS / 1 PARTIAL / 4 PREPARED / 1 BLOCKED). Fixtures are deterministic
synthetic WAV/PCM and fake Azure responses through injected `fetchImpl`; no network.
Real Azure accuracy is not claimed. A01–A20 rows are in `acceptance.md` §2 and the
domain matrix.

## 8. P15 cost accounting and simulation

Evidence: [cost-accounting.md](cost-accounting.md), [cost-scenarios.md](cost-scenarios.md).
Commands: `AI_PROVIDER_MODE=mock bun --no-env-file test tests/validation/cost`
(32 pass, 0 fail, 4 files); `bun scripts/validation/cost/run.ts --json`
(exit 0, deterministic; actual pricing `UNCONFIGURED`). Covers provider-independent
usage inventory, BigInt rational arithmetic/HALF_UP micro-units, independent oracle,
replay keyed only by operationKey/replayOf (never correlationKey), retries, cache hits,
missing/partial usage, single-event/unknown-first budget tests and report hygiene.
Illustrative rates only; no actual provider pricing or spend measured.

## 9. P23 capacity and defensive readiness

Evidence: [capacity-readiness.md](capacity-readiness.md), [defensive-readiness.md](defensive-readiness.md).
Commands: `bun --no-env-file test tests/validation/capacity` (20 pass, 0 fail);
`bun scripts/validation/capacity/run.ts --simulate` (exit 0, mode `simulation`,
`networkIo=false`, target `simulation://local`, bounded sessions/retries). A08 real
loopback smoke is NOT_RUN/BLOCKED_ENVIRONMENT; A09/A13/A17 partial. J6-11..J6-14 mapping
aligned to Run 6A brief. Pure simulation only; no production capacity or final security
approval.

## 10. P24 UAT package

Evidence: UAT plan and role docs in `docs/feature/release-validation/run-6a/`.
17 scenarios, 9 researcher prerequisites, blank physical-device checklist/matrix
(`OPEN` until Run 6B), incident/retest template, blank sign-off template, corrected
`/admin` routes, Run 4/5 dependency ownership checks, P24 matrix and P01–P24 roadmap
traceability CSV. 27 tests + validator CLI exit 0; `generate.ts` regenerates 9 docs
idempotently. All actual/evidence/outcome/defect/retest fields blank; statuses
`PROPOSED`; P24 acceptance `PREPARED_NOT_EXECUTED`. No participant UAT executed.

## 11. Quality gates summary

Full ledger: [gates.csv](gates.csv). Final run on candidate `603a3ac`:
G01 format PASS; G02 lint PASS (0 errors, 10 pre-existing warnings); G03 typecheck PASS;
G04 contracts PASS (10 baseline warnings); G05 fast suite 1489 pass/0 fail/120 files;
G06 speech 50 pass + CLI exit 0; G07 cost 32 pass + CLI exit 0; G08 capacity 20 pass +
CLI exit 0; G09 defensive 108 pass; G10 UAT 27 pass + validator exit 0; G11 all
validation 134 pass/1358 expects/15 files; G12 existing assessment regression 63 pass;
G13 full unit NOT_RUN (isolated changes + host contention); G14 integration NOT_RUN
(no runtime integration changes); G15 browser NOT_RUN (no UI changes; resource
contention); G16 independent review/re-review PASS; G17 isolation/secret scan PASS;
G18 compatibility audit PASS (provisional snapshot); G19 child ancestry PASS;
G20 roadmap traceability PASS; G21 evidence completeness PASS.

## 12. Initial failures, retries and corrections

- H1 initial matrix used its own A01–A20 semantics; corrected in `421d55c`; recursive
  CLI hang in `probes.ts` fixed in `93ba161`; later H5 speech findings fixed in
  `ad7bd08` (A13 partial, A17/A18 prepared, out-of-range P02 regression).
- H2 initially treated shared `correlationKey` as replay; fixed in `e7731a6`
  (dedupe only operationKey/replayOf); H5 budget unknown-first/single-event fixes in
  `ad7bd08`.
- H3 semantic/defensive rows and capacity metric/cleanup/bounds/redaction issues fixed
  in `44a8c4e`/`349c2da`/`35463d5`; H5 canonical statuses, exact allowlist, smoke guard
  and J6 mapping fixed in `94cee54`/`ad7bd08`/`603a3ac`.
- H4 initial P24 IDs and mapping gaps fixed in `58c0fc2`/`55de9b0`/`7a12faf`; H5
  found non-existent `/admin` routes, validator CLI no-op, traceability gaps, stale
  Run 6B text, dependency labels and device-status ambiguity; all fixed and re-reviewed
  in `ad7bd08`/`603a3ac`.
- M0 shared helper types, fast-suite registration, duplicate UAT import and formatting
  fixed in `bcc3962`/`94cee54`/`603a3ac`.
- H5 original reviewer route returned 410 deprecated; recovery on H5-authorized
  `hy4-flash` documented; no silent model substitution.

## 13. Independent review

See [review.md](review.md). H5 coordinator, H5-I1 and H5-I2 reviewed the integrated
candidate and post-fix re-review verified the corrections: P03 `PARTIALLY_VERIFIED_OFFLINE`
(live pending), P15 `PASS_OFFLINE` with caveats, P23 `PASS_OFFLINE` conditional on
external gates, P24 `PASS_OFFLINE preparation (not pilot-ready)`. Allowed and documented
residual items: A13 no caller cancellation hook; A17/A18 test-verified but PREPARED in
generated probe; out-of-range adapter status researcher decision; live provider,
pricing, production capacity/security and participant UAT all pending Run 6B.

## 14. Roadmap traceability P01–P24

See [roadmap-traceability.md](roadmap-traceability.md) and
`uat-roadmap-traceability.csv` (24 unique IDs enforced by validator). All 24 IDs are
traced to existing offline evidence, Run 6A validation, or explicit pending Run 4/Run 5/
decision dependencies.

## 15. Run 6B prerequisites and remaining decisions

See [run-6b-prerequisites.md](run-6b-prerequisites.md) and
[remaining-decisions.md](remaining-decisions.md): integrated Run 4/5 candidate, confirmed
release SHA, academic decisions, provider config approval, privacy/consent, authorized
test accounts, actual pricing/budget, environment/devices, rollback/monitoring/stop
conditions, and explicit live-activation approval are required. No live provider path
or credential is enabled by this package.

## 16. Residual limitations and verdict

P03 offline contract/fixture tooling is verified with declared partial/prepared items;
P15 deterministic synthetic accounting is verified with actual pricing `UNCONFIGURED`;
P23 bounded simulation and defensive evidence are offline-ready with production/security
validation pending; P24 UAT package is prepared with no executed participant UAT.
Full unit/integration/browser/production-build gates were not run under offline
low-resource constraints and remain integrated-release gates.

**FINAL VERDICT: RUN 6A OFFLINE PRE-VALIDATION COMPLETE — READY FOR INTEGRATION AND
FUTURE AUTHORIZED RUN 6B WITH EXPLICIT LIVE, CAPACITY, SECURITY AND UAT DEPENDENCIES.**

No claim is made for Azure accuracy, Gemini behavior, actual provider pricing, real
cost measurement, production capacity, final security approval, physical devices,
executed participant UAT, researcher approval, owner acceptance or production readiness.
