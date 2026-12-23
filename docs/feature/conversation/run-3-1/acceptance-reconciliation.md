# RUN 3.1 Acceptance Reconciliation

Historical Run 3 matrix: `docs/feature/conversation/run-3/acceptance.md` (preserved unchanged; candidate `9f4d9565…`).
Run 3.1 runtime candidate: `a499a158b7…` (final documentation follows).
Labels keep engineering status separate from researcher/live-validation status.

## 1. Re-evaluation of the seven Run 3 PARTIALLY_VERIFIED_OFFLINE criteria

| ID | Run 3 status | Run 3 limitation | Run 3.1 implementation / evidence | Run 3.1 status | Remaining engineering gap | Remaining academic / live gap |
| --- | --- | --- | --- | --- | --- | --- |
| P04-A02 | PARTIALLY_VERIFIED_OFFLINE | 13/20 explanatory Boolean keys invalid | H3 allowlisted canonical + `True/False — explanation` normalization; 20/20 normalized, 0 rejected/unresolved; malformed/ambiguous/conflicting fail closed; P04 + academic parity tests pass | FIXED_AND_VERIFIED_OFFLINE | None for evidenced bank | Researcher D-02 to confirm allowlist; no real final formula |
| P05-A15 | PARTIALLY_VERIFIED_OFFLINE | No concurrency test | H4 `p05-hardening.test.ts`: two DB connections, barrier, cap/history/idempotency; full unit/integration pass | FIXED_AND_VERIFIED_OFFLINE | None | A09 real scoring policy unapproved |
| P05-A19 | PARTIALLY_VERIFIED_OFFLINE | No dedicated browser withheld terminal | H4 worker/API withheld terminal (+projections) tested; H5R browser result/lecturer/foreign-denial test passes; existing browser spec does not assert dedicated withheld terminal | PARTIALLY_VERIFIED_OFFLINE | Browser E04 withheld-terminal journey still missing | A09 policy unapproved |
| P12-A14 | PARTIALLY_VERIFIED_OFFLINE | No replay/snapshot test | H4 A14 replay/persistence tests; full suite pass | FIXED_AND_VERIFIED_OFFLINE | None | — |
| P12-A15 | PARTIALLY_VERIFIED_OFFLINE | No post-conversation-mutation test | H4 DB post-mutation immutable package tests; full suite pass | FIXED_AND_VERIFIED_OFFLINE | None | — |
| P12-A17 | PARTIALLY_VERIFIED_OFFLINE | Draft mapping not approved | Inventory reconciled: 80 source keys match canonical fixtures; illustrative fact/event names identified as non-existent and must be replaced | PARTIALLY_VERIFIED_OFFLINE | Engineering observation complete; final mapping blocked on researcher | Researcher D-07 per-question mapping |
| P12-A19 | PARTIALLY_VERIFIED_OFFLINE | No browser contextual insufficient flow | Server/DB insufficient-candidates atomic-failure tests pass; no dedicated browser activation-flag journey | PARTIALLY_VERIFIED_OFFLINE | Browser E06/E07 contextual journeys missing | Researcher D-07; draft mappings not activated for real participants |

## 2. Other Run 3 residuals re-evaluated

| Item | Run 3 state | Run 3.1 state | Evidence |
| --- | --- | --- | --- |
| H5-09 synthetic classification | MEDIUM open | FIXED_AND_VERIFIED_OFFLINE | Immutable `synthetic_provenance`, exact sealed tuple, fail-closed unknown/contradictory, title/config/rubric spoof tests, E2E trusted fixtures |
| R21-05 statistics ordering | LOW current defect | FIXED_AND_VERIFIED_OFFLINE | Commit-ordered revision + advisory lock; historical characterization inverted; concurrent barrier tests |
| H5-07 contextual registration | LOW coverage gap | FIXED_AND_VERIFIED_OFFLINE | Invalid registration rejected; activation without valid sealed config fails closed |
| I2-07 provider lock duration | LOW deferred | DEFERRED_WITH_JUSTIFICATION | Deterministic delayed-provider test measures serialization; correctness bounded; safe fix needs reservation redesign |
| I4-01 P12 snapshot evidence | LOW coverage gap | FIXED_AND_VERIFIED_OFFLINE | H4 replay/snapshot/post-mutation tests |
| J15 navigation/abort browser | MEDIUM coverage gap | PARTIALLY_VERIFIED_OFFLINE | Polling abort/stale unit tests + H5R result journey; dedicated browser navigate-away/abort/stale tests not added |
| G06 full unit | NOT_RUN (slot limit) | PASS via equivalent direct isolated runner | 2303 tests: 2299 pass, 4 skip, 0 fail |
| G07 full integration | NOT_RUN (slot limit) | PASS via equivalent direct isolated runner | 59 tests: 57 pass, 2 skip, 0 fail |
| G16 full Playwright | NOT_RUN (slot limit) | Run 3.1 final full Playwright executed via `run-suite e2e` (see `gates.csv`/`report.md`) | Full suite result recorded in final report |
| Academic source gaps | HIGH real validation | OPEN_ACADEMIC | Snapshot hashes identical; binary DOCX/Checklist absent; D-01..D-10 remain |

## 3. Historical 80-criterion distribution

| Historical label | Run 3 count | Run 3.1 count | Change |
| --- | ---: | ---: | --- |
| PASS_OFFLINE | 65 | 65 | unchanged |
| FIXED_AND_VERIFIED_OFFLINE | 3 | 7 | +4 (P04-A02, P05-A15, P12-A14, P12-A15) |
| ALREADY_SATISFIED | 5 | 5 | unchanged |
| PARTIALLY_VERIFIED_OFFLINE | 7 | 3 | −4 (remaining: P05-A19, P12-A17, P12-A19) |
| **Total** | **80** | **80** | — |

Engineering closure does not imply researcher approval: P04-A02 engineering is verified while D-02 researcher confirmation remains pending; P12-A17/P12-A19 remain partial because mapping approval and browser contextual evidence are incomplete. No real-participant score release, real provider call, CEFR certification, UAT or production readiness is claimed.
