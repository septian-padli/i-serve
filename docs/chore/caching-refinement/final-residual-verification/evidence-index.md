# Evidence Index — Final Residual Verification
**Campaign:** `final-residual-verification-20261223` · **Candidate:** `6504afe` + tests/benchmark-script/docs delta (runtime source identical to `25a04e08`)
**Private raw evidence (outside Git):** `$HOME/i-serve-evidence/final-residual-verification-20261223/`
**Previous evidence (untouched):** `$HOME/i-serve-evidence/final-performance-acceptance-20261223/` — `SHA256SUMS` 172 entries, verified 172/172 OK.
## Tracked files
| Path | Purpose |
|---|---|
| `report.md` | Executive report, candidate identity, latency/R05/quality/offline summary, owner checkpoint |
| `provenance-and-protocol.md` | Identities, runtime equivalence, previous evidence applicability, frozen confirmation design |
| `rv-register.md` | RV-01..RV-12 findings, changes, verification, remaining risk, dispositions |
| `model-routing-and-agent-ledger.md` | Requested/observed routes, agent assignments, dispatch/recovery notes |
| `offline-verification.md` | Application-level offline controls, sandbox egress restriction, limitations |
| `roadmap-reconciliation.md` | PA/N/F/FH/R0-R08/FIX/Test Optimization/T-R09/RV/DEF/TEST reconciliation |
| `evidence-index.md` | This index |
| `checkpoint.md` | CP0–CP8 checkpoints, final git/cleanup status, resume instructions |
| `evidence/latency-confirmation-summary.json` | Sanitized summary of new catalog/practice confirmations (per-arm/step stats, blocks, permutation, environment controls, secondary bootstrap) |
| `evidence/r05-summary.json` | Sanitized R05 scale comparison + recompute/SQL/checksums summary |
| `evidence/quality-regression.json` | Static/E2E/quality check results and preserved failure/retry history |
| `independent-reviews.md` | S5/S6 verdicts, required corrections, H0 resolutions, disagreements |
| `reports/H1-final.md` (with H0/S5 errata), `H2-report.md`, `S1-report.md`, `S2-report.md`, `S2-followup.md`, `S3-report.md`, `S3-impl-report.md`, `S4-report.md`, `S5-review.md`, `S6-review.md` | Assigned agent and independent review reports (sanitized) |
| `evidence/checksums.sha256` | Tracked package checksum manifest |
## Private evidence structure (raw, not committed)
- `logs/` — bench/test/build/seed/launch logs; `r05-*`, `r04-*`, `balanced-*`, `e2e-*`
- `balanced/catalog-confirm/` — 16 blocks × 2 arms raw CSVs/manifests; `balanced/catalog-confirm-interrupted-attempt1/` preserved invalid attempt; `balanced/practice-confirm/` 8 blocks
- `balanced/latency-confirmation-summary.json`, `catalog-confirm-summary.json`, `practice-confirm-summary.json`
- `r05/` — `db-flow-{before,after}.json`, `recompute-{before,after}.json`, scale-workload/fixture manifests, plans, `r05-summary.json`
- `benchmark/` — R04 fixture manifests/parity, logs (raw confirmation raw data under balanced/)
- `quality/` — static/lint/format/contracts/E2E logs, `quality-regression.json`, `rv-quality.patch`
- `reports/` — full agent reports including S3-impl/follow-ups; `reviews/` S5/S6
- `campaign-manifest.md`, `checkpoints.md`, `latency-confirmation-design.md`, `ownership-register.md`
- `SHA256SUMS` — generated at close (count recorded in `checkpoint.md`).
## Verification notes
- Previous private evidence SHA-256 manifest verified 172/172 OK; not modified.
- New private evidence `SHA256SUMS`: **282 entries verified 282/282 OK**; tracked sanitized JSON files parse (`jq` verified for `evidence/*.json`); tracked package checksums in `evidence/checksums.sha256`.
- New private evidence structure includes `balanced/catalog-confirm-interrupted-attempt1` (excluded invalid attempt), full raw confirmation CSVs/manifests, R05 DB-flow/recompute/fixture/plan JSONs, logs, quality logs, reports, and the frozen design/ownership manifests.
- No secrets, real participant data, voice recordings, production data, or credentials are in tracked evidence; synthetic test credentials remain only in harness code/private logs as previously handled.
- Campaign cleanup verified: temporary r04/r05/rv-quality worktrees and temp dirs removed; campaign containers absent; only user worktrees remain; no commit/push performed.
