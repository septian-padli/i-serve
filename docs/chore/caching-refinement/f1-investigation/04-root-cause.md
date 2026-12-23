# Root Cause

## Conclusion

The observed B→C warm catalog regression in fixed-order run 2 is a **measurement/environment
confound**, not a demonstrated application regression in candidate C:

1. **Shared-host browser scheduling contention** produces discrete ~300–500 ms client-side gaps
   in otherwise fast steps (step totals ~400 ms and ~830–1050 ms). Resource timing shows RSC and
   `/api/v1/me/access` responses completing in 9–57 ms, no long tasks, and the same behavior in B
   and C. The plateau pre-dates B (documented for B in R02 and present in the passing F run).
2. **Fixed sequential B-then-C ordering** (30 reps each, no A/A control) allows host load windows
   and accumulated browser/context state to bias one half; the repeatable C-run difference did not
   survive counterbalancing.
3. **Metric amplification**: the journey metric sums five sequential step latencies, and
   nearest-rank p95 at n=30 is the second-largest observation. A small change in stall frequency
   or alignment shifts p50/p95 strongly; run2's C window had more slow conversation/back steps.

## Evidence chain

- **No runtime mechanism in the changed code:** F→C (`8cdceb2`) is a semantic refactor plus
  event-only cache-sync validation and a denied-page component. B→C warm-step request shape is
  identical (`1 RSC + 1 access GET`, no data GET), SQL is identical (7.8 calls/step warm), zero
  failed rows. Warm steps do not execute `validateBeforeFetch`; QueryClient is created once per
  role/account scope; TTLs do not expire in the ~2–3 s warm window.
- **Counterbalanced result:** 48 reps/candidate across ABBA/BAAB blocks gave catalog-step p50
  `92.5 → 95.5 ms` (+3.2%, CI −7.5..+12.9 ms), p95 `−1.2%`, journey p50 `+3.4%`, p95 `+5.5%`,
  all within the existing +10%/+15% reference policies, with identical requests/access/SQL.
- **Negative control:** `student_practice_reuse` p50 improved (−8.5%), p95 +7.5% (within policy).
- **Trace attribution:** slow steps have fast network responses but ~300 ms gaps before access
  validation starts and between access completion and visible content, with zero long tasks. If
  application code were doing more work, requests/SQL or long-task/CPU evidence would differ; it
  does not, and the pattern is present in both snapshots.
- **Variance precedent:** identical B baseline ranged 438–511 ms across runs; identical F
  candidate produced both INVESTIGATE (+53% p95, +135% practice p50) and PASS in consecutive
  attempts. Run2's C value (584.8 ms) fell outside that historical B/F spread, which is why an
  order-controlled experiment was required.

## Residual uncertainty

- The precise OS/Chromium scheduling trigger for the ~300 ms gaps (renderer preemption vs.
  Playwright polling cadence) was not isolated; host-wide scheduling counters were not captured
  in the historical run. This does not affect the candidate comparison because the same mechanism
  is present in B and C and counterbalancing removes the order asymmetry.
- `query.dataUpdatedAt` remains in the validation-effect deps; it is a latent race worth monitoring
  but showed no measured cost in either arm.

## Outcome classification

**A/B/C/D/E mapping:** application runtime regression (A), authorization scheduling (B), query
lifecycle (C), React rendering (D) are not supported as causes. Measurement harness artifact (E)
is supported only in the sense of protocol variance/order and shared-host scheduling, not a
defect in readiness semantics; infrastructure/order effect (F) is the primary cause.
