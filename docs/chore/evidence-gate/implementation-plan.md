# Evidence Gate Implementation Plan

## Problem

Fast verification and frozen-candidate evidence were mixed in one workflow. Expensive full-unit baseline/candidate runs were repeated after small edits, environment mistakes were discovered late, and evidence was not mechanically bound to the exact candidate or baseline commits. A candidate change could invalidate earlier evidence without a tool noticing.

## Approved Approach

Keep the per-edit fast gate unchanged and add a freeze-only evidence gate:

- `scripts/test/evidence.ts` provides `run`, `check`, and `compare` subcommands.
- `bun run test:evidence` exposes the command.
- `run` archives baseline and candidate commits into isolated snapshots with `git archive`, symlinks only `node_modules`, and runs the full unit suite serially through the existing `runSuite` runner on ephemeral QA databases.
- The Bun log parser extracts pass/skip/fail/test/file/duration counts, failure `(fail)` names, and test file paths from stack traces. Incomplete logs or mismatched failure counts invalidate evidence.
- Failure comparison is a multiset diff of `file::name` IDs. Removed failures do not fail the gate; any new failure fails it.
- `run` writes `baseline.log`, `candidate.log`, `comparison.json`, optional `benchmark.log` and copied benchmark artifacts, then `manifest.json`.
- The manifest stores baseline/candidate SHA and tree SHA, source-integrity hashes for changed source/test/script/config/lockfile paths, verdict plus reasons, and SHA-256 hashes for every non-manifest artifact.
- `check` re-resolves requested refs, verifies SHA/tree bindings, manifest artifact list and hashes, log parsing and failure parity, recomputed source integrity, recomputed verdict, benchmark exit code/artifacts, and optional `--head`.
- Optional benchmark support runs a shell command with `EVIDENCE_BASELINE_REF`, `EVIDENCE_BASELINE_SHA`, `EVIDENCE_CANDIDATE_REF`, `EVIDENCE_CANDIDATE_SHA`, `EVIDENCE_DIR`, and the existing `R08_*`/`R04_CANDIDATE_REF` variables in full-SHA form.

## Boundaries

- No application source, schema, security, assessment, dependency, or product-behavior change.
- No weakening of test assertions or acceptance criteria.
- Snapshots, ephemeral QA/E2E databases, and temporary evidence output are cleaned after use unless the caller explicitly keeps snapshots or output.
- The evidence gate is for frozen candidates and release evidence; routine edits use targeted tests, typecheck, lint, and preflight.

## Acceptance Criteria

- `run` executes baseline and candidate serially on isolated snapshots and ephemeral QA databases.
- `compare` parses existing full-unit logs and reports identical failure multisets.
- `check` passes for valid evidence and fails on candidate/baseline SHA mismatch, changed tree or source hashes, changed or unlisted artifacts/logs, invalid comparison/verdict, nonzero benchmark exit, or `--head` mismatch.
- Static checks pass for changed scripts/docs; end-to-end run is recorded with actual counts and cleanup evidence.
