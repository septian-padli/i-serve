# Lecturer Excel Export — post-execution

## Delivered scope

- Shared pure contract in `src/features/results/lecturer-xlsx-types.ts`: raw
  projection types, workbook input/output, sheet-name contract and the 1500
  session cap.
- Fail-closed server-side QA authorization in `lecturer-xlsx-policy.ts`:
  explicit `ENABLE_LECTURER_XLSX_QA_EXPORT === 'true'`, UUIDv7 profile
  allowlist (`LECTURER_XLSX_QA_EXPORT_PROFILE_IDS`), independent release flags
  for student names and Catch the Point question text, synthetic-only
  provenance, and latest-consent withdrawal exclusion.
- Raw projection/query layer in `lecturer-xlsx-export.ts` with safe filter
  echo, deterministic order, batched child joins, opaque per-export references,
  exactly-1500 acceptance and localized 1501 overflow rejection.
- HTTP endpoints `GET /api/v1/results/export/xlsx` and
  `GET /api/v1/results/{sessionSlug}/export/xlsx` with no-store problem
  responses, workbook headers, ASCII UTC filenames and metadata-only audit logs.
- Pure synchronous renderer in `lecturer-xlsx-workbook.ts`: bulk six-sheet
  workbook (`01 Overview`, `02 Student Summary`, `03 Sessions`,
  `04 Dimensions`, `05 Responses`, `06 Speech Metrics`), activity-specific
  detail workbooks with consecutive numbering, native OOXML charts when
  prerequisites hold, mixed score-context protection (`Mixed (not pooled)`),
  preserved zero/false values and blank undefined metrics, and no formulas,
  macros or external links.
- Localized Lecturer UI menus (`Export Data` / `Ekspor Data` for bulk and
  `Download Report` / `Unduh Laporan` for detail) with `Download Excel (.xlsx)`
  / `Unduh Excel (.xlsx)` actions, localized failure messages, and independent
  filenames and content-type validation.
- API contract updates, generated OpenAPI bundle/types, traceability entries,
  decision record update and environment example documentation.
- CSV export behavior remains unchanged.
- Independent D-owned acceptance coverage: renderer/package/analytics tests,
  real-route PostgreSQL integration tests (authorization, redaction, filters,
  timezone, 1500/1501 boundary, detail eligibility, inactive account, CSV
  regression, sample capture), independent ZIP/OOXML reader, and Playwright
  Lecturer UI tests for both policy modes.

## Verification results

- `bun run typecheck` — PASS.
- `bun run lint` — PASS (0 errors; pre-existing warnings only).
- `bun run contracts:verify` — PASS.
- `bun run build` then `bun run test:artifacts` — PASS (8 artifact checks).
- `bun run test:fast` — PASS.
- Full `bun run test:unit` — PASS (exit 0), including the fixed
  `tests/test-env/scheduler-inventory.test.ts` manifest reconciliation.
- `bun run test:integration` plus focused XLSX route integration — PASS.
- Playwright Lecturer and XLSX export E2E — PASS in both the default
  disabled-policy mode and the harness opt-in enabled-policy mode
  (`ISE_E2E_LECTURER_XLSX_QA_EXPORT=1`), proving real browser downloads for
  both buttons in both locales, filtered bulk export, and independent workbook
  reopening.
- Independent sample verification: four workbooks generated through the real
  endpoints and reopened with `openpyxl` (sheet names/order, row counts, types,
  dates, styles, filters, references, chart parts/relationships/series ranges,
  feedback fidelity, no macros/external links/formulas).

## Open gates

- Real-participant export remains intentionally blocked; O-07 and O-08 research
  export approvals remain open.
- Visual rendering of every sheet and chart across desktop spreadsheet
  applications is not automated; only a local Quick Look preview was checked.
- Production deployment and real live-provider verification remain outside this
  synthetic-only delivery.

## Follow-up (2026-12-31, `ADR-127`)

The statements above about the QA allowlist, synthetic-only provenance and the
blocked real-participant export are superseded. Every Lecturer account now
exports seeded and real sessions while `ENABLE_LECTURER_XLSX_EXPORT=true`;
consent withdrawal exclusion, release flags and the 1500 cap are unchanged.
`O-07`/`O-08` approval is still not recorded.

Evidence: XLSX unit/integration files 65 pass; XLSX browser specs 6 pass with
the export disabled and 6 pass enabled; live export from a disposable database
copy with every session marked `synthetic = false` returned all 300 sessions to
two different Lecturer accounts.
