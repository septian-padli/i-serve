# B10 Partial — Secure Synthetic-Only Research Export

> Status: technical foundation complete for synthetic-only export; real-participant research export remains BLOCKED pending C10/C12 and privacy/dataset approval.

## Policy

- Export is disabled by default (`ENABLE_SYNTHETIC_CSV_EXPORT !== 'true'` → `503 EXPORT_POLICY_REQUIRED`).
- Every export query applies `practice_sessions.synthetic = true` at the data boundary. Result filters are combined with `AND` and cannot broaden the synthetic scope.
- No real-export flag or privacy-approval bypass exists. Setting `ISERVE_PRIVACY_APPROVED` or an unrelated `ENABLE_REAL_CSV_EXPORT` does not enable export.
- Lecturer authorization remains on the route; Student and unauthenticated requests are rejected.

## Column allowlist

`record_id`, `participant_ref`, `unit_slug`, `unit_version`, `scenario_slug`, `scenario_version`, `configuration_version`, `activity_type`, `interaction_status`, `end_reason`, `assessment_status`, `final_score`, `rubric_key`, `rubric_version`, `formula_key`, `score_min`, `score_max`, `synthetic`, `created_at`, `assessed_at`.

Direct identifiers (name, email, auth identifier, student slug), raw recordings, transcripts, feedback text, signed evidence URLs, hidden facts, assessor context and provider secrets are excluded. `final_score` is emitted only for completed assessments; `'0'` is preserved and unavailable scores are empty.

## De-identification boundary

`createExportPseudonymizer()` uses a per-export random HMAC-SHA256 key and truncates the digest to an opaque `prt_` reference. The reference is stable only within one export, is not persisted, and is not labelled anonymous. No cross-export linkage or mapping table is implemented.

## CSV safety and size

- `escapeCsvCell()` neutralizes formula prefixes (`=`, `+`, `-`, `@`) and leading whitespace/control characters (tab, CR, LF, space, NUL/control, BOM), prefixes `'`, doubles quotes and preserves valid quoted CSV.
- A real RFC 4180 parser test proves round-trip handling of dangerous prefixes, commas, quotes, multiline and Unicode values.
- `MAX_CSV_ROWS = 5000` is enforced with a `LIMIT 5001` completeness check. Oversize exports return `413 PAYLOAD_TOO_LARGE` and require narrower filters; no silent truncation.
- UI distinguishes policy-pending, successfully downloaded synthetic CSV, invalid filters, size limit and network/server errors. The success state explicitly says synthetic-only, not an approved research dataset.

## Verification evidence

| Check | Result |
| --- | --- |
| `bun test tests/results/export-security.test.ts` on isolated `iserve_b10_test` | 7 pass / 0 fail (policy, auth, allowlist, mixed synthetic/non-synthetic isolation, date boundary, pseudonymization, CSV parser/injection, 413 row cap) |
| `bun test tests/results/results-statistics-api.test.ts` on isolated `iserve_b10_test` | 0 fail |
| Browser export journey, flag disabled | 3 pass / 0 fail |
| Browser export journey, `ENABLE_SYNTHETIC_CSV_EXPORT=true` | 3 pass / 0 fail, including actual CSV download |
| `bun run typecheck`, `bun run lint`, `bun run format:check`, `bun run build` | PASS |

## Open gates

- Approved research columns, granularity, retention and real-participant policy require C10/C12 and client/researcher approval.
- Real-participant export remains blocked; this record does not close B10.
- The column set is a proposed technical synthetic schema, not an approved research dataset.
## Final integration addendum (2026-12-15)
- `record_id` now emits an opaque per-export `rec_` reference instead of the original session slug. Participant (`prt_`) and record (`rec_`) references use domain-separated HMAC-SHA256 over a shared fresh random per-export key; no cross-export linkage or mapping table exists.
- Updated `tests/results/export-security.test.ts` and `tests/results/results-statistics-api.test.ts` verify opaque record references, uniqueness, domain separation, and absence of session slugs in the CSV.
- No contract schema, migration, or real-participant policy change was introduced.
