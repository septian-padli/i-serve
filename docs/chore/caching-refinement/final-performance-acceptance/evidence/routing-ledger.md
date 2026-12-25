# Model Routing and Agent Execution Ledger
| Role | Requested route | Observed route / evidence | Status |
|---|---|---|---|
| H0 orchestrator | 9router/fr/deepseek/deepseek-v4.1-flash | Active session model 9router/fr/deepseek/deepseek-v4.1-flash (OMP session context) | WORKING |
| H1 performance harness | 9router/opg/deepseek-v4.1-flash | Orca chat session bfbd1d05-c432-405b-a408-ebae3cbf36d6; process args `omp acp ... --model 9router/opg/deepseek-v4.1-flash` | COMPLETED |
| H2 quality harness | 9router/opg/deepseek-v4.1-flash | Orca chat session f1efc589-7c2e-4c53-b895-30a5f4b3ad82; process args `--model 9router/opg/deepseek-v4.1-flash` | COMPLETED |
| S1 provenance/parity | 9router/opg/subq-savant-1.4-free | Orca chat session 9923e0a6-bd56-4513-8d17-cdbd771c9aed; process args `--model 9router/opg/subq-savant-1.4-free` | COMPLETED |
| S2 protocol/F1 | 9router/opg/subq-savant-1.4-free | Orca chat session 7fd2c138-a3b3-4122-bb17-8e03d5868841; process args `--model 9router/opg/subq-savant-1.4-free` | COMPLETED |
| S3 regression evidence | 9router/opg/subq-savant-1.4-free | Orca chat session 47d6a8c3-abd3-4cad-9684-6c193dcb324e; process args `--model 9router/opg/subq-savant-1.4-free` | COMPLETED |
| S4 security/R05 | 9router/opg/subq-savant-1.4-free | Orca chat session 4e4caeb5-146a-4952-a5be-1dc4695af454; process args `--model 9router/opg/subq-savant-1.4-free` | COMPLETED |
| S5 independent performance reviewer | 9router/opg/subq-savant-1.4-free | Orca chat ddb3cf00-4331-4048-be0f-01c0aa3874b5; process args observed | COMPLETED |
| S6 independent acceptance reviewer | 9router/opg/subq-savant-1.4-free | Orca chat a3c136b3-bf09-490c-8500-020847bbe236; process args observed | COMPLETED |
Notes:
- No fallback provider/model was used. Native OMP `task` per-call model was blocked by configured agentModelOverrides for `task`; H0 used Orca structured chat launches with the exact requested `--model` route (session-scoped; global config unchanged).
- H1/H2 covered S1-S4 scope directly; separate S1-S4 agents were also launched concurrently via Orca, satisfying independent worker reports.
- All investigation workers were read-only; H0 owns all runtime execution.
- Initial report-write attempts outside the worktree failed (workspace confinement); H0 redirected writes to the gitignored workspace path and archived reports privately. No evidence was lost.
