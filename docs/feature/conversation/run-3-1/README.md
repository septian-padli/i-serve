# RUN 3.1 — Engineering Closure, Assessment Hardening and Offline Regression

Status: **RUN 3.1 PARTIALLY VERIFIED OFFLINE** (engineering closure strong; post-integration independent review and several browser-lifecycle coverage items remain open; academic and live-validation decisions remain open).
Parent base: `e9d94b36a9ea74b292b68c92a192f4c9cf2b13570b682dd49c706f3d5945bb28`.
Runtime/test candidate: `a499a158b7…` (full unit, integration, targeted E2E and final full Playwright executed on this candidate; analysis docs committed after).
Model routes: M0 session inherited `9router/fr/deepseek/deepseek-v4.1-flash` (declared deviation); H1–H5/H6 used authorized `9router/opg/hy4-flash` / `9router/opg/subq-savant-1.4-free` where recorded.

## Evidence map

| Document | Content |
| --- | --- |
| [report.md](report.md) | Main engineering report, gates, journeys, verdict and handover |
| [acceptance-reconciliation.md](acceptance-reconciliation.md) | Seven historical partial criteria, residuals and 80-criterion distribution |
| [synthetic-provenance.md](synthetic-provenance.md) | R3.1-01 H5-09 server-owned synthetic provenance design, migration and limits |
| [statistics-ordering.md](statistics-ordering.md) | R3.1-02 R21-05 commit-ordered revision and advisory lock |
| [boolean-normalization.md](boolean-normalization.md) | R3.1-03 complete 20-item Boolean inventory and allowlist |
| [vocabulary-regression.md](vocabulary-regression.md) | R3.1-04 P05 concurrency, retry, policy, withholding and I2-07 |
| [contextual-regression.md](contextual-regression.md) | R3.1-05 P12 replay, snapshots, post-mutation and registration |
| [browser-regression.md](browser-regression.md) | R3.1-06 H5R browser journey, E01–E20 coverage and gaps |
| [review.md](review.md) | H6 residual/compat findings, M0 corrections and open review gates |
| [orchestration.md](orchestration.md) | Harness topology, model routes, checkpoints and session deviations |
| [worktree-integration.md](worktree-integration.md) | Branches, commits, merges, conflicts and resolutions |
| [offline-isolation.md](offline-isolation.md) | Provider/network/storage isolation evidence |
| [migration-rollback.md](migration-rollback.md) | Additive migrations `0017`/`0018`, compatibility and rollback |
| [academic-reconciliation.md](academic-reconciliation.md) | Source hashes, counts, Boolean sources and source gaps |
| [dev-padli-compatibility.md](dev-padli-compatibility.md) | Read-only local dev-padli compatibility audit |
| [remaining-decisions.md](remaining-decisions.md) | Academic decisions and remaining engineering work |
| `gates.csv` | Gate-by-gate command, candidate, result, counts and limitations |

## Historical evidence

Run 2, Run 2.1 and Run 3 evidence under `docs/feature/conversation/run-2/`, `run-2-1/` and `run-3/` is preserved unchanged. Run 3.1 files are additive under `docs/feature/conversation/run-3-1/`.
