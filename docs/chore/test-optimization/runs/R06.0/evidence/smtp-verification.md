# R06.0 — Database-Backed SMTP Ownership Verification

**Verdict: PASS** (all five approved profiling invocations, runtime evidence).

Method: temporary env-gated instrumentation in the wrapper, SMTP preload and server start path; no mail content, recipients, credentials or message bodies logged. Instrumentation removed and source restored after measurement.

| Invocation | Wrapper owner PID / port | Child PID(s) | Preload decision(s) | Local SMTP listeners started by child | Wrapper `smtp_close` | Post-run port listener |
|---|---|---|---|---|---|---|
| R06-INV-01 (S1) | 49260 / 49478 | 49261 | 1 × `reuse-parent` (owner 49260 = parent; ancestor walk count 8) | 0 | success (0.243 ms) | none |
| R06-INV-02 (S2) | 49623 / 49545 | 49624 | 1 × `reuse-parent` (owner = parent; ancestor count 8) | 0 | success (0.200 ms) | none |
| R06-INV-03 (S3+S4) | 49769 / 49562 | 49770 | 2 × `reuse-parent` in same child PID (one preload decision per file), both endpoint 49562 | 0 | success (0.467 ms) | none |
| R06-INV-04 (S5) | 50115 / 49617 | 50116 | 1 × `reuse-parent` (owner = parent; ancestor count 8) | 0 | success (0.469 ms) | none |
| R06-INV-05 (S3+S4 repeat) | 50165 / 49630 | 50270 | 2 × `reuse-parent` in same child PID (one per file), both endpoint 49630 | 0 | success (0.678 ms) | none |

Additional observations:

- The wrapper started exactly one loopback stub per invocation (`smtp_wrapper_owned` events: 5 total).
- Every child preload decision matched the runner marker endpoint and owner PID; `smtp_local_started` count was zero in all invocations.
- All 7 preload decisions had `owner_pid == parent_pid`; the immediate-parent ownership branch was exercised. The ancestor-list fallback itself was not needed in these five runs, so this is not proof of the ancestor-list branch beyond the existing R03 unit tests.
- Grouped two-file runs executed two preload observations in the same child process; both reused the parent endpoint and no second listener was created.
- `ancestor_count=8` was observed on every preload (depth cap) including immediate-parent cases. This preserves the R03 observations that ancestor PID lookup is not lazy-resolved and that missing `ps`/depth > 8 can fall back to a process-local stub; no correctness defect was observed in the exercised immediate-parent branch.
- Parent closed its stub in `finally` after child exit; all five ports had no listener after completion. No SMTP stub, process or child remained.
- This PASS is runtime evidence only for the five approved wrapped unit invocations; E2E and direct `bun test` paths were not part of R06.0.
