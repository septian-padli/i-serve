# FH-18/FH-19 Benchmark Adjudication

**Candidate F:** `13d7f482a89a69a1d98a39a5a5c85d5d588d8d8c2d3df109d67428c60dd8d1c7`
**Baseline B:** `bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f`
**Private evidence:** `$HOME/i-serve-evidence/fh15-fh20-20261223-run1/benchmark/`
**Protocol sources:** `docs/chore/caching-refinement/final-closure/report.md`,
`scripts/benchmark/r04/README.md`, `.tmp/agent-tasks/ISE-FH15-FH20/03-ACCEPTANCE.md`,
`.tmp/agent-tasks/ISE-FH15-FH20/05-MEASURE-CLOSE.md`, `docs/chore/caching-refinement/fh06/02-benchmark-classification.md`.

## 1. Attempt inventory

| Attempt | After commit | Raw rows / snapshot | Cohort | Outcome |
|---|---|---|---:|---|
| Attempt 1 | `2bdcfd430f36482e6995d8b6cf55ae4799b23041f020169aaf32796c5683a0a8` | 1,655 valid / 0 failed | `r04-cohort-v1:18737af9…` | Access/SQL regression: catalog access `5→6`, SQL `39→42`; practice access `5→6`, SQL `43→46`. Candidate is not F; not reused. |
| Attempt 2 | F (`13d7f48`) | 1,655 valid / 0 failed | `r04-cohort-v1:626bcaca…` | Access/SQL PASS. Latency `INVESTIGATE`: catalog warm p95 `+53.04%`, practice warm p50 `+134.56%`; strict `UNRESOLVED` (see `.tmp/fh15-fh20-run1/eval-preview.txt`). |
| Attempt 3 | F (`13d7f48`) | 1,655 valid / 0 failed | `r04-cohort-v1:35022456…` | Strict PASS; selected as accepted by the prior closure. |
| Partial run | F | 300 / snapshot | n/a | Stale `R04_ONLY_JOURNEY=student_catalog_flow`; discarded before seeding. |

Attempt 1 is not candidate F and cannot bind to F. Attempt 2 and attempt 3 use identical code,
lockfile, build IDs (`pKIegBqdSyb2-z4gt93ii` / `1mI8…`), toolchain, browser, protocol and repetitions
(30 main / 30 extra cold / 5 targeted).

## 2. Independent recomputation

Raw observations were parsed independently; nearest-rank journey totals match `aggregate.json`.

| Mandatory check | Attempt 2 B→F | Attempt 3 B→F |
|---|---|---|
| warm catalog content-ready p50 | 511.21 → 487.57 (−4.62%) PASS | 501.16 → 487.08 (−2.81%) PASS |
| warm catalog content-ready p95 | 1299.41 → 1988.68 (+53.04%) **INVESTIGATE** | 1313.40 → 1310.47 (−0.22%) PASS |
| warm practice content-ready p50 | 477.75 → 1120.59 (+134.56%) **INVESTIGATE** | 456.38 → 442.88 (−2.96%) PASS |
| warm practice content-ready p95 | 1940.32 → 1288.77 (−33.58%) PASS | 1259.37 → 1299.88 (+3.22%) PASS |
| access GET / SQL checks | unchanged PASS | unchanged PASS |

Per-step warm medians are stable between attempts (~80–100 ms). The only slow tail is the known
~870–930 ms step in `conversation_intro` / `activity_practice_reuse` (and catalog
`back_to_dashboard`). Journey-total percentiles move with how many of the 30 repetitions contain a
slow step:

| Journey / condition | Attempt 2 slow reps B→F | Attempt 3 slow reps B→F |
|---|---:|---:|
| student practice warm | 9 → 16 | 8 → 7 |
| student catalog warm | 10 → 5 | 7 → 6 |

The same bimodality appears in baseline B across attempts (practice warm p50 `713.72` → `477.75` →
`456.38`; catalog warm p95 `1953.65` → `1299.41` → `1313.40`), for identical code. This explains the
attempt-2 `INVESTIGATE` as alignment noise in a bimodal journey-total metric; it is not a real
per-step regression. The accepted +3.22% practice p95 delta in attempt 3 is within the 15% p95 policy
and consistent with the same slow-tail variation.

## 3. Condition comparison (attempt 2 vs attempt 3)

- `environment.json`: same host (Apple M1 Pro, 16 GB, macOS 26.6.2), Bun 1.3.14, Node v26.13.0, Next
  16.5.1, Playwright 1.65.2, Chromium 159.0.8154.6, same repository refs/build IDs; only timestamps
  differ.
- `source-integrity.json`: byte-identical except generated timestamp; tracked status and diff empty.
- `measurement-execution.json`: same sequence, exit 0, no dev-server pause in either.
- System samples: attempt 2 app CPU 13.19% peak 57%, PG 5.73%; attempt 3 app CPU 12.92% peak 50.5%,
  PG 6.82%. Attempt 3 had higher Postgres CPU. No contention signature; identical single app PID.
- Fixture parity: identical within each run (21 tables). Across attempts the random seed UUIDs and
  cohort hashes differ, so cross-attempt cohort identity is not equal; that is not a condition
  anomaly.

**Conclusion:** there is no objective invalid-condition difference between attempt 2 and attempt 3.

## 4. Protocol adjudication

- `03-ACCEPTANCE.md`: “INVESTIGATE blocks until explicitly resolved with evidence and authorized
  disposition. Do not grant own waiver.”
- `05-MEASURE-CLOSE.md` §4.5: “Do not replace a valid regression by rerunning until favorable. A
  rerun requires documented invalid conditions or a corrected candidate.”
- `fh06/02-benchmark-classification.md`: an `INVESTIGATE` remains blocking until a valid
  `disposition` (`outcome`, `ownerApproval`, `evidence`) is recorded.

Attempt 2 is a **valid** run of candidate F: all observations valid, fixture/cohort/integrity checks
clean, same environment and protocol. Its two latency checks are blocking `INVESTIGATE`. Attempt 3
is a rerun of the **same uncorrected candidate** without documented invalid conditions. Therefore
attempt 3 cannot replace attempt 2’s blocking outcome by itself, and the strict PASS on attempt 3 is
not sufficient for acceptance. This is not a claim of fabricated data; it is an adjudication
violation under the approved protocol.

No threshold, policy, waiver, or acceptance contract field was changed. The five historical D01
required targets and the sixteen mandatory checks remain as previously defined; attempt 2 does not
alter historical D01/D02 records.

## 5. Confirmation benchmark decision

A new controlled confirmation benchmark is **not run** here. The blocker is not a missing data point:
the unresolved item is the attempt-2 blocking `INVESTIGATE` and the protocol’s requirement for an
authorized disposition (or a corrected candidate). Running another paired run of the same candidate F
would be another rerun without documented invalid conditions or a corrected candidate, and would not
retroactively resolve attempt 2’s checks.

If the owner authorizes a confirmation, the pre-registered protocol should specify before execution:
paired B vs F with the same R04 settings (`R04_REPS=30`, `R04_EXTRA_COLD=30`,
`R04_TARGETED_REPS=5`), isolated fresh databases/containers, fixture parity, all attempts retained,
and an explicit interpretation rule for the bimodal journey-total metric (including slow-step counts
and step-level medians). The confirmation cannot be used to discard attempt 2 without an owner
decision that records why the run is invalid or how the INVESTIGATE is dispositioned.

## 6. Decision requested

Owner must choose one path:

1. **Authorized disposition** per the existing FH-06 D02 model: accept attempt 2’s two `INVESTIGATE`
   checks as resolved using the per-step/bimodality evidence, with an explicit owner approval record;
   or
2. **Reject attempt-3 acceptance** and require a corrected candidate or a protocol-compliant
   re-measurement before acceptance.

Until then, the strict acceptance state is **blocked / owner decision required**, not PASS.
