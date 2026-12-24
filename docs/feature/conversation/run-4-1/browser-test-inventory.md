# RUN 4.1 Browser Test Inventory

## Before (baseline Run 4 / 3.1)
- Existing Playwright specs in `e2e/`: 29 files configured in `E2E_FIXTURE_PROFILES`; previous full serialized result: **160 passed, 0 failed** (Run 4).
- Existing relevant specs: `e2e/run-3-1-browser.spec.ts`, `e2e/vocab-focus-b05.spec.ts`, `e2e/catch-the-point.spec.ts`, `e2e/lecturer-journeys.spec.ts`, `e2e/zz-run-2-1-worker-result.spec.ts`.

## Added files and tests
| New file | New tests | Coverage |
| --- | --- | --- |
| `e2e/run-4-1-browser-acceptance.spec.ts` | 4 serial tests | FA02/P05-A19 consented non-synthetic vocab withheld; FA04 pending→completed; FA04 pending→withheld; FA04/FA05 pending→failed, route barrier/navigation, stale response, session switch, terminal polling stop, return to page |
| `e2e/run-4-1-contextual-browser.spec.ts` | 3 serial tests | FA03/P12-A19 insufficient eligible question bank recovery; missing conversation prerequisite recovery; verified conversation + categorized bank five-question package reconciled with DB |
| `e2e/run-4-1-lecturer-monitoring.spec.ts` | 1 serial test | P17/L01–L20 browser filters (activity/status/date/search), reset, pagination page 1/2, row/count reconciliation to independent SQL, anonymous/student denial, locale switch |
- Total added: **3 spec files, 8 browser tests**.
- Manifest updates: E2E entries 29 → 32; full fixture profiles unchanged at 14; realtime profiles unchanged at 3; manifest 245 → 256; CSV classification 225 → 233 rows.

## Execution evidence
- Targeted combined H1/H5 specs: H1 acceptance + contextual specs reached **7/7 pass**; H5 lecturer spec passed standalone after final selector fixes; all **8/8 new Run 4.1 browser tests passed** together in the final full suite.
- Full serialized Playwright on final candidate (`9ada6a1`, build key `309598f8b3fcfe66bb9c527d3c098f90b5f9d3d2b2604e94bc5322d4aca30ed3`, BUILD_ID `B9Bu9WiFnpfaJtWWosrh6`): **168 passed, 0 failed, 0 skipped, 10.0m**, exit 0 (previous baseline 160).
- Test discovery/scheduler reconciliation passes: 9 tests in `tests/test-env/scheduler-inventory.test.ts`, 3608 expects; 233 CSV rows, 256 manifest entries, 32 E2E entries.
