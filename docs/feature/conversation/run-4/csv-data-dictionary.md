# RUN 4 Proposed Synthetic CSV Data Dictionary (P11)

This dictionary documents the current disabled-by-default synthetic preview export (`GET /api/v1/results/export`, gated by `ENABLE_SYNTHETIC_CSV_EXPORT === 'true'`). It is **not** an approved real-participant research dataset; real export remains blocked pending O-07/O-08.

## Fixed constraints

- Default state: disabled (`503 EXPORT_POLICY_REQUIRED`).
- Authorization: server-verified Lecturer identity only; Student/unauthenticated denied (`403`/`401`).
- Query scope: always `practice_sessions.synthetic = true` combined with caller filters; filters cannot broaden to non-synthetic rows.
- Synthetic classification: server-owned session provenance (`synthetic` flag set from trusted provenance), never content title, request parameter or client flag.
- Row cap: exactly 5000 rows allowed; 5001 rows returns `413 PAYLOAD_TOO_LARGE` without truncation.
- Ordering: `created_at DESC, id DESC` deterministic.
- Response headers: `content-type: text/csv; charset=utf-8`, `content-disposition: attachment; filename="i-serve-synthetic-results.csv"`, `cache-control: no-store`, `x-content-type-options: nosniff`, `x-request-id`.
- Pseudonymization: `participant_ref` and `record_id` are per-export keyed HMAC references (`prt_`/`rec_` + 24 hex); no mapping stored, not stable across exports.
- CSV safety: UTF-8; CRLF row separator; every cell quoted with embedded quotes doubled; leading whitespace/control/formula characters (`= + - @`, tab/CR/LF, control chars, BOM) prefixed with `'` after quoting.
- Audit: route logs only outcome, status/code, format and row count; never rows, names, emails or pseudonym values.

## Column allowlist (`SYNTHETIC_EXPORT_COLUMNS`)

| Position | Column | Source | Type/representation | Notes |
| --- | --- | --- | --- | --- |
| 1 | `record_id` | Keyed export reference to session id | `rec_[0-9a-f]{24}` | Not raw session id |
| 2 | `participant_ref` | Keyed export reference to student profile id | `prt_[0-9a-f]{24}` | Not raw profile id/slug/email |
| 3 | `unit_slug` | `learning_units.slug` | string | Content metadata |
| 4 | `unit_version` | `learning_unit_versions.version_no` | integer | Version traceability |
| 5 | `scenario_slug` | `scenarios.slug` | string | Content metadata |
| 6 | `scenario_version` | `scenario_versions.version_no` | integer | Version traceability |
| 7 | `configuration_version` | `activity_configuration_versions.version_no` | integer | Configuration traceability |
| 8 | `activity_type` | session activity type | enum text | conversation/activity/vocab_focus |
| 9 | `interaction_status` | session status | enum text | created/active/interrupted/finished/failed/cancelled |
| 10 | `end_reason` | session end reason | enum text or empty | Empty for non-terminal |
| 11 | `assessment_status` | assessment status | enum or empty | Empty when no assessment row; never inferred |
| 12 | `final_score` | authoritative score | decimal string or empty | Only when `assessment_status=completed`; genuine `0` preserved; missing/withheld/failed/not-applicable/pending empty |
| 13 | `rubric_key` | rubric version key | string or empty | No rubric when absent |
| 14 | `rubric_version` | rubric version number | integer or empty | Version traceability |
| 15 | `formula_key` | rubric formula identifier | string or empty | Traceability only; no recalculation |
| 16 | `score_min` | rubric minimum | decimal string or empty | Scale bounds |
| 17 | `score_max` | rubric maximum | decimal string or empty | Scale bounds |
| 18 | `synthetic` | session synthetic marker | `true` (enforced) | Must always be true in this export |
| 19 | `created_at` | session creation timestamp | ISO-8601 UTC | Server timestamp |
| 20 | `assessed_at` | assessment terminal timestamp | ISO-8601 UTC or empty | Only when terminal |

## Explicitly excluded

Names, student slugs/emails, raw participant ids, audio, transcripts, speech evidence, answer keys, private scenario facts, provider payloads, feedback text, credentials/tokens, internal request ids, audit bodies.

## Proposed columns requiring O-07/O-08 approval before real export

Attempt/retry history, feedback text, assessment detail/dimension scores, provider/model version metadata, pseudonymization key-management/longitudinal stability, export granularity, and approved deletion/retention handling. None is enabled here.
