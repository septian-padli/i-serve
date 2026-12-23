# RUN 6A Roadmap Traceability (P01–P24)

> Every roadmap ID is traceable to existing offline evidence, Run 6A validation
> preparation, or an explicit pending dependency/decision. A status here is not a
> claim of live-provider, production-capacity, final-security or participant approval.

| Roadmap ID | Area | Existing evidence | Run 6A contribution / validation | Status in Run 6A |
| --- | --- | --- | --- | --- |
| P01 | Conversation completion safeguards | `docs/feature/conversation/objective-lifecycle/p01-1/report.md`, `p01-2/report.md`, Run 3.1 report | J6-20 UAT traceability; no runtime change | `ALREADY_SATISFIED` (offline); live semantic validation pending Run 6B |
| P02 | Speaking assessment | `tests/conversation/speech-pronunciation-policy.test.ts`, `docs/feature/conversation/run-2-1/acceptance.md`, Run 3.1 gates | H1 speech adapter/fixture validation (`speech-validation.md`), J6-01..J6-04 | `PASS_OFFLINE` (Run 6A), Azure accuracy pending Run 6B |
| P03 | Azure Speech offline validation tooling | Run 6A H1 | `scripts/validation/speech/**` (50 tests), `speech-validation.md`, `speech-fixture-matrix.md` | 14 PASS_OFFLINE, 1 PARTIALLY_VERIFIED_OFFLINE (A13), 4 PREPARED_NOT_EXECUTED (A12/A17/A18/A19), 1 BLOCKED_ENVIRONMENT (A20); live Azure not run |
| P04 | Catch the Point mixed-answer distinctions | Run 3 `report.md`/`acceptance.md`, `tests/activity/p04-mixed-answer-assessment.test.ts` | UAT scenarios (H4), traceability only; no runtime change | `ALREADY_SATISFIED` (offline); final formula `BLOCKED_EXTERNAL_DECISION` |
| P05 | Vocabulary withholding/policy | Run 3 `p05` evidence, `tests/vocab-focus/p05-*.test.ts` | UAT Language Boost scenarios (H4) | `ALREADY_SATISFIED` (offline); academic policy `BLOCKED_EXTERNAL_DECISION` |
| P06 | Golden calibration and oracle | Run 3 calibration evidence, `tests/calibration/**` | Cost independent oracle (H2) as separate validation pattern | `ALREADY_SATISFIED` (offline); human ratings/tolerances pending |
| P07 | AI readiness and config binding | `docs/feature/conversation/run-2-1/acceptance.md` (P07-A01..A12) | Offline isolation check (M0), provider-mode evidence | `ALREADY_SATISFIED` (offline); real-provider model/credential validation pending |
| P08 | Academic content readiness | `docs/feature/conversation/run-2-1/acceptance.md` (P08), Run 3 `academic-decisions.md` | UAT research/proposed distinctions (H4) | `PARTIALLY_VERIFIED_OFFLINE` (source gap / researcher decisions pending) |
| P09 | Learning audio | Run 5 scope (in progress) | UAT TTS/Learning scenarios mark dependency pending | `NOT_RUN` in Run 6A; Run 5 dependency |
| P10 | Privacy, consent and data lifecycle | Run 4 scope (in progress); privacy withholding evidence in prior runs | Offline privacy/no-PII validation in speech/cost/capacity artifacts | `NOT_RUN` complete lifecycle; Run 4 dependency; live UAT consent pending |
| P11 | CSV export | Run 4 scope (in progress) | UAT researcher/lecturer export scenario marked pending | `NOT_RUN` in Run 6A; Run 4 dependency |
| P12 | Contextual draft restrictions | Run 3/3.1 `contextual-regression.md`, `tests/activity/p12-*.test.ts` | UAT contextual eligibility scenario marked proposed/pending mapping | `ALREADY_SATISFIED` (offline/draft default OFF); academic mapping pending |
| P13 | Conversation resilience | Run 5 scope (in progress) | UAT reconnect/timeout scenarios marked pending | `NOT_RUN` in Run 6A; Run 5 dependency |
| P14 | Worker recovery/reliability | `docs/feature/conversation/run-2-1/acceptance.md` (P14), `tests/worker/assess-recovery.test.ts` | Cost replay/idempotency accounting (H2) supports this contract | `ALREADY_SATISFIED` (offline) |
| P15 | AI cost estimation and usage accounting | Run 6A H2 | `scripts/validation/cost/**` (32 tests), `cost-accounting.md`, `cost-scenarios.md` | 18 PASS_OFFLINE, 1 PARTIALLY_VERIFIED_OFFLINE (A17), 1 PREPARED_NOT_EXECUTED (A20); actual pricing `UNCONFIGURED` |
| P16 | Student results | Run 4 scope (in progress); UAT student scenario | UAT results/history/withheld scenarios marked pending | `NOT_RUN` in Run 6A; Run 4 dependency |
| P17 | Lecturer monitoring | Run 4 scope (in progress); UAT lecturer scenario | UAT monitoring/inspection scenarios marked pending | `NOT_RUN` in Run 6A; Run 4 dependency |
| P18 | Authentication | Run 5 scope (in progress); existing auth tests `tests/auth/**`, defensive references | H3 defensive evidence references; UAT auth journeys marked pending | `PARTIALLY_VERIFIED_OFFLINE` via existing tests; Run 5 dependency for new changes |
| P19 | Browser compatibility | Run 5 scope (in progress); existing E2E evidence | UAT browser/device checklist marked pending | `NOT_RUN` in Run 6A; Run 5 dependency; physical devices pending |
| P20 | Backup and restoration | Run 5 scope (in progress) | H3 prerequisites review references Run 5 ownership | `NOT_RUN` in Run 6A; Run 5 dependency |
| P21 | Operational diagnostics | Run 5 scope (in progress); existing logging tests | H3 log/redaction evidence references; H3 capacity harness diagnostic redaction | `PARTIALLY_VERIFIED_OFFLINE` via existing tests; Run 5 dependency |
| P22 | UX and accessibility | Run 5 scope (in progress); UAT Indonesian/English and device criteria | UAT plan/scenarios prepare journeys; no UI runtime change | `NOT_RUN` in Run 6A; Run 5 dependency; physical UAT pending |
| P23 | Capacity and defensive readiness | Run 6A H3 | `scripts/validation/capacity/**` (20 tests), `capacity-readiness.md`, `defensive-readiness.md` | 9 PASS_OFFLINE, 7 FIXED_AND_VERIFIED_OFFLINE, 3 PARTIALLY_VERIFIED_OFFLINE, 1 BLOCKED_ENVIRONMENT (A08); no production capacity/final security claim |
| P24 | UAT preparation | Run 6A H4 | 17 scenarios, UAT-RS-01..09, `uat-plan.md`, role docs, `uat-acceptance-matrix.csv` (26 tests) | `PREPARED_NOT_EXECUTED` (20 IDs; scenario status PROPOSED); actual UAT pending Run 6B |
