# RUN 6B Future Validation Prerequisites (Plan Only — Not Executed)

> Run 6A prepares offline validation. This file is a plan for a separately approved
> Run 6B. It is not an authorization, does not embed credentials, and introduces no
> automatically executable live-provider path. Every live provider remains disabled
> by default.

## 1. Mandatory entry prerequisites

| ID | Prerequisite | Evidence required before start | Current status |
| --- | --- | --- | --- |
| R6B-P01 | Integrated Run 4 + Run 5 + Run 6A candidate | Clean commit SHA, merge ancestry, passing release gates for the integrated candidate | `BLOCKED_EXTERNAL_DECISION` (Run 4/5 work still in progress) |
| R6B-P02 | Confirmed release SHA and branch protection | Immutable tag/commit, clean working tree, recorded build artifact | `PREPARED_NOT_EXECUTED` |
| R6B-P03 | Academic decisions approved | Signed researcher decision register closing `D6A-01`, `D6A-02` and Run 3.1 academic IDs | `BLOCKED_EXTERNAL_DECISION` |
| R6B-P04 | Provider configuration approval | Approved provider/model/voice/locale/endpoint/region and assessment mode for Azure Speech and Gemini capabilities | `BLOCKED_EXTERNAL_DECISION` |
| R6B-P05 | Privacy and consent approval | Approved data handling, retention, transcript prohibition, participant consent, provider processing terms | `BLOCKED_EXTERNAL_DECISION` |
| R6B-P06 | Authorized test accounts and synthetic/consented data | Named account owner, role mapping (student/lecturer/researcher/operator), no real participant data without consent | `BLOCKED_EXTERNAL_DECISION` |
| R6B-P07 | Cost budget and pricing approval | Approved actual price cards/currency, per-student/class/cohort caps, total Run 6B spend cap, kill-switch owner | `BLOCKED_EXTERNAL_DECISION` |
| R6B-P08 | Environment and resource readiness | Isolated staging environment, loopback/local DB/object storage or approved cloud resources, capacity headroom | `BLOCKED_ENVIRONMENT` |
| R6B-P09 | Physical device availability | Agreed mobile/desktop device matrix, owners, test slots | `BLOCKED_EXTERNAL_DECISION` |
| R6B-P10 | Rollback and monitoring readiness | Tested rollback procedure, health/readiness probes, alerting owner, incident contacts, log sanitization check | `PREPARED_NOT_EXECUTED` (Run 5 operational deliverables required) |
| R6B-P11 | Explicit stop conditions | Documented thresholds for cost, error rate, privacy incident, provider failure, latency and data corruption | `PREPARED_NOT_EXECUTED` |
| R6B-P12 | Explicit owner/researcher activation approval | Written approval naming scope, duration, environment and kill-switch; no default-on live mode | `BLOCKED_EXTERNAL_DECISION` |

## 2. Separate validation workstreams

### P03 — Live Azure Speech validation (planned, not executed)

- Sample matrix from `speech-fixture-matrix.md` using approved synthetic or consented
  audio; required types: valid speech, silent, empty, insufficient, malformed,
  unsupported format/rate/channels, oversize, timeout, provider failure.
- Observations: provider response mapping, pronunciation evidence separation,
  NE/withholding behavior, technical-failure handling, latency distribution, error
  taxonomy, log privacy, locale/assessment-mode behavior, retry limits and replay.
- Required evidence: approved sample manifest, hashes, sanitized request/response
  metadata (no raw secrets), per-case outcome, discrepancy list, sign-off.
- Explicitly not proven by Run 6A: Azure accuracy, locale quality, real latency.

### P15 — Actual provider cost measurement (planned, not executed)

- Pin approved actual pricing for Azure Speech and Gemini models/TTS; verify units,
  currency, tiers, rounding and failed-request/retry policy with provider invoices or
  approved price cards.
- Measure per-activity, per-student, per-class and pilot-cohort consumption; reconcile
  usage records against provider billing; test caps, kill-switch and denied-over-budget
  paths; confirm no transcript/audio content in usage reports.
- Required evidence: pricing source/version/date, usage export reconciliation, variance
  against independent oracle, budget-threshold test results, cost sign-off.
- Explicitly not proven by Run 6A: actual prices or real spend.

### P23 — Integrated capacity and final independent security validation (planned, not executed)

- Run an approved production-like capacity test against an isolated authorized
  environment only, with pre-agreed concurrency, duration, resource ceilings and abort
  conditions; record throughput, latency, error rates, queue depth, resource usage,
  recovery and cleanup.
- Complete independent security review/penetration testing within written scope and
  rules of engagement (not part of Run 6A; no offensive testing was done).
- Verify authorization/tenant isolation, authentication, backup/restore, monitoring,
  logging redaction and incident response with evidence.
- Required evidence: test plan approved before start, environment inventory, metrics,
  failures, remediation, capacity/security sign-off.
- Explicitly not proven by Run 6A: production capacity or final security approval.

### P24 — Actual student, lecturer, researcher and operator UAT (planned, not executed)

- Execute the scenarios in `uat-student.md`, `uat-lecturer.md`,
  `uat-researcher.md`, `uat-operator.md` with approved accounts and devices.
- Record actual results, evidence links, defects, retests, decision owner and sign-off;
  do not backfill synthetic/offline results as participant evidence.
- Required evidence: participant/session schedule, consent evidence (if applicable),
  completed UAT records, defect log, retest evidence, acceptance decision.
- Explicitly not proven by Run 6A: participant acceptance or device results.

## 3. Stop conditions for Run 6B

Stop immediately if any of the following occurs: real credentials exposed; unauthorized
provider call or environment; privacy/consent breach; participant data without approval;
cost exceeds approved cap; error/latency exceeds approved threshold; data corruption or
failed rollback; provider returns anomalous behavior requiring research review; any
run touches production or owner development data.

## 4. What must not be automated

- No embedded API keys or credentials in scripts/tests.
- No automatic live-provider launcher; live mode requires explicit approved environment
  configuration and activation.
- No automatic deployment, production load test, participant recruitment or UAT
  signoff.
