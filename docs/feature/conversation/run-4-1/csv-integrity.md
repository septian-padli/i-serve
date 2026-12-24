# RUN 4.1 CSV Export Integrity (H3: X01–X20 / P11-A17)

## Implementation
- `src/features/results/lecturer-results.ts`: synthetic-only CSV export query wrapped in a Drizzle transaction with `{ isolationLevel: 'repeatable read' }`; deterministic `ORDER BY created_at DESC, id DESC`; `LIMIT 5000 + 1`; unchanged explicit `SYNTHETIC_EXPORT_COLUMNS`, formula-neutralized `escapeCsvCell`, pseudonymizer, no personal data columns.
- `src/app/api/v1/results/export/route.ts`: lecturer authorization, privacy-safe audit logging, CSV headers `no-store`, `nosniff`, attachment filename.
- Export remains default-off via `ENABLE_SYNTHETIC_CSV_EXPORT`; real export remains disabled.

## Tests
- New `tests/results/export-concurrency.test.ts` (5 DB tests, 28 expects):
  - disabled by default (503 `EXPORT_POLICY_REQUIRED`), unauthenticated 401, student 403;
  - header-only empty export and one-row export; CSV header order/allowlist;
  - deterministic ordering under identical timestamps;
  - 5000-row success and 5001-row 413 `PAYLOAD_TOO_LARGE`;
  - controlled REPEATABLE READ snapshot barrier: transaction acquires snapshot (`SELECT 1`), test commits the 5001st row + assessment status change, then release; export returns 200 with 5000 pre-commit rows and no status leak.
- Existing `tests/results/export-security.test.ts` adds serialization, formula injection (incl. whitespace/control/BOM), typed numeric cells, withheld/missing/zero, authz, headers, synthetic-only filtering, spoof rejection; included in full unit.

## Acceptance
| Item | Evidence | Status |
| --- | --- | --- |
| X01 default-off | disabled test + route | PASS_OFFLINE |
| X02 lecturer authorization | route tests | PASS_OFFLINE |
| X03 student denial | student cookie test 403 | PASS_OFFLINE |
| X04 pilot-scope restrictions | existing tests; cannot broaden synthetic scope | PASS_OFFLINE |
| X05 no invented cohort model | code/tests unchanged pilot scope; documented | PASS_OFFLINE |
| X06 non-synthetic records excluded | existing mixed-dataset/spoof tests | PASS_OFFLINE |
| X07 synthetic title spoofing rejected | existing spoof tests + DB transaction | PASS_OFFLINE |
| X08 trusted server provenance authoritative | `synthetic` column/query; provenance tests | PASS_OFFLINE |
| X09 deterministic ordering under identical timestamps | new ordering test | PASS_OFFLINE |
| X10 concurrent insert during export | REPEATABLE READ snapshot barrier test | PASS_OFFLINE |
| X11 concurrent assessment state change | barrier test changes status; snapshot excludes leak | PASS_OFFLINE |
| X12 concurrent changes cannot bypass limit | barrier test commits 5001st row after snapshot; export still 200/5000 | PASS_OFFLINE |
| X13 consistent snapshot | repeatable-read transaction + barrier test | PASS_OFFLINE |
| X14 empty and one-row exports | new test + existing | PASS_OFFLINE |
| X15 exactly 5000 / 5001 | new tests | PASS_OFFLINE |
| X16 formula-safe text and typed numbers | existing export-security tests | PASS_OFFLINE |
| X17 Unicode/quotes/multiline/control | existing CSV parser round-trip tests | PASS_OFFLINE |
| X18 withheld/missing/genuine zero | existing tests; DB fixture includes zero | PASS_OFFLINE |
| X19 safe headers and audit events | existing + route tests | PASS_OFFLINE |
| X20 reconcile export against independent DB reference | new count/order/limit tests + existing parity tests | PASS_OFFLINE |
