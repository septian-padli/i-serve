# Evidence Index

**Private evidence root (not committed):**
`$HOME/i-serve-evidence/f1-investigation-20261223-103903/`

Historical private evidence (unchanged):
`$HOME/i-serve-evidence/post-merge-closure-20261223-run2/benchmark-r04/`,
`$HOME/i-serve-evidence/fh15-fh20-20261223-run1/benchmark/attempt3-evidence/`.

## Private artifacts in this run

| Path | Contents |
|---|---|
| `checkpoint.md` | Resumable investigation checkpoint |
| `workers/W01.md … W06.md`, `W04R.md`, `W04-terminated.txt` | Independent investigation reports (six workers; W04 stalled and was retried with reduced scope) |
| `balanced2/block1-before` … `block8-after/` | Primary clean counterbalanced catalog campaign (12 reps/block, 8 blocks); raw observations, system CSV, logs, host snapshots |
| `practice-balanced/block1-before`, `block2-after`, `block3-after`, `block4-before/` | Practice negative control (8 reps/block, ABBA) |
| `trace/before.json`, `trace/after.json` | Browser timing trace (8 reps per snapshot) with resource entries and long tasks |
| `trace-warm.ts` | Private trace harness script (same instrumentation for both arms) |
| `balanced/` | Exploratory campaign 1 (contaminated by active workers/other test); retained, not primary |
| `smoke/` | 1-rep harness smoke for both snapshots |
| `build-before.log`, `build-after.log`, `build-*.exit` | Production build logs/exit codes |
| `seed-before.log`, `verify-fixtures.log` | DB seed and fixture parity |
| `balanced2-campaign.log`, `practice-campaign.log` | Block execution timestamps |

## Key checksums (SHA-256, private evidence samples)

- `balanced2/block1-before/raw-observations-before.csv`: `697e9be694c2c83396f4c0121e5779bc721b84d40b31e6447410feea17e89d5b`
- `practice-balanced/block1-before/raw-observations-before.csv`: `ebbb84c515d666e21b2854b32558d734f94bdffc43b37b76314ed3b93565065b`
- `trace/before.json`: `f3b53936d8adc797bf65ff69e4090c7793cff8dc791e36a40a62930b6730292f`
- `trace/after.json`: `4cec797a35554c84844924c0a7a5c92b7da324f85134f7d1692e43dd30d31fa6`

Full `SHA256SUMS` for raw evidence is stored privately in the evidence root; raw logs, traces,
cookies and large artifacts are not committed. Committed files contain only sanitized summaries
and aggregate numbers.

## Committed artifacts

- `docs/chore/caching-refinement/f1-investigation/00-status.md` … `09-evidence-index.md`
- `scripts/benchmark/r04/balanced-diagnostic.ts` + `balanced-diagnostic.test.ts`
- `docs/DECISIONS.md` ADR-102

Historical evidence under `docs/chore/caching-refinement/` and `docs/chore/caching-refinement/r0*`
was not modified.
