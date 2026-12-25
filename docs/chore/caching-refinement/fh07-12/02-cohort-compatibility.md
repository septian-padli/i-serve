# FH-08 — R04 Cohort Metadata Compatibility

> Date: 2026-12-22 | Scope: FH-08 partial closure (no benchmark executed)

## 1. Compatibility gap

The semantic evaluator requires current mandatory regression references to
declare `role`, a non-null `cohort`, and to match `/metadata/cohort` in the
evidence artifact (FH-06.1). The R04 aggregate producer emitted
`/metadata/before/commit` and `/metadata/after/commit`, but not
`/metadata/cohort`. A future correctly measured R04 aggregate would therefore
remain unbound and could not support strict acceptance.

## 2. Implementation

### Pure cohort identity helper

`scripts/benchmark/r04/cohort.ts` defines a deterministic, traceable cohort
identity derived from the actual R04 inputs:

- `R04_COHORT_PROTOCOL_VERSION = 'r04-measurement-protocol-v1'`
- `deriveR04CohortIdentity(...)` collects comparable experimental conditions per
  side:
  - measurement protocol object from `measurement-run-{before,after}.json`
    (`settleIdleMs`, `settleMaxMs`, `stepTimeoutMs`, throttling, byte/SQL/system
    source descriptions);
  - repetition counts (`repetitions`, `extraColdRepetitions`,
    `targetedRepetitions`);
  - browser version;
  - fixture composition/scale from `fixture-manifest-{before,after}.json`:
    `banner`, `publishedUnits`, `publishedScenarios`, `accounts`, `tables`,
    `fixtureSets`;
  - stable runtime conditions when `environment.json` is supplied: host
    OS/CPU/memory/tool versions, PostgreSQL image/server version/shared preload
    libraries, and `safeMocks`.
- Excluded as non-comparable: application candidate SHAs/commits, timestamps,
  labels, temporary paths, database URLs/ports, hostnames, repository status,
  execution/run IDs and seeded session IDs.
- Canonical JSON (sorted object keys) + SHA-256 produces
  `r04-cohort-v1:<hex>` only when both sides have no missing required fields and
  their canonical conditions are identical. Otherwise `cohort` is `null` and
  `mismatchReasons`/`missing` are reported; incompatible sides are never given a
  shared arbitrary string.
- `validateR04CohortMetadata(metadata)` checks the emitted metadata shape,
  protocol version, `comparable === true`, side IDs equal to `metadata.cohort`,
  and empty mismatch reasons.
- `buildR04AggregateCohortMetadata(identity)` returns the additive metadata
  fields.

### Producer integration

`scripts/benchmark/r04/aggregate.ts` now reads the before/after measurement-run
metadata, optional fixture manifests and optional `environment.json`, and emits
into `aggregate.json`:

- `metadata.cohort` — the shared cohort ID or `null` when inputs are missing or
  incompatible;
- `metadata.cohortIdentity` — full before/after condition identity, missing
  fields, comparability and mismatch reasons for traceability;
- summary console output includes `cohort` and `cohortComparable`.

Files are read defensively: missing optional metadata is passed to the helper as
missing input rather than fabricated. The helper does not perform file IO and is
safe to import in tests; side-effectful benchmark entrypoints are not imported by
tests.

### Compatibility and preservation

- Historical aggregates (`r01.1-evidence`, `r02-evidence`, `fix-final`) lack
  `metadata.cohort` and are not rewritten or defaulted; the evaluator continues
  to treat them as unbound for current mandatory regression checks.
- No existing benchmark calculation semantics were changed.
- Checksums/sha bindings for an evaluator manifest must be generated over the
  final `aggregate.json` bytes after this metadata is present.

## 3. Required post-R09 flow

1. Freeze the post-R09 candidate SHA.
2. Run the paired R04 benchmark per `scripts/benchmark/r04/README.md` with
   canonical `R04_REPS`.
3. Run `bun scripts/benchmark/r04/aggregate.ts`; verify
   `metadata.cohort` is a non-empty string and
   `metadata.cohortIdentity.comparable === true`.
4. Build the new acceptance manifest with the five historical targets (including
   D01 owner disposition where applicable), all sixteen mandatory regressions
   with `role` (`baseline` / `current-candidate`) and matching `cohort`, SHA
   bindings for `/metadata/before/commit` and `/metadata/after/commit`, and
   checksum manifest over the finalized aggregate artifact.
5. Evaluate with the semantic gate using the authoritative contract
   `fh06.1-v1`; strict acceptance requires current candidate SHA binding,
   comparability, integrity and all mandatory checks.

## 4. Focused verification

- `scripts/benchmark/r04/cohort.test.ts`: 7 tests passed covering identical
  conditions with different timestamps/commits/run IDs, fixture scale mismatch,
  journey configuration mismatch, protocol mismatch, repetition/extra-cold
  mismatch, missing fixture metadata, and metadata validation.
- `scripts/benchmark/r04/config.test.ts`: 7 tests preserved and passing.
- No benchmark, Docker, database or browser execution was performed.
