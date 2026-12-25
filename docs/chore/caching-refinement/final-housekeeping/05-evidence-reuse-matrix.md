# 05 — Evidence Reuse Matrix (FH-05)

> Date: 2026-12-22 | Read-only classification of committed evidence. Old evidence is never claimed as generated on the current HEAD.

| Evidence set | Bound SHA(s) | Checksum/binding check | Reuse classification for HEAD | Reason |
|---|---|---|---|---|
| `docs/chore/caching-refinement/r0-evidence/` | `e7d3696` historical snapshot | R08 audit: historical checksum manifest 107/107 OK (`r08-evidence/historical-checksums.log`) | **REUSABLE_AS_HISTORICAL** | Application paths, contracts and harness changed substantially across R01–R07; not a matched comparison to HEAD |
| `r01-evidence/` / `r01.1-evidence/` | R01 `7941076`; R01.1 `74dd355` → `be204f5` | R01.1 aggregate SHA-256 verified; SHA bindings verified by semantic gate | **REUSABLE_AS_HISTORICAL** | Matched R01.1 pair valid for historical target; app source changed after every SHA |
| `r02-evidence/` | `be204f5` → `b35f9b7` | Aggregate SHA-256 and metadata bindings verified; 107/107 historical manifest OK | **REUSABLE_AS_HISTORICAL** | R02 cold catalog result is historical; baseline/candidate pair matched within phase |
| `r03-evidence/`–`r07-evidence/` | R03–R07 commit series (`ae8ac25` baseline, per-phase closures) | Phase closure reports; `r05-evidence/` lacks `aggregate.json` | **REUSABLE_AS_HISTORICAL**; R05 optimization gate **UNVERIFIED** | No R05 aggregate to recompute gates; app source and harness changed after phases |
| `r08-evidence/` | `ae8ac25` → `4a447f3` | Historical checksums 107/107 passed; `source-integrity.json` bound to `4a447f3` | **REUSABLE_AS_HISTORICAL** | R08 matched pair predates FIX and test-optimize merge; not HEAD evidence |
| `fix-final/` | Benchmark `d5abe91` → `5fe008a`; evidence commits `38a348f`/`d062e30`; environment file stale `9c29a7a` | `evidence.sha256` 57/57 OK; semantic gate 57 checksum entries + 2 artifact hashes + 6 SHA bindings PASS | **REUSABLE_AS_HISTORICAL at `5fe008a`; REVALIDATION_REQUIRED for HEAD** | 15 files changed after `5fe008a` (app source, test infra, fixtures, harness, package scripts; lockfile unchanged). Post-execution claim "no application/test/E2E/dependency file changed after `5fe008a`" is false at HEAD. Environment/source-integrity after-ref `9c29a7a` superseded by aggregate `5fe008a` |
| Evidence gate (`docs/chore/evidence-gate/`, `.tmp/evidence-gate/`) | Reported `d5abe91` → `5fe008a` | Artifacts removed; `.tmp/evidence-gate/` empty | **MISSING** | Reported PASS cannot be rechecked; fresh SHA-bound gate required after R09 |
| `.tmp/final-housekeeping/freeze*/` | `95008de` → `dad740a` (temp branch) | Local artifact hashes pass but uncommitted; `freeze-final/manifest.json` binds `dad740a` | **INVALID for HEAD**; historical only for `dad740a` | `dad740a` is on `caching-refinement-temp`, not HEAD `c9d693b`; not committed evidence |
| Current HEAD `c9d693b` / `385941f` / `5330da5` | — | No benchmark evidence | **MISSING** | Current candidate applicability `REVALIDATION_REQUIRED` |

## Change drift summary

- **Dependencies:** none; `bun.lock` hash `2640af9…` unchanged across refs and HEAD; dependency maps identical.
- **Application source:** changed after `4a447f3` (25 files by `5fe008a`) and after `5fe008a` (3 app files including `d3bebd8`); final implementation commit `385941f` adds cache-sync sign-out marker.
- **Test infrastructure/config:** changed after `b15e4dd` (`run-suite.ts` +684 lines; `package.json` scripts, `playwright.config.ts`, `bunfig.toml`) by test-optimize merge.
- **Fixtures:** changed (`e2e/support/*`).
- **Methodology:** benchmark harness changed; see 02 residuals.

## Checksum verification performed this session

- Semantic gate on `benchmark-inputs.json` verified the committed `fix-final/evidence.sha256` manifest (57 entries), r01.1/r02 aggregate SHA-256 values, and 6 commit SHA bindings → `evidenceIntegrity: PASS`, 0 issues.
- Historical evidence files were not edited or rewritten.

## Minimum post-R09 evidence required

1. Fresh SHA-bound evidence-gate run on the final candidate (after R09) with retained manifest/logs and `check --head`.
2. Re-run benchmark on the final candidate with current harness and regenerate environment/source-integrity records at that SHA.
3. Re-run full-unit parity, integration, auth, E2E, typecheck, contracts, lint, build/artifact checks.
4. Re-run the semantic gate against new evidence; do not reuse old PASS evidence as current-candidate evidence.
