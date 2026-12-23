# RUN 6A Cross-Domain Validation Journeys (J6-01..J6-20)

> Prepared and verified offline where marked. UAT journeys are prepared packages,
> not executed participant tests. No live provider, production target, real
> participant or physical device was used.

| Journey | Requirement | Status | Evidence |
| --- | --- | --- | --- |
| J6-01 | Valid synthetic audio reaches fake speech assessment contract | PASS_OFFLINE | H1 `scripts/validation/speech/`, `tests/validation/speech/adapter-contract.test.ts`, `response-contract.test.ts`, `cross-domain.test.ts`; `speech-validation.md` |
| J6-02 | Silent audio results in insufficient evidence | PARTIALLY_VERIFIED_OFFLINE (empty/zero-sample and synthetic provider NoMatch/InitialSilenceTimeout produce insufficient; non-empty silent PCM detection depends on provider) | H1 `cancellation-contract.test.ts`, `fixtures-cases.ts` (`no-match`, `initial-silence-timeout`, `zero-valued-silence`), `speech-fixture-matrix.md` |
| J6-03 | Technical speech failure does not produce fabricated learner score | PASS_OFFLINE | H1 `response-contract.test.ts` (`http-401/429/503`, network throw), `cross-domain.test.ts`; technical failure `metrics: null`, `billed: false` |
| J6-04 | Malformed speech response handled safely | PASS_OFFLINE | H1 `response-contract.test.ts` (`malformed-json`, `array-root`, `unknown-recognition-status`, `malformed-metric-types`, `nan-metric`, out-of-range → null) |
| J6-05 | Synthetic conversation usage event produces deterministic cost under illustrative pricing | PASS_OFFLINE | H2 `tests/validation/cost/scenarios.test.ts`, `accounting.test.ts`; `cost-accounting.md` / `cost-scenarios.md` |
| J6-06 | Missing pricing rule produces unconfigured result, not invented zero | PASS_OFFLINE | H2 `calculator.ts` `UNCONFIGURED`, `policies.test.ts`, `accounting.test.ts`; actual pricing status `UNCONFIGURED` |
| J6-07 | Retry accounting follows explicit fixture policy | PASS_OFFLINE | H2 `policies.test.ts` (`retryOf`, `upstreamAttempted`); retries priced per configured synthetic model, not silently dropped as replay |
| J6-08 | Cached learning audio does not create duplicate generation charge | PASS_OFFLINE | H2 `calculator.ts` cache-hit `NOT_CHARGED(cache_hit)`, `policies.test.ts`, `scenarios.test.ts` |
| J6-09 | Synthetic budget limits prevent excess simulated usage | PASS_OFFLINE | H2 `simulation.ts` block/warn, `policies.test.ts`, `scenarios.test.ts`; budget thresholds are synthetic only |
| J6-10 | Usage reports exclude raw user content | PASS_OFFLINE | H2 `calculator.ts` strict schema/opaque refs, `run.ts` reports, `policies.test.ts`/`scenarios.test.ts` hygiene checks |
| J6-11 | Capacity simulation restricted to approved local resources | PASS_OFFLINE | H3 `scripts/validation/capacity/targets.ts` (`ALLOWED_LOCAL_TARGETS`, refusal tests), `capacity-readiness.test.ts` |
| J6-12 | Bounded local simulation terminates cleanly | PASS_OFFLINE | H3 `simulate.ts` deterministic seeded simulation, bounds enforcement, `capacity-readiness.test.ts`; no timers/network created |
| J6-13 | Established authorization/tenant-ownership regression checks remain effective | PASS_OFFLINE (existing pure tests; live E2E not run) | H3 `defensive-readiness.md` §2; pure suite 108 pass (auth, guard, ownership, logging tests); no DB/Docker; live authenticated E2E remains Run 6B/integration gate |
| J6-14 | Diagnostic artifacts contain no sensitive participant data | PASS_OFFLINE | H3 `capacity-readiness.test.ts` redaction tests; M0 `offline-isolation.md`; no secrets/PII in validation artifacts |
| J6-15 | UAT student journey covers successful completion and recovery | PREPARED_NOT_EXECUTED | H4 `uat-student.md`, `uat-scenarios.csv`, `tests/validation/uat/journeys.test.ts`; no participant UAT executed |
| J6-16 | UAT lecturer journey covers monitoring and result visibility | PREPARED_NOT_EXECUTED | H4 `uat-lecturer.md`, `uat-scenarios.csv`, `tests/validation/uat/`; Run 4 dependency labelled |
| J6-17 | UAT researcher checklist distinguishes proposed policy from approval | PREPARED_NOT_EXECUTED | H4 `uat-researcher.md`, `researcher-prerequisites.json`, `uat-plan.md` |
| J6-18 | Physical-device requirements remain explicitly pending | PREPARED_NOT_EXECUTED | H4 `uat-plan.md` device matrix; no device used |
| J6-19 | Real-provider validation requirements remain explicitly pending | PREPARED_NOT_EXECUTED | H1 `speech-fixture-matrix.md` §5 and `speech-validation.md`; H2 `cost-signoff` checklist; M0 `run-6b-prerequisites.md` |
| J6-20 | Every roadmap ID P01–P24 is traceable | PASS_OFFLINE | M0 `roadmap-traceability.md`; H4 `uat-acceptance-matrix.csv` / `scripts/validation/uat/coverage.ts`; roadmap validator tests |

## Interpretation rules

- `PASS_OFFLINE` means deterministic offline validation/tests ran successfully on
  the current branch; it is not a live-provider, production-capacity, security
  approval or participant-acceptance result.
- `PREPARED_NOT_EXECUTED` means the artifact/checklist/scenario was authored and
  structurally validated offline, but the real-world action belongs to an
  approved Run 6B.
- Child evidence paths are relative to the repository root after integration.
