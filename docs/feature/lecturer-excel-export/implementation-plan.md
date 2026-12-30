# Lecturer Excel Export — implementation plan (A server/contract slice)

## Scope and ownership

A owns the contract handshake (`$RUN/interface.md`), shared pure types, QA
authorization policy, raw projection/query layer, HTTP handlers/routes, API
contracts, policy tests and this documentation. B owns analytics and the pure
workbook renderer (`src/features/results/lecturer-xlsx-workbook.ts`), plus its
fixtures. C/D consume the endpoints, errors and filter semantics; see the frozen
interface contract in the run directory.

## Delivered design

- Shared types: `src/features/results/lecturer-xlsx-types.ts` (frozen types SHA
  in the run interface). Raw dataset arrays are `sessions`, `dimensions`,
  `responses`, `speechMetrics`; opacity comes from per-export HMAC references.
- QA policy: `src/features/results/lecturer-xlsx-policy.ts`. Fail-closed env:
  - `ENABLE_LECTURER_XLSX_QA_EXPORT=true`
  - `LECTURER_XLSX_QA_EXPORT_PROFILE_IDS=<uuidv7>[,<uuidv7>...]`
  - `LECTURER_XLSX_RELEASE_STUDENT_NAME=true` (optional; default false)
  - `LECTURER_XLSX_RELEASE_QUESTION_TEXT=true` (optional; default false)
- Query/projection: `src/features/results/lecturer-xlsx-export.ts`. One
  repeatable-read transaction selects synthetic, non-withdrawn eligible sessions
  capped at 1501, then batches child rows (200 session IDs per batch); rendering
  runs after the transaction. Pagination/sort params are ignored; the cap
  returns localized 413 with no partial workbook.
- HTTP/routes: `src/features/results/lecturer-xlsx-http.ts`,
  `src/app/api/v1/results/export/xlsx/route.ts`,
  `src/app/api/v1/results/[sessionSlug]/export/xlsx/route.ts`. Both endpoints
  independently authorize the live session, role, profile allowlist and release
  flags, and re-check access before sending the workbook.
- Contracts: `docs/contracts/paths/results.yaml`, generated bundle/types and
  `verification/traceability.yaml`.

## Verification

- Policy unit test: `tests/results/lecturer-xlsx-policy.test.ts` (fast).
- DB-backed integration test: `tests/results/lecturer-xlsx-export.test.ts`
  (classification: slot-backed DB; covers raw projections, withdrawal and
  synthetic-only scope, release toggles, detail endpoints, HTTP headers/errors,
  exact 1500/1501 cap and localized 413).

## Open gates

- B renderer implementation must be merged for route runtime/typecheck.
- Real participant export, O-07/O-08 approvals, and any research-dataset
  academic definitions remain blocked/open.
