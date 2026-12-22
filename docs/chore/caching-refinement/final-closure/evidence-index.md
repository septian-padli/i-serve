# Evidence Index — FH-15 → FH-20

## Tracked (small, sanitized, reproducible)

- `docs/chore/caching-refinement/final-closure/benchmark-inputs.json` — versioned `fh06.1-v1` acceptance manifest binding B/F, cohort, roles, pointers, integrity hashes and SHA bindings.
- `docs/chore/caching-refinement/final-closure/benchmark-evaluation.json` — strict evaluator output (strict PASS).
- `docs/chore/caching-refinement/final-closure/benchmark-evaluation.txt` — human-readable evaluator output.
- `docs/chore/caching-refinement/final-closure/evidence/` — sanitized benchmark summary artifacts: `aggregate.json`, `measurement-run-{before,after}.json`, `fixture-manifest-{before,after}.json`, `fixture-parity.json`, `environment.json`, `source-integrity.json`, `targeted-scenarios-after.json`, `measurement-execution.json`, `dev-server-pause.json`, `dev-server-restore.json`.
- `scripts/benchmark/r04/historical-formatting-equivalence.json` — deterministic Prettier equivalence record for 11 historical scripts changed only by formatting commit `bf996e4e`; exact historical hashes remain required otherwise.
- Historical evidence referenced by the manifest remains unchanged under `docs/chore/caching-refinement/{r01.1,r02,fix-final}/...`.

## Local-only / private (retained outside Git)

Root: `$HOME/i-serve-evidence/fh15-fh20-20261223-run1/` (permissions 0700 dirs / 0600 files; `SHA256SUMS` at root).

- `archives/` — 17 original optimization/audit ZIPs verified byte-equal and readable, with `SHA256SUMS` and `inventory.txt`.
- `benchmark/attempt3-evidence/` — accepted matched-run raw observations (`raw-observations-*.csv`, `raw-system-*.csv`, endpoint totals), aggregate, measurement runs, fixture manifests, environment, source integrity, targeted scenarios, access-batching, pause/restore.
- `benchmark/logs/` — accepted run logs (`run-benchmark.log` was in `.tmp` logs4; included in archive), aggregate/targeted/verify logs.
- `benchmark/attempt1/` and `benchmark/attempt2/` — failed/invalidated benchmark evidence (projection-gate regression and latency measurement instability).
- `unit-evidence/` — G17 baseline/candidate unit snapshot logs, `comparison.json`, `manifest.json`.
- `gates/` — all G01–G19 logs, including diagnostic audio E2E isolates and final standby logs.

The temporary `.tmp/fh15-fh20-run1/` run directory under the main worktree is ignored and may be removed after archival; the private archive above is the durable copy.

## Recovery / re-check requirements

1. To re-run strict semantic acceptance against the committed summary evidence, execute:
   `bun scripts/benchmark/caching-closure/evaluate.ts --root <caching-refinement-worktree> --input docs/chore/caching-refinement/final-closure/benchmark-inputs.json --expected-candidate 13d7f482a89a69a1d98a39a5a5c85d5d588d8d8c2d3df109d67428c60dd8d1c7`
   The manifest references only tracked historical evidence and `final-closure/evidence/`, so it is self-contained.
2. To inspect raw observations or re-run the harness, restore `benchmark/attempt3-evidence/` from the private archive to a clean ignored output ROOT and use the R04 scripts from F with pinned B/F refs; do not write into historical evidence directories.
3. Re-run evidence gate checks with `bun run test:evidence -- check --dir <EVID> --baseline B --candidate F --head`; EVID must be the unit-evidence directory produced by `test:evidence run` for F.
4. Baseline snapshot B needs the documented temporary type-only annotation workaround only if rebuilt from B; F builds cleanly without it.
