# Evidence Index — Final Performance Acceptance
**Campaign:** `final-performance-acceptance-20261223` · **Frozen candidate:** `25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178` (tree `6e0c203200cc701e1ce9739a36f348d6d224f9ca1baa795cb794a3ece036ce47`)
**Baseline B:** `bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f`
**Private raw evidence (outside Git):** `$HOME/i-serve-evidence/final-performance-acceptance-20261223/`
**Tracked sanitized evidence:** `docs/chore/caching-refinement/final-performance-acceptance/evidence/` and `reports/`.
## Tracked files
| Path | Purpose |
|---|---|
| `provenance-and-protocol.md` | Freeze, ancestry, semantic comparison decision, frozen R04 criteria, offline confirmation |
| `report.md` | Final performance acceptance report, gate table, performance tables, F1 disposition, residuals, owner checkpoint |
| `roadmap-reconciliation.md` | PA/N/F/FH/T-R09 mapping and disposition |
| `evidence-index.md` | This index |
| `checkpoint.md` | Campaign state and resume instructions |
| `evidence/campaign-manifest.md` | CP0 manifest |
| `evidence/routing-ledger.md` | Requested vs observed model routes and agent execution |
| `evidence/evidence-reuse-matrix.md` | Reuse classifications and missing coverage |
| `evidence/quality-gate-results.md` | G01-G18, R05 targeted, R04, counterbalanced gate ledger |
| `evidence/r04-aggregate.json` | Sanitized paired R04 B vs HEAD aggregate (712 KB; SHA-256 `da8b08681315958e2806d99f9d87086d5e482ad7e7c558c6a4f2147f47c10787`) |
| `evidence/benchmark-inputs.json` | HEAD-bound acceptance manifest (historical D01/D02 preserved) |
| `evidence/benchmark-evaluation.json` / `.txt` | Strict evaluator result: PASS |
| `evidence/measurement-execution.json` | Formal R04 timings and commit binding |
| `evidence/environment.json` | Host/toolchain/offline environment |
| `evidence/fixture-parity.json` | R04 fixture parity identical=true, 21 tables |
| `evidence/source-integrity.json` | Clean snapshot/main integrity; 107 historical checks, 0 mismatches |
| `evidence/targeted-scenarios-after.json` | R04 targeted 31/31 |
| `evidence/counterbalanced-summary.json` | Counterbalanced catalog/practice descriptive summary |
| `evidence/r05-db-flow-before.json` / `-after.json` | Targeted R05 scale-6 deterministic flow/SQL evidence |
| `evidence/r05-fixture-parity.json`, `r05-targeted-scenarios-after.json` | R05 fixture parity and 31/31 targeted probes |
| `evidence/unit-evidence-comparison.json`, `unit-evidence-manifest.json` | B vs HEAD full-unit evidence gate |
| `reports/H1-performance-readiness.md`, `H2-quality-readiness.md`, `S1-provenance-parity.md`, `S2-benchmark-protocol.md`, `S3-regression-evidence.md`, `S4-security-r05.md`, `S5-performance-review.md`, `S6-acceptance-review.md` | Assigned agent and independent review reports |
## Private raw evidence (not committed)
- `benchmark/` — raw observations (1,655 rows/snapshot), raw system CSV, endpoint totals, aggregate, manifest, evaluation, fixture manifests/parity, source integrity, environment, targeted, baseline workaround patch, build logs.
- `balanced/catalog/` — 8 blocks x 12 reps raw CSVs + manifest; `balanced/practice/` — 4 blocks x 8 reps raw CSVs + manifest; `balanced/summary.json`.
- `quality/` — G01-G18 logs and gate-results; `unit-evidence/` — B/HEAD unit logs, comparison, manifest.
- `r05/` — targeted R05 db-flow before/after JSON, fixture parity, targeted scenarios.
- `reports/` — task files and archived worker/reviewer reports.
- `logs/` — setup, build, benchmark, aggregate, targeted, balanced, R05 logs.
- `SHA256SUMS` — private evidence checksum manifest generated at close (see checkpoint).
## Historical evidence preserved unchanged
- `docs/chore/caching-refinement/final-closure/` (F, FH-15..20 attempt 3 PASS; attempt 2 adjudication)
- `docs/chore/caching-refinement/post-merge-closure/` (run2 B vs C: two mandatory INVESTIGATE, strict UNRESOLVED; R05 replacement on C)
- `docs/chore/caching-refinement/f1-investigation/` (B vs C root-cause measurement/order confound; counterbalanced diagnostic on C)
- `docs/chore/caching-refinement/fh06/`, `fh06-1/`, `fh07-12/`, `r01..r09-evidence/`, `test-optimization/runs/R09/`
- Historical R05 aggregate remains `UNVERIFIED` under D02; historical F1 INVESTIGATE preserved; five D01 historical-only FAILs remain visible.
