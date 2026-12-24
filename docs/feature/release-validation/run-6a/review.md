# RUN 6A Independent Review and Post-Fix Re-Review

> Independent review routes: H5 coordinator `cf2c0db0-9b22-4b8e-bd9e-4ea0796dffdb`
> (`9router/opg/hy4-flash`); recovery reviewers H5-I1 `5a2322c9-fe9d-4ceb-be67-e864fd55fc28`
> and H5-I2 `49f856d0-5030-426a-bcdc-d2c0af47c3e2` (`9router/opg/hy4-flash`).
> Original H5-I1/I2 sessions on required model `9router/opg/subq-savant-1.4-free`
> terminated with upstream `410 ModelDeprecated` and produced no report; recovery
> used the H5-authorized route with explicit deviation documented in `orchestration.md`
> (no silent substitution). Reviewers were read-only; no repo edits, network, provider,
> Docker, DB, browser or secret reads. Recovery reports are in `.local/run6a/roles/`
> and `.local/run6a/review-H5*.md` (external to git).

## 1. First-pass findings and dispositions

| Finding | Severity | Domain | Problem / evidence | Correction applied | Disposition |
| --- | --- | --- | --- | --- | --- |
| H5-01 | HIGH | P24 UAT quality | Five non-existent lecturer routes (`/admin/learning/content/...`, `/admin/learning/readiness`, `/vocab-pool`, `/assets`, `/admin/scenarios/...`) in scenarios/docs | Remapped to existing route tree (`/admin/learning/create`, `/admin/learning/[unitSlug]`, `/admin/learning/[unitSlug]/scenarios/[scenarioSlug]`, etc.); added route-tree regression test in `validate-package.test.ts`; docs regenerated | FIXED_AND_VERIFIED |
| H5-02 | HIGH | P24 validator | `validate-package.ts` had no CLI entry; documented command was a silent no-op | Added `import.meta.main` CLI, `loadUatBundle`, `runValidatorCli`; summary/exit 0 or 1; CLI baseline and mutated-data tests pass | FIXED_AND_VERIFIED |
| H5-03 | MEDIUM | P24 traceability | Coverage reverse direction unvalidated; coverage arrays constants; A20 evidence cited wrong file | Added reverse scenario/prerequisite-to-coverage checks, computed coverage arrays, roadmap CSV validator + negative tests; A20 evidence cites `uat-roadmap-traceability.csv` and `uat-acceptance-matrix.csv` | FIXED_AND_VERIFIED |
| H5-04 | MEDIUM | Evidence index | `gates.csv`, `review.md`, final `report.md`/`README.md` missing at audit snapshot | Final HEAD, gates.csv (G00–G21), review.md, README.md and final report produced and cross-checked; final SHA recorded there | FIXED_AND_VERIFIED |
| H5-05 | MEDIUM | Compatibility / acceptance | Stale snapshot (`conversation-production` advanced) and stale acceptance A15 wording | Refresh snapshot 2026-12-23T23:31:20Z (Run 4 `b5a2e60`, Run 5 integrated `b7ea665`, only `scripts/test/fast-suite.ts` overlap); documented R4 4-line allowlist union; acceptance A15 now cites UAT-LC-06 | FIXED_AND_VERIFIED |
| H5-06 | MEDIUM | P23 defensive precision | A13/A17 claim precision, 108-test count lacked command/HEAD, A03/allowlist wording | Canonical statuses: A13/A17 `PARTIALLY_VERIFIED_OFFLINE`, A08 `BLOCKED_ENVIRONMENT`; exact 108-test command + candidate SHA added; exact loopback host:port allowlist documented; `statSync` size check before read verified | FIXED_AND_VERIFIED (live tenant/ownership E2E remains BLOCKED_ENVIRONMENT) |
| H5-07 | LOW | P24 device label | Checklist rows said `PREPARED_NOT_EXECUTED` while approved matrix said `OPEN` | Checklist rows now `OPEN (blank checklist template; approved matrix OPEN)`; A17 coverage text distinguishes blank template from approved matrix; docs regenerated | FIXED_AND_VERIFIED |
| H5-08 | INFO | Process / model deviation | Original reviewer route 410 deprecated; role reports unavailable at coordinator audit | Both recovery reviewer reports exist; model deviation documented in orchestration/review; no silent substitution | DEFERRED_WITH_JUSTIFICATION (process artifact; upstream model unavailable) |

## 2. H5-I1 first-pass findings and re-review

| Finding | Severity | Domain | Correction applied | Re-review disposition |
| --- | --- | --- | --- | --- |
| H5I1-01 | HIGH | P03 evidence accuracy | A17/A18 probe statuses downgraded to `PREPARED_NOT_EXECUTED` with explicit test-suite evidence; avoid recursive CLI probe; determinism test counts updated to 14 PASS/1 PARTIAL/4 PREPARED/1 BLOCKED | FIXED_AND_VERIFIED |
| H5I1-02 | MEDIUM | P03 cancellation semantics | A13 downgraded to `PARTIALLY_VERIFIED_OFFLINE`; title/detail explicitly disclose no caller cancellation hook and only timeout-signal/replay checks; docs aligned | FIXED_AND_VERIFIED (capability remains partial by design) |
| H5I1-03 | MEDIUM | P03 partial-valid response | Added `out-of-range-metric` through `enforceSpeechPronunciationPolicy` → pronunciation `ne`, rating null, aggregate withheld; documented adapter `status=valid` + null pronunciation contract as researcher/team decision | BLOCKED_EXTERNAL_DECISION (offline P02 regression added; academic semantics pending approval) |
| H5I1-04 | MEDIUM | P15 budget safety | Added single-event over-limit and unknown-cost-first tests; added `unknownCostAtLimit` guard in `simulation.ts`; documented post-threshold single-event caveat in cost-accounting A16 | FIXED_AND_VERIFIED |
| H5I1-05 | LOW | Report accuracy | `report.md` headline counts were stale (49/17/2/1 speech; 30/18 cost) vs post-fix (50 tests, 14/1/4/1; 32 tests, 18/1/1) | FIXED_AND_VERIFIED (report rewritten with final counts) |

## 3. H5-I2 first-pass findings and re-review

| Finding | Severity | Domain | Correction applied | Re-review disposition |
| --- | --- | --- | --- | --- |
| H5I2-P23-01 | MEDIUM | P23 J6 mapping | Capacity cross-domain paragraph aligned to Run 6A brief J6-11..J6-14 and `cross-domain-journeys.md`; authorization path refs labelled existence-check only | FIXED_AND_VERIFIED (later aligned to prompt wording in final doc) |
| H5I2-P23-02 | LOW | Defensive evidence | Exact `--no-env-file` 108-test command and candidate SHA recorded; status caveats kept | FIXED_AND_VERIFIED |
| H5I2-P23-03 | LOW | Capacity smoke/allowlist | CLI rejects scenario `smokeEnabled` without `--smoke`; test added; allowlist documented as exact loopback `host:port` entries | FIXED_AND_VERIFIED |
| H5I2-P23-04 | INFO | Compatibility snapshot | Snapshot refreshed to 2026-12-23T23:31:20Z with Run 4 allowlist union requirements | DEFERRED (final integrated-SHA gate remains) |
| H5I2-P24-01 | MEDIUM | Stale Run 6B claim | Removed `not present in Run 6A`/`not yet present` text from generator/render/journeys; docs regenerated; repo grep clean | FIXED_AND_VERIFIED |
| H5I2-P24-02 | MEDIUM | A20 traceability evidence | A20 evidence corrected; roadmap CSV validator checks 24 unique P01–P24 rows and 4 non-empty cells; negative unit/CLI tests added | FIXED_AND_VERIFIED |
| H5I2-P24-03 | LOW | Dependency labels | Validator enforces Run 4 `{P10,P11,P16,P17}` and Run 5 `{P09,P13,P18,P19,P20,P21,P22}` subsets; negative test added; scenario labels corrected | FIXED_AND_VERIFIED |
| H5I2-P24-04 | INFO | Proposed-vs-approved | No defect; existing invariants preserved and verified | INVALID_WITH_EVIDENCE (no defect) |
| C-01 | MEDIUM | J6 consistency | Capacity J6 mapping aligned with prompt/cross-domain doc (J6-13 authorization, J6-14 diagnostics; retry/cancel mention moved under J6-12) | FIXED_AND_VERIFIED |
| C-02 | INFO | Roadmap status depth | Validator now enforces row shape/non-empty cells; full semantic alignment of status/OPEN wording remains review-by-reference in `roadmap-traceability.md` | DEFERRED_WITH_JUSTIFICATION |
| C-03 | INFO | CLI roadmap negative | Added CLI negative test for broken roadmap CSV path | FIXED_AND_VERIFIED |

## 4. Post-fix verification summary

- Speech tests: 50 pass, 0 fail (5 files); CLI JSON summary `PASS_OFFLINE: 14`,
  `PARTIALLY_VERIFIED_OFFLINE: 1`, `PREPARED_NOT_EXECUTED: 4`, `BLOCKED_ENVIRONMENT: 1`,
  `FAIL: 0`.
- Cost tests: 32 pass, 0 fail (4 files); CLI exit 0; actual pricing `UNCONFIGURED`.
- Capacity tests: 20 pass, 0 fail; pure simulation default, smoke opt-in guard verified.
- UAT tests: 27 pass, 0 fail; validator CLI exit 0 baseline / 1 mutated; route, dependency,
  bidirectional coverage and roadmap CSV checks pass.
- All validation tests: 134 pass, 0 fail, 1358 expect calls across 15 files; full
  package docs regenerated and idempotent.
- H5 coordinator post-fix re-review (`review-H5-rereview.md`): all code/evidence
  findings fixed except H5-04 doc completion and snapshot freshness at the moment of
  that audit; `gates.csv`, `review.md`, `README.md`, final `report.md` and refreshed
  compatibility snapshot 2026-12-23T23:44:29Z now exist (G21 PASS), so the remaining
  doc items are closed in the final evidence commit.
- H5-I1 re-review: verdicts P03 `PARTIALLY_VERIFIED_OFFLINE`, P15 `PASS_OFFLINE` with
  caveats; H5I1-01/02/04 fixed, H5I1-03 blocked external decision, H5I1-05 doc count
  fixed by final report rewrite.
- H5-I2 re-review: verdicts P23 `PASS_OFFLINE` conditional on external gates, P24
  `PASS_OFFLINE preparation (not pilot-ready)`; all P23/P24 findings fixed; C-01/C-03
  fixed, C-02 deferred info; compatibility snapshot refreshed to final local refs
  (`conversation-production` `47871a3`, `conversation-resilience` `1c594ec`).

## 5. Remaining blockers / non-approvals

- Live Azure Speech accuracy, region/locale/credentials, privacy/consent (`O-11/O-12`),
  rubric/CEFR calibration (`O-03`), Vocab retry/aggregation (`O-06`), actual pricing and
  budget caps, conversation max-duration/global cost kill-switch (`CON-06`, `POC-06`).
- Run 4/Run 5 integrated candidate completion, final integrated-SHA gates, and
  `scripts/test/fast-suite.ts` allowlist union.
- Real local smoke / production-like capacity / tenant-ownership E2E / final security
  review / physical-device and participant UAT remain Run 6B or release gates.
- Original H5 reviewer model route `9router/opg/subq-savant-1.4-free` is upstream
  deprecated (410); recovery used H5-authorized `9router/opg/hy4-flash` with explicit
  deviation recorded.

## 6. Final review verdict

Offline engineering claims for P03/P15/P23/P24 are substantiated with the partial and
prepared states above. No claim of live-provider accuracy, actual pricing, production
capacity, final security approval, physical-device validation or participant acceptance
is made. Final integrated release remains gated on Run 4/Run 5 integration, release
gates and explicit Run 6B approvals.
