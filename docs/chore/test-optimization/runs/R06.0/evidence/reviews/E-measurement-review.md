9router/opg/subq-savant-1.4-free

# R06.0 Deliverables Review (Worker E)

**Verdict: CORRECTIONS_REQUIRED** - documentation/evidence consistency only; the headline timing observations remain supported. No new workload was run. This is a static review of the R06.0 deliverables.

**Scope reviewed:** `01-report.md` through `06-r06.1-proposal.md`, `evidence/*.csv`, `evidence/instrumentation-methodology.md`, `evidence/source-restoration-verification.md`, `evidence/smtp-verification.md`, `evidence/instrumentation-not-applied.diff`, and `.tmp/r06/derived/analysis-summary.json`.

## 1. Contract checklist

| Contract item | Verdict | Evidence |
|---|---|---|
| Measurement only; no permanent optimization | PASS | `01-report.md:1-4`; `05-optimization-options.md` status; `06-r06.1-proposal.md` proposal only; restored source |
| Monotonic timing; process-local clocks; no cross-process subtraction | PASS | `evidence/instrumentation-methodology.md:11-14`; raw rows carry pid and process-local offsets |
| Phase coverage A-T | PARTIAL | H and Q are only separately measured in S2 (correction 5); seed is not used by the samples; other phases have spans |
| Inclusive/exclusive nested accounting | CORRECTION | `exclusive_duration_ms` contradicts its stated rule (correction 2); reconciliation delta is mislabeled (correction 1) |
| Per-test and hook timing without changing behavior | PASS with caveat | JUnit plus hook spans; banner body is derived as JUnit minus matching `beforeEach` (`01-report.md:41`, `evidence/instrumentation-methodology.md:28-34`) |
| Database safety and isolation | PASS | Loopback `127.0.0.1:5434`; test-named ephemeral DBs; dev DB never written (`evidence/source-restoration-verification.md:39`; `04-database-lifecycle.md:14-20`) |
| SMTP loopback and shutdown | PASS | One wrapper-owned stub per invocation; 7 `reuse-parent` decisions; zero child listeners; all five ports closed (`04-database-lifecycle.md:91-99`; `evidence/smtp-verification.md`) |
| Deterministic cleanup / no leftovers | PASS | No `iserve_qa_%` or `iserve_r06%` databases, no SMTP listeners, no child processes (`evidence/source-restoration-verification.md:46-47`) |
| Source restoration evidence | PASS, with packaging gap | Nine files restored from originals; empty tracked diff; no R06 markers (`evidence/source-restoration-verification.md:30-35`). Full hash list is referenced but not archived (section 3) |
| Sampling and risk disclosure | PASS | Warm-host labeling, no cold claim, n=1/n=2 caveats, no p95/p99 (`01-report.md:125-128`; `evidence/instrumentation-methodology.md:47-48`) |
| Privacy / no secrets in evidence | PASS | Raw events and the not-applied diff contain synthetic fixture metadata, test names, ephemeral DB names and loopback ports; no credentials, session tokens or mail contents observed |

## 2. Required corrections

1. **Reconciliation delta is `runner_init`, not rounding.** `01-report.md:42` and `evidence/instrumentation-methodology.md:43` say the 0.312-0.836 ms delta is rounding. In every invocation the delta equals `runner_init_ms` (`03-cost-breakdown.csv:2-6`: 0.836, 0.312, 0.334, 0.316, 0.353). The reconciliation sum omits that span. Including `runner_init` makes the terms exact (for INV-01 they sum to 3875.665 ms). Fix the formula or relabel the delta as "runner_init omitted"; do not call it rounding.

2. **`exclusive_duration_ms` contradicts the stated exclusive rule.** `evidence/instrumentation-methodology.md:14` says the field is `UNMEASURED` for a parent with measured children. Raw rows repeat the inclusive duration for parents: `02-raw-timings.csv:103` (`reset_and_migrate` 471.856/471.856), `:54` (`hook_beforeAll` S2 1235.462/1235.462), and `:105` (`hook_beforeEach` 479.167/479.167). Set parent exclusive values to `UNMEASURED`, or compute true exclusive values; otherwise a consumer summing exclusive fields can double count.

3. **Per-file auth row is incomplete.** `evidence/per-file-breakdown.csv:3` reports `schema_reset_count=0`, `first_migration_count=0` and `replay_migration_count=0` for R06-INV-02. But `02-raw-timings.csv:50-51` records a schema reset of 11.922 ms and a direct migration of 455.426 ms, `03-cost-breakdown.csv:3` records the same, and `04-database-lifecycle.md:57` lists "1 direct schema drop + 1 direct migration" for S2. Add the direct auth spans to the per-file row, or rename/annotate those columns as helper-only.

4. **First-migration aggregate is labeled as a reset count.** `05-optimization-options.md:12` says "First `runMigrations` per reset" with n=24. There are 23 reset sites; the 24th call is the direct auth migration (`02-raw-timings.csv:51`; `04-database-lifecycle.md:57`). The median over the 23 reset-site first migrations is 390.864 ms; 391.748 ms is the median over all 24 first calls. Relabel as "first migration per call (23 reset + 1 auth inline)" or report n=23. The n=24 call count in `04-database-lifecycle.md:57` is correct.

5. **Instrumentation-coverage claim is broader than the evidence.** `evidence/instrumentation-methodology.md:24` lists `module_imports` and `connection_close` for selected files S1-S5. The raw evidence has `module_imports` only at `02-raw-timings.csv:52` and `connection_close` only at `:55`, both in S2/auth. For the other files those costs sit inside child unattributed or `hook_afterAll`. Mark these phases partial/UNMEASURED per file; the report's own child-unattributed definition already implies this.

## 3. Non-blocking evidence gaps

- The 3,243-file SHA-256 before/after list is referenced at `evidence/source-restoration-verification.md:9,31` but not included in the delivered evidence; only key hashes are present. The empty diff and the marker search remain strong independent checks. Include the list or state explicitly that it was intentionally not archived.
- The pre-run database/listener inventory is not archived; the post-run list and port checks are (`evidence/source-restoration-verification.md:46-47`). A pre-run baseline would make the "no leftover owned" claim self-contained.
- Instrumentation overhead is acknowledged but not quantified (`01-report.md:128`). This does not change the directional findings at the reported scale, but it should remain an explicit limitation.

## 4. Accepted conclusions

Subject to the corrections above, the evidence supports the R06.0 conclusions: banner per-test reset/migration dominates the grouped banner samples; replay is a small fraction of first migration; auth fixture setup is material in S2; runner/SMTP/preflight provisioning is small; S1's wall time is dominated by a non-database readiness timeout test. The warm-host, tiny-sample caveats are correctly stated and no cold-cache or p95/p99 claim is made.

**Disposition:** Correct F1-F5 in the R06.0 report/evidence text. A re-run is not required unless correction 3 changes the counts used by `05-optimization-options.md` or `06-r06.1-proposal.md`; re-review after the edits.
