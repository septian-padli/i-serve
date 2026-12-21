# R07.1 — Independent Review Record

## Review structure

R07.1 planned two second-wave reviewers after integration:

- **H — lifecycle, failure recovery and compatibility:** completed in a separate session; initial verdict **CORRECTIONS_REQUIRED**, final re-review verdict **APPROVE_WITH_CONDITIONS**.
- **G — infrastructure safety and ownership:** fresh reviewer spawns failed at the provider/runtime layer after repeated attempts (no usable result). Safety review was completed through existing sessions: **Worker C** performed a read-only safety review of all modules except its own garage implementation and a final re-review after corrections; **Worker F** provided additional independent negative-test and risk notes. G-final verdict returned by Worker C: **APPROVE**.

Caveat: the G role was not a fresh independent session because the task runtime rejected new reviewer sessions. H was a fresh independent session. All findings below were addressed before the final live regression and final reset; owner/external review remains required.

## Findings and disposition

| Reviewer | Finding | Disposition |
|---|---|---|
| H | P1: template database `iserve_testenv_t1` failed `assertIsolatedTestDatabase` test-name guard, blocking all `ISE_TEST_ENV=t1` runs. | Fixed in `metadata.ts` to `iserve_testenv_t1_test`; runtime runner smoke passed. |
| H | P2: stale lease had no recovery path; `up`/`down`/`reset` refused it. | Fixed: mutating lifecycle commands clear proven-stale leases under the lifecycle lock after process/start-time verification; runtime stale-lease status → doctor refusal → `up` recovery verified. |
| G / C | `RunnerContext.release()` discarded lease-release boolean; cleanup-failure path unreachable. | Fixed: `release(): boolean`; runner treats false as cleanup failure and converts success to exit 1. |
| G / C | Signals during runner setup did not abort; `removeAllListeners` could remove unrelated handlers. | Fixed: setup interruption checks before DB creation and child spawn; only runner-owned SIGINT/SIGTERM callbacks removed; catch returns 130 on interruption. |
| G / C | Published-port verification ignored unexpected extra ports, including non-loopback bindings. | Fixed: unexpected published container ports now fail binding verification; runtime doctor passes only expected loopback bindings. |
| F | Compose failure output sliced before secret redaction could leak a secret crossing the boundary. | Fixed: redact all synthesized secrets before truncation. |
| F | Failed `docker inspect` in ownership checks was silently ignored. | Fixed: missing volume/network is treated as absence only for expected not-found responses; other Docker failures become ownership issues. |
| F | Garage bucket validation did not bind bucket name to generation. | Fixed: bucket must include generation prefix in addition to slot/suffix checks. |
| F | Garage smoke compared UTF-8 bytes with a hex string. | Fixed: smoke reads UTF-8 and compares exact round-trip text; runtime smoke passed twice after fix. |

Non-blocking note from safety review: malformed `docker port` output lines are currently skipped. Docker's output format is pinned by Docker; this remains a minor hardening note for R07.2 if port parsing is expanded.

## Final verdicts and conditions

- **H:** `APPROVE_WITH_CONDITIONS` — condition was one real end-to-end `ISE_TEST_ENV=t1` suite plus a `down`/`up` cycle against Docker. Both were executed and recorded in `04-validation.md` (banner 11 pass, guard/fk-indexes runs, down/reuse/reset cycle), including a final post-review live regression.
- **G (safety review via Worker C):** `APPROVE` with no remaining material safety findings in its re-review; Worker F risk notes were resolved or recorded as non-blocking.
- **R07.1 status:** READY FOR REVIEW — R07.1; owner acceptance is not claimed.
