# Evidence Index — Run 2
**Private evidence root (outside Git):** `$HOME/i-serve-evidence/post-merge-closure-20261223-run2/`
**Preserved run1:** `$HOME/i-serve-evidence/post-merge-closure-20261223-run1/`
**Committed sanitized F1 aggregate:** `docs/chore/caching-refinement/post-merge-closure/evidence/r04-aggregate.json`
(SHA-256 `757d71830d9d550d9cc3483616032cdf1ff6917332de2de90c878136f5c11e6a`)

## Directory contents
- `gates/` — G01–G19 logs including initial audio failure, intermediate targeted webkit-timeout
  attempts, final targeted audio, full cross-browser rerun, build/artifacts, unit/integration,
  Garage, storage smoke, G17 evidence run, G18 check and G19 cleanup/health; explicit
  command/exit manifest at `gates/gate-results.json`.
- `build-r04.log`, `build-before.log`, `build-after.log` inside benchmark subdirs — snapshot build
  IDs and artifact checks.
- `benchmark-r04/` — fresh isolated R04 run:
  - `raw-observations-{before,after}.csv` (1,655 rows each), `raw-system-{before,after}.csv`,
    `endpoint-totals-*.csv`, `measurement-run-*.json`, `measurement-execution.json`,
    `environment.json`, `fixture-manifest-{before,after}.json`, `fixture-parity.json`,
    `targeted-scenarios-after.json`, `source-integrity.json`, `aggregate.json`,
    `benchmark-inputs-C.json`, `evaluation-C.json`, `evaluation-C.txt`,
    `baseline-type-workaround.patch`, `bundle-size-comparison.txt`, setup/build/aggregate logs.
- `benchmark-r05/` — fresh isolated R05 run:
  - `raw-observations-{before,after}.csv` (1,175 rows each), `raw-system-*.csv`,
    `endpoint-totals-*.csv`, `measurement-run-*.json`, `measurement-execution.json`,
    `environment.json`, `fixture-manifest-*.json`, `fixture-parity.json`, `aggregate.json`,
    `db-flow-{before,after}.json`, `recompute-{before,after}.json`, `plans-{before,after}.json`,
    `scale-fixture-{before,after}-{100,1000}.json`, `source-integrity.json`,
    `targeted-scenarios-after.json`, setup/seed/db-flow/plans/recompute/aggregate logs.
- `unit-evidence/` — G17 baseline B vs candidate `819db62` unit snapshots, comparison and manifest.
- `reviews/` — run2 worker W01/W02/W03 read-only reports (`w01.txt`–`w03.txt`) and fresh
  independent reviewer outputs (`run2-reviewer-A.txt`, `run2-reviewer-B.txt`,
  `run2-reviewer-C.txt`) and targeted `run2-rereview.txt`.
- `SHA256SUMS` — generated SHA-256 checksums for private evidence at close.

## Reproducing key checks
```bash
# F1 evaluator (manifest points to committed sanitized aggregate path)
cp "$HOME/i-serve-evidence/post-merge-closure-20261223-run2/benchmark-r04/benchmark-inputs-C.json" \
  .tmp/post-merge-closure-run2/benchmark-inputs-C.json
bun scripts/benchmark/caching-closure/evaluate.ts \
  --root "$PWD" --input .tmp/post-merge-closure-run2/benchmark-inputs-C.json \
  --expected-candidate cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d
# G17/G18 evidence verification (candidate source SHA before docs commit)
bun run test:evidence -- check --dir "$HOME/i-serve-evidence/post-merge-closure-20261223-run2/unit-evidence" \
  --baseline bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f \
  --candidate 819db6281375cc83244d4aeb84a0488a8d64848d3d8dc1f31ead29977412ab5f
```
Historical evidence under `docs/chore/caching-refinement/{r01.1,r02,fix-final,r04,r05}-evidence/` and
`final-closure/` was not modified; historical attempt adjudications remain preserved.
