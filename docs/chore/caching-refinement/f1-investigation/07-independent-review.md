# Independent Review

Two fresh independent reviewers were run read-only with the assigned investigation model
(`9router/opg/subq-savant-1.4-free`) after remediation/docs were drafted. Both were instructed
that this is diagnostic readiness, not formal performance acceptance.

## Reviewer A — application correctness and security

**Verdict:** `APPROVE_WITH_NON_BLOCKING_OBSERVATIONS`

- Independently verified raw `balanced2` statistics, per-step request/access/SQL counts (960
  rows, 0 failures, all `ok`), run2 baseline figures, evidence checksums, candidate tree and
  trace row. Matches committed docs.
- Confirmed no production code, threshold, authorization, session isolation, TTL, invalidation
  or security control was changed; `cae39ad..HEAD` touches no runtime `src/`, `app/`, contracts
  or R04 harness. Reverting hardening was correctly refused.
- Noted diagnosis is policy-level ("no demonstrated C regression"), not proof of zero effect;
  residual uncertainty recorded.
- Non-blocking observations resolved in docs: acceptance-plan wording for test-only C→HEAD
  changes (`foundation.test.ts`, `audio-player.spec.ts`), practice evidence directory list,
  softened H1 wording, and this review section.
- Tooling observations (non-blocking, diagnostic-only): hardcoded B/C default refs can go stale
  for future candidates (override with `R08_BASELINE_REF`/`R08_CANDIDATE_REF`); targeted rows in
  diagnostic runs use `R04_TARGETED_REPS=1`; `--out` parser can accept a following flag token;
  tests cover the block plan but not CLI manifest/failure paths.

## Reviewer B — performance and statistics

**Verdict:** `APPROVE_WITH_NON_BLOCKING_OBSERVATIONS`

- Independently recomputed from raw CSVs: catalog step n=48 p50 `92.48→95.55 ms` (+3.32%),
  p95 `146.11→144.41` (−1.16%); journey p50 `463.92→479.65` (+3.39%), p95
  `1239.61→1307.31` (+5.46%); practice p50 `455.13→416.61` (−8.46%), p95 +7.55%; warm
  per-step `2.00` requests, `1.00` access GET, `7.80` SQL, zero data GET/failures; trace and
  block-order/blocks identity match.
- Accepted the counterbalanced ABBA/BAAB design, separation of trace runs, and root-cause
  evidence; noted CI does not exclude a +10% policy effect and round direction flips, so this
  supports "no demonstrated regression", not "no effect"; formal n=30 run remains authoritative.
- Resolved in docs: corrected package.json B/C hash difference (`test:auto` script only),
  corrected p95 n=48 wording (third-largest, not second), unified nearest-rank block medians,
  separated bootstrap average-median estimate from observed nearest-rank delta, documented
  round-direction flip and CI limitation, corrected C→HEAD test-file list.
- Non-blocking tooling observations: default refs, missing host-load snapshot/`R04_EXTRA_COLD`
  unset in diagnostic runner; acceptable for diagnostic-only use, not acceptance.

## Resolution

All material findings were documentation corrections and were applied. No blocking finding
remained; no change to production code, acceptance thresholds or frozen harness was made.
Reviewer verdicts and diagnostics do not waive the recorded run2 INVESTIGATE checks or claim
formal PASS.
