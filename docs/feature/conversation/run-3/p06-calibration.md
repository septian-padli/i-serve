# P06 — Offline Calibration Tooling (RUN 3)

> Status: implemented (offline deterministic tooling); researcher approval, human agreement and real-provider accuracy remain `BLOCKED` / not assessed.
> Authority: `docs/academic/cefr-speaking-rubric.md` §2 (proposed 6-dimension weights, cut scores, worked example) and `docs/AI_ARCHITECTURE.md` §6.1. Weights and cut scores are local proposed conventions pending validation and are not official CEFR certification.

## Delivered artifacts

| Path | Role |
| --- | --- |
| `src/features/calibration/fixture-schema.ts` | Versioned Zod fixture format (`formatVersion: 1.0.0`, `rubricVersion: iserve-cefr-speaking-1.0`), six dimensions, integer ratings 1..6 or `NE`, exact-rational `ScoreOutcome`, synthetic/human dataset kinds. |
| `src/features/calibration/oracle.ts` | Independent BigInt-rational arithmetic oracle. Does **not** import `src/features/conversation/scoring.ts`. Computes `S = 100 × Σ(w_i × r_i / 6)`, displayed `S` rounded half-up to 2 decimals, `M = S × 6 / 100`, exact bands `[1,1.5)`, `[1.5,2.5)`, `[2.5,3.5)`, `[3.5,4.5)`, `[4.5,5.5)`, `[5.5,6]`. Classification always uses unrounded rationals. |
| `src/features/calibration/compare.ts` | Deterministic expected-vs-observed comparison: per-dimension weighted-point deltas, aggregate score/mean deltas, band disagreement, classification discrepancy, exact-rational descriptive metrics, explicit tolerance status. |
| `src/features/calibration/human-template.ts` | Anonymized human-rating template (`ANON-*` refs), evidence availability, evaluator reference, pronunciation-audio flag, adjudication fields, duplicate/incompleteness validation. |
| `tests/calibration/fixtures/golden-dataset.json` | 22 synthetic golden cases (`SYN-*`, `datasetKind: synthetic-golden`): worked example, min/max, every band boundary below/at/above, precision, NE/withheld, pronunciation audio. |
| `scripts/calibration/run.ts` | Deterministic CLI; no timestamps, no network, no DB, no provider calls. |
| `tests/calibration/oracle.test.ts`, `tests/calibration/compare.test.ts` | Offline targeted tests, including parity checks against the production scorer executed only from tests. |

## CLI usage

```bash
bun scripts/calibration/run.ts
bun scripts/calibration/run.ts --format markdown
bun scripts/calibration/run.ts --observed <observed-dataset.json> \
  --tolerance-score 1 --tolerance-mean 0.1 --out <report.json>
bun scripts/calibration/run.ts --template-out <template.json> --template-refs ANON-01,ANON-02
```

Options: `--golden <path>` (default `tests/calibration/fixtures/golden-dataset.json`), `--observed <path>`, `--tolerance-score <number>`, `--tolerance-mean <number>`, `--format json|markdown`, `--out <path>`, `--template-out <path>`, `--template-refs <comma-separated ANON-* refs>`.

Exit code `1` on fixture validation failures, unsupported rubric version, rubric-version mismatch, unknown case ref or golden verification failures; `0` otherwise. Output contains no timestamps and is byte-for-byte reproducible for identical inputs.

### Worked example

`[4,3,4,3,4,4]` with weights `15/20/15/15/15/20`: `S = 365/6 ≈ 60.833333333333`, displayed `60.83/100`, `M = 73/20 = 3.65`, band `B2`.

### Tolerances

`ToleranceStatus` is `UNCONFIGURED` until **both** `maxFinalScoreDelta` and `maxWeightedMeanDelta` are explicitly supplied as finite non-negative numbers. Unconfigured or incomplete tolerance yields `NOT_ASSESSED` for every case and never a default `PASS`. Exact outcome matches also report `NOT_ASSESSED` (tolerance comparison not needed). P06 does not invent a tolerance; any pass/fail threshold is a researcher decision.

### Descriptive metrics

`MAE`, `bias` and `agreementRate` are emitted only for cases with both expected and observed numeric scores; otherwise `mathematicallyApplicable: false` with an explicit reason. All sums use exact rationals before final 6-decimal rounding.

## Human-label workflow without participant data

1. Generate a blank template with `--template-out`; default refs are `SYN-*` mapped to `ANON-*`, or supply explicit `ANON-*` refs.
2. Map real cases to `ANON-*` refs using an **out-of-repository** key held by the researcher. Never commit the mapping, account IDs, names, audio/recordings, audio links, transcripts or verbatim utterances.
3. Evaluators fill `evaluatorReference` (pseudonymous code), `evidenceAvailability`, `pronunciationAudioAvailable`, six ratings (1..6 or `NE`) and `adjudication` fields. A non-`NE` pronunciation rating requires `pronunciationAudioAvailable: true`.
4. Validate via `validateHumanRatingTemplate` (schema rejects extra fields, duplicates, invalid refs; validation flags missing labels, pending adjudication, incomplete evaluator or evidence fields).
5. Convert validated anonymized human rows into an `observedDataset` (`datasetKind: human-labeled`, same `rubricVersion` and `ANON-*` case refs as a matching golden dataset) and pass with `--observed`.

`docs/feature/conversation/run-3/p06-calibration.md` and the `PRIVACY_NOTICE` constant in `human-template.ts` carry the privacy notice; no template or fixture contains participant identity, recordings or transcripts.

## Synthetic regression vs. approval

- **Passing now:** 22/22 synthetic golden verifications; oracle/production scorer parity across all 22 golden cases; deterministic CLI report.
- **Not assessed:** real AI evaluator accuracy, provider behavior, human inter-rater agreement, final weight/cut-score validity, official CEFR certification. `academicValidationClaim` is always `NONE_SYNTHETIC_ONLY` and `syntheticOnly` is `true` unless a `human-labeled` observed dataset is supplied (which still does not set an approval claim).
- Academic decisions (`O-03`, `O-06`) and pass/fail tolerances require researcher approval. The speaking rubric is **not** assumed to apply to Catch the Point or Language Boost; `Language Boost & Pronunciation Practice` remains outside the six-dimension CEFR rubric.

## Shared-file requests (not edited here)

- `package.json`: M0 may add a `calibration` script pointing to `scripts/calibration/run.ts`.
- Fast-suite manifest: M0 may allowlist `tests/calibration/**` if desired; this run verified with `bun test tests/calibration`.
