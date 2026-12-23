# RUN 6A Remaining Decisions and Engineering Work

This register separates completed offline engineering from academic, privacy,
commercial and operational decisions that Run 6A cannot make. No value, price,
threshold, rubric or approval was invented.

## A. Decisions required from the owner / researcher (Bu Eka)

| ID | Owner | Decision needed | Current Run 6A behavior while pending |
| --- | --- | --- | --- |
| D6A-01 | Researcher | Approve or revise remaining academic decisions `D-01`..`D-09` from Run 3.1 (Catch the Point scoring basis, Boolean key normalization, per-category points, Language Boost aggregation/retry/pass, phrase eligibility/glosses, contextual mappings, calibration samples/tolerances, original binary sources). | Offline validation keeps real-session scores withheld where policy is unapproved and uses synthetic/draft policies only. |
| D6A-02 | Researcher + owner | Approve Azure Speech locale(s), assessment mode per activity, endpoint/region policy and whether Language Boost uses the dedicated rubric behavior. | Speech validation uses deterministic synthetic fixtures and fake adapters only; real locale/mode/locale-specific evidence remains unverified. |
| D6A-03 | Owner (Padli) + researcher | Approve privacy/consent retention policy for learner audio (`O-07`), transcript persistence prohibition and provider data-handling ratification (`O-11`). | No real participant audio/transcripts were processed; synthetic fixtures only. |
| D6A-04 | Owner (Padli) | Approve actual provider price cards, billing currency, tax/tier assumptions, usage caps, budget thresholds and Run 6B spend cap. | Cost tooling uses clearly labelled illustrative synthetic rates; actual pricing status is `UNCONFIGURED`; no pricing API was called. |
| D6A-05 | Owner (Padli) | Approve Run 6B environment, authorized test accounts, synthetic/sandbox data, rollback and monitoring readiness. | Run 6A prepares UAT scenarios and accounts requirements only; no real accounts or environment were touched. |
| D6A-06 | Researcher + owner | Approve physical-device matrix and participant availability for student/lecturer UAT. | Device checklist is `PREPARED_NOT_EXECUTED`; no device or participant UAT was run. |
| D6A-07 | Owner (Padli) | Approve independent security/capacity validation scope and production-like capacity measurement plan. | Defensive readiness inventory is evidence-based only; production capacity and final security approval are not claimed. |
| D6A-08 | Owner (Padli) | Approve integration of Run 4 and Run 5 completed work with Run 6A validation package before Run 6B. | Run 4/Run 5 compatibility comparison is provisional against local baseline `423cbc4`; their uncommitted work was not inspected. |
| D6A-09 | Owner (Padli) | Explicitly authorize any future live AI provider activation (Azure Speech, Gemini Live/Evaluator/TTS, real TTS) in a separate approved Run 6B. | All provider modes remain `mock`; no live execution path or credential was enabled. |
| D6A-10 | Owner + researcher | Confirm UAT sign-off responsibility and acceptance of withholding/proposed-criteria states in UAT. | UAT package marks proposed vs verified and leaves decision/approval fields blank. |

## B. Engineering work remaining after Run 6A

- Run 4 and Run 5 implementations must complete and pass their own gates before the
  integrated candidate can be validated live.
- Full unit/integration suites, production build and browser regression were not run
  in Run 6A because all changes are isolated validation tooling/documentation and
  host resource pressure was high (16 GiB RAM, swap mostly used, concurrent Run 4/5
  processes). They remain release gates for the integrated candidate.
- Managed `test:auto` slot leases were not used; the WT0 local state file was not
  mutated. Direct pure Bun commands were used.
- Future Run 6B must collect real-provider evidence (approved credentials, region,
  privacy, cost, accuracy, latency, failure behavior) under explicit stop conditions.
- Future physical-device and participant UAT evidence must be captured with real
  participants only after approval; no participant feedback was fabricated.

## C. What becomes possible after approval

Once academic, privacy, pricing and operational approvals exist, the prepared
tooling can be pointed at an authorized staging/Run 6B environment with explicit
budget caps, sanitized test identities, rollback and monitoring. Offline evidence
does not grant any of those approvals.
