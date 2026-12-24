# RUN 6A Run 4 / Run 5 Compatibility Audit

> Read-only local-ref comparison; no other worktree was modified or its private files read.
> Other orchestrations were still active during Run 6A, so this comparison is a
> **snapshot and provisional**. Uncommitted work in other worktrees was not inspected.

## 1. Final snapshot (refreshed after H5-I2/H5 findings)

- Snapshot time: `2026-12-23T23:44:29Z` (final refresh; local refs read via `git rev-parse` / `git diff`).
- Run 6A candidate: WT0 `Offline-Pre-Validation`, branch `offline-pre-validation`, verified
  runtime candidate `603a3ac...`; 78 changed files since baseline (isolated validation/docs
  plus `scripts/test/fast-suite.ts`).
- Common baseline of Run 6A, Run 4 and Run 5 local refs: `423cbc48931e1beb1d9b0e83d1fcf172bc3ce2cdea415e86dd94539a5f2e22ea`.
- `dev-padli` remains at `ec702ac...` (merge-base `25a04e0...`, different baseline).

| Ref | Snapshot SHA | Merge-base with Run 6A | Files changed since base | Overlap with Run 6A files |
| --- | --- | --- | --- | --- |
| `conversation-production` (Run 4) | `47871a3` | `423cbc4` | 74 | 1: `scripts/test/fast-suite.ts` |
| `conversation-resilience` (Run 5 integration) | `1c594ec` | `423cbc4` | 46 | 0 |
| `ops-r5-auth` | `0ea3b2f` | `423cbc4` | 2 | 0 |
| `ops-r5-media` | `a16a0bd` | `423cbc4` | 6 | 0 |
| `ops-r5-recovery` | `a20dc36` | `423cbc4` | 6 | 0 |
| `ops-r5-resilience` | `46960a9` | `423cbc4` | 6 | 0 |
| `ops-r5-ux` | `127cc08` | `423cbc4` | 8 | 0 |

## 2. Compatibility categories

| Category | Finding | Evidence / consequence |
| --- | --- | --- |
| Independent | All Run 6A validation code, tests, fixtures and evidence docs under `scripts/validation/**`, `tests/validation/**`, `docs/feature/release-validation/run-6a/**` | No overlap with Run 4 or Run 5 changed files in the snapshot; no runtime `src/**`, schema, migration, API contract or provider config change |
| Compatible overlap | `scripts/test/fast-suite.ts` | Run 4 adds `tests/privacy/research-consent.test.ts` to `FAST_TEST_FILES` and `tests/privacy/research-consent-lifecycle.test.ts`, `tests/results/lecturer-monitoring-reconciliation.test.ts`, `tests/results/student-results-states.test.ts` to `KNOWN_EXCLUDED_TEST_FILES`; Run 6A adds 15 `tests/validation/**` entries to `FAST_TEST_FILES`. Semantically compatible; require union of both sets |
| Potential textual conflict | `scripts/test/fast-suite.ts` only | Resolve by keeping both sets (Run 4's 4 lines + Run 6A's 15 lines), never drop either side. Verify `assertManifestValid`, `fast-suite.test.ts` and `bun run test:fast` after integration |
| Potential semantic conflict | None observed in snapshot | Run 6A tests do not import Run 4/Run 5 implementation; UAT dependency labels now name only Run 4-owned P10/P11/P16/P17 and Run 5-owned P09/P13/P18/P19/P20/P21/P22 items |
| Future integration dependency | Run 4/Run 5 integrated candidate completion; final release SHA; combined UAT | `run-6b-prerequisites.md` lists required approvals and evidence; combined candidate must rerun its own gates |
| Not verifiable from current local refs | Uncommitted files in Run 4/Run 5 worktrees; live provider behavior; final integrated-SHA runtime interactions | Reported as provisional; no claims about uncommitted work or runtime integration |

## 3. Ownership and contract boundaries

- Run 6A did not edit runtime assessment, privacy, auth, storage, monitoring or UI
  code owned by Run 4/Run 5. It reads existing code as evidence only.
- Existing contracts preserved: `NormalizedSpeechEvidence`, `SpeechMetrics`,
  `ai_usage_records` usage semantics, provider mode resolution, auth/guard/log
  sanitizer behavior. No database migration, API contract or provider adapter change.
- Run 6A's new shared contribution is the test allowlist entry set and documentation
  index; both are additive.
- No Run 4/Run 5 branch was merged, fetched, pushed or rebased by Run 6A.

## 4. Recommended integration sequence after both runs complete

1. Complete Run 4 and Run 5 gates on their designated branches; obtain their final
   candidate SHAs and test allowlists.
2. Integrate the Run 4 and Run 5 candidate work first (their domains share runtime
   behavior and may have their own merge ordering).
3. Integrate Run 6A validation work (branches `validation-r6-speech`,
   `validation-r6-cost`, `validation-r6-capacity`, `validation-r6-uat` / Run 6A
   candidate commits) onto the integrated candidate.
4. Union `scripts/test/fast-suite.ts` (Run 4's `tests/privacy/research-consent.test.ts`
   + its 3 excluded test entries + Run 6A's 15 `tests/validation/**` entries); rerun
   `assertManifestValid`, `fast-suite.test.ts`, `bun run test:fast` and
   `bun --no-env-file test tests/validation`.
5. Re-run affected Run 4/Run 5 targeted suites and full release gates on the final
   integrated SHA; only then approve Run 6B live validation prerequisites.

No actual cross-branch merge was performed by Run 6A.
