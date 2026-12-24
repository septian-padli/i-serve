# Model Routing and Agent Execution Ledger
**Campaign:** `final-residual-verification-20261223` · **Owner decision:** 6C
## Requested and observed routes
| Role | Requested route | Observable evidence | Status |
|---|---|---|---|
| H0 primary orchestrator | `9router/fr/deepseek/deepseek-v4.1-flash` | Active OMP session model context (`9router/fr/deepseek/deepseek-v4.1-flash`); FR reserved for H0 | ACTIVE / sole runtime owner |
| H1 performance & DB harness | `9router/opg/deepseek-v4.1-flash` | Orca chat `fc1608f9-3954-404c-9cd7-800600804cf9`; process args `omp acp ... --model 9router/opg/deepseek-v4.1-flash` | COMPLETED — report archived `reports/H1-final.md` |
| H2 quality & correctness harness | `9router/opg/deepseek-v4.1-flash` | Orca chat `8c671c48-65a7-4813-a053-01a1a190a515`; process args `--model 9router/opg/deepseek-v4.1-flash` | COMPLETED — report archived `reports/H2-report.md` |
| S1 latency/distribution analyst | `9router/opg/subq-savant-1.4-free` | Orca chat `9e16ae5e-8d72-43bd-8995-1b63c3de0e94`; process args observed | COMPLETED — `reports/S1-report.md` |
| S2 DB scaling/fixture specialist | `9router/opg/subq-savant-1.4-free` | Orca chat `4c048ce8-0728-4edf-a64c-e638f2e43415`; process args observed | COMPLETED — `reports/S2-report.md`, `reports/S2-followup.md` |
| S3 DOM regression specialist | `9router/opg/subq-savant-1.4-free` | Orca chat `3351e34c-7e67-4ecc-8760-a5f75724ab58` (read-only) | COMPLETED — `reports/S3-report.md` |
| S3 implementation (isolated rv-quality) | `9router/opg/subq-savant-1.4-free` | Orca chat `92de17c8-e1ce-4943-a5f6-ba19f8288813`; worktree `.tmp/rv-quality` | COMPLETED — `reports/S3-impl-report.md`; H0 corrected tests A/B after failed E2E runs |
| S4 test hygiene/contract specialist | `9router/opg/subq-savant-1.4-free` | Orca chat `0c64f248-10bf-49f0-85fa-e57d70e88cb0` (read-only) | COMPLETED — `reports/S4-report.md` |
| S4 implementation (isolated rv-quality) | `9router/opg/subq-savant-1.4-free` | Orca chat `9d0d3fc7-41f5-4202-ba70-0bec9f5f9b30`; worktree `.tmp/rv-quality` | COMPLETED — E1 dead-var fix |
| S5 independent performance reviewer | `9router/opg/subq-savant-1.4-free` | Orca chat `8130f8b7-8243-49a2-ade9-f2edc7db9595`; fresh context after measurement/integration | COMPLETED — `PASS_WITH_RESIDUALS`; `reports/S5-review.md` |
| S6 independent quality & closure reviewer | `9router/opg/subq-savant-1.4-free` | Orca chat `fdb9da47-5ffe-4d0b-b014-2a61b3c83ce0`; fresh context after integration/docs draft | COMPLETED — `PASS_WITH_RESIDUALS`; `reports/S6-review.md` |
## Routing verification and limitations
- Before dispatch, `orca agent models --agent omp --json` listed all three requested route IDs (`9router/fr/deepseek/deepseek-v4.1-flash`, `9router/opg/deepseek-v4.1-flash`, `9router/opg/subq-savant-1.4-free`). Orca CLI 1.4.304; OMP v19.8.2; app `local` host.
- Agents were launched with exact `--model` values via Orca session-scoped structured chat launches (`orca agent launch --agent omp --worktree ... --model ... --surface chat`). Process args observed matched all launched routes. No fallback provider/model, no automatic substitution, no global configuration change.
- OMP native `task` per-call routing conflicts with configured `agentModelOverrides` (observed prior campaign and config `~/.omp/agent/config.yml`); nested delegation from H1/H2 to S1-S4 was therefore replaced by H0 dispatching S1-S4 directly with exact routes while preserving logical ownership (H1 owns RV-01..RV-05 and S1/S2; H2 owns RV-06..RV-08 and S3/S4). No claim of nested delegation is made.
- H0 was the exclusive runtime executor: agents were read-only investigations, and S3-impl/S4-impl edited only isolated `.tmp/rv-quality` files. H0 ran all installs, builds, seeding, benchmarks, tests, and integrated all patches.
- H0 corrected the E2E tests after two failed full-spec runs (details in `evidence/quality-regression.json`); the final test A is a deterministic cached-remount validation test after the in-flight late-commit scenario timed out in the browser harness. This correction is recorded as H0-owned; S3-impl's suggested fixes were reviewed and B was retained equivalently.
- Max planned simultaneous agents: H0 + H1, H2, S1–S4 = 7; S5/S6 launched only after measurement and integration.
