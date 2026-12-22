# Evidence Gate Post-Execution Report

## Delivered

- `scripts/test/evidence.ts`: SHA-bound evidence gate with `run`, `check`, and `compare` subcommands.
- `scripts/test/run-suite.ts`: exports `runSuite(options)` with `cwd`, `env`, and redirected stdout/stderr so the gate can target archived snapshots while reusing preflight, ephemeral database lifecycle, SMTP stub, and worker isolation.
- `package.json`: adds `test:evidence`.
- `README.md` and `docs/TEST_STRATEGY.md`: document the freeze-only evidence gate, commands, SHA binding, and benchmark options.
- `docs/chore/evidence-gate/implementation-plan.md`: design and acceptance criteria.

No application source, schema, security, assessment, dependency, or product behavior was changed.

## Behavior

- `run --baseline <ref> --candidate <ref> [--out <dir>]` archives both commits with `git archive` into isolated snapshots, links only `node_modules`, runs full unit baseline then candidate serially through `runSuite` on ephemeral QA databases, parses Bun logs, compares failure ID multisets, records changed source/test/script/config/lockfile hashes, and writes `comparison.json` plus `manifest.json`.
- Log parsing requires a complete Bun summary footer and a failure count matching the extracted `(fail)` entries; incomplete or inconsistent logs make the verdict fail.
- Failure identity is `file::name`, with the test file resolved from the surrounding stack trace (or nearest test file header). New failures fail the gate; removed failures do not.
- `manifest.json` binds baseline/candidate SHA and tree SHA, source integrity, verdict/reasons, and SHA-256 hashes for every non-manifest artifact (`baseline.log`, `candidate.log`, `comparison.json`, optional benchmark files).
- `check --dir <dir> --candidate <ref> [--baseline <ref>] [--head]` re-resolves refs, checks SHA/tree binding, manifest artifact list and hashes, log parsing and failure parity, recomputed source integrity from git objects, recomputed verdict, benchmark exit code/artifact hashes, and optional HEAD equality.
- `compare --baseline-log <path> --candidate-log <path> [--out <path>]` runs the same parser and multiset comparison on existing logs without executing tests.
- Optional benchmark support runs the supplied shell command with `EVIDENCE_BASELINE_REF`, `EVIDENCE_BASELINE_SHA`, `EVIDENCE_CANDIDATE_REF`, `EVIDENCE_CANDIDATE_SHA`, `EVIDENCE_DIR`, `R08_BASELINE_REF`, `R08_CANDIDATE_REF`, and `R04_CANDIDATE_REF`; `--benchmark-artifacts <dir>` copies and hashes artifacts. A nonzero benchmark exit fails the verdict and check.

## Verification

### End-to-end evidence run

Executed serially on isolated snapshots and ephemeral QA databases:

```bash
bun run test:evidence -- run --baseline d5abe91 --candidate 5fe008a --out .tmp/evidence-gate/run-d5abe91-5fe008a
```

Actual result: exit `0`, verdict `PASS`, `new failures 0`.

| Snapshot            | Pass | Skip | Fail | Tests | Files |
| ------------------- | ---: | ---: | ---: | ----: | ----: |
| Baseline `d5abe91`  | 1657 |    4 |    3 |  1664 |   161 |
| Candidate `5fe008a` | 1669 |    4 |    3 |  1676 |   164 |

- Failure multisets are identical: 3 failures each, 0 new, 0 removed.
- The 3 failures are the pre-existing stale assertions in `src/features/student/student-views.test.tsx`, `src/features/lecturer/banner-repeater-item.test.tsx`, and `src/components/ui/select.test.tsx`.
- Source integrity recorded 30 changed files across the source/test/script/config/lockfile pathspecs.
- Baseline tree SHA `579e57e0f617be31fde9adfb4d60f48fd98b0bda5f0d9d722965e054ef3e6de6`; candidate tree SHA `cfef54882543bfac6e1b12561909f17b80b89b94fc973d3bd5a1102798b19f25`.
- Manifest artifacts: `baseline.log`, `candidate.log`, `comparison.json` (3 entries). No benchmark was attached to this run (`benchmark: null`).
- Earlier closure raw logs were produced before the shared test runner and SMTP stub; they recorded 9 failures per snapshot (6 signup tests receiving HTTP 503 without a live SMTP transport). The current runner records the remaining 3 stale-assertion failures in both snapshots; the gate compares failure parity under the same runner, not against old environment logs.

### Check acceptance and rejection

- Valid check: `bun run test:evidence -- check --dir .tmp/evidence-gate/run-d5abe91-5fe008a --candidate 5fe008a --baseline d5abe91` -> PASS (`newFailures=0`).
- Candidate SHA mismatch (`--candidate 9c29a7a`) -> exit 1, rejected with candidate mismatch.
- Baseline SHA mismatch (`--baseline 08cb884`) -> exit 1, rejected with baseline mismatch.
- `--head` with candidate `5fe008a` while repository HEAD is `016713c` -> exit 1, rejected because candidate is not HEAD.
- Tampered `baseline.log` -> exit 1, checksum mismatch.
- Unlisted extra file in evidence directory -> exit 1, file list mismatch.
- Tampered source-integrity hash with recomputed manifest artifact hash -> exit 1, source integrity does not match git objects.
- Injected failing benchmark (`exitCode: 1`) -> exit 1, recomputed verdict mismatch / benchmark failure.

### Parser comparison on historical evidence

```bash
bun run test:evidence -- compare \
  --baseline-log docs/chore/caching-refinement/fix-final/verification/raw/full-unit-baseline.log \
  --candidate-log docs/chore/caching-refinement/fix-final/verification/raw/full-unit-candidate.log
```

Both logs parsed valid; 9 failures each; identical failure multiset; 0 new, 0 removed.

### Benchmark path smoke test

Direct call to `runBenchmarkCommand` with a `printf` command verified that `EVIDENCE_BASELINE_SHA`, `EVIDENCE_CANDIDATE_SHA`, and `EVIDENCE_DIR` are passed correctly, `benchmark.log` is written and hashed, the artifact directory is copied and hashed, and a nonzero command (`exit 3`) is captured as `exitCode: 3`.

### Static checks

- `bun run typecheck`: PASS.
- ESLint on `scripts/test/evidence.ts` and `scripts/test/run-suite.ts`: PASS.
- Prettier check on `scripts/test/evidence.ts`, `scripts/test/run-suite.ts`, `package.json`, and evidence-gate docs: PASS after final formatting.
- Refactored CLI smoke check: `bun run test:unit -- src/lib/query/cache-sync.test.ts` -> 6 pass, 0 fail; ephemeral QA database was created and dropped.

## Cleanup and limits

- Removed `.tmp/evidence-gate` run/case/snapshot/benchmark-smoke artifacts after recording results.
- Ephemeral QA databases created by the evidence run were dropped by `runSuite` on exit; no snapshot directories or test servers were left running.
- No push, deployment, dependency change, or application database change was made.
- The gate binds evidence to the archived commits, not to the working tree of the `evidence.ts` script itself; rerun `check` with the same script contract if the evidence tool changes schema.
- The benchmark hook records the command exit code and artifacts; it does not interpret benchmark metric JSON or hard-gate semantics, which remain the benchmark harness owner's responsibility.
