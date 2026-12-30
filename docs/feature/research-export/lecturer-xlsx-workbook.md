# Lecturer XLSX workbook renderer

Status: implemented by Agent B for the Lecturer Excel Export run
(`run-20261230-2246`), against the frozen contract in
`src/features/results/lecturer-xlsx-types.ts` (commit `7f81102`).

## Module and signature

`src/features/results/lecturer-xlsx-workbook.ts` is pure, synchronous and
imports no server, database or Next.js code.

```ts
export function renderLecturerXlsxWorkbook(
  input: LecturerXlsxWorkbookInput,
): LecturerXlsxWorkbookOutput; // { bytes: Uint8Array; sheetNames: string[] }
```

- `bytes` is a complete `.xlsx` ZIP/OOXML package; a failure throws before any
  bytes are returned (no partial files).
- `sheetNames` matches the frozen sheet contract exactly.
- Shared raw types live in `lecturer-xlsx-types.ts`; synthetic fixtures live in
  `lecturer-xlsx-fixtures.ts`; focused tests live in
  `tests/results/lecturer-xlsx-workbook.test.ts`.

## Tooling, runtime and license

- OOXML is written directly by this module. Charts are native Excel chart parts
  (`xl/charts/chartN.xml` + drawings/relationships/content types) with cached
  category and numeric series.
- The only added dependency is `fflate@0.8.4` (MIT), used for ZIP packaging.
  No commercial dependency, external service, raster chart substitute or
  workbook library without chart support is used.
- Chart spike evidence: `$RUN/B/chart-spike.md` plus
  `$RUN/B/chart-spike.xlsx` (verified with `unzip -t`, `xmllint`, and openpyxl
  reading title, categories, values and series formula).
- Runtime: Bun 1.3.14, local macOS arm64.

## Bulk workbook — exactly six sheets in order

`01 Overview`, `02 Student Summary`, `03 Sessions`, `04 Dimensions`,
`05 Responses`, `06 Speech Metrics`.

| Sheet                | Grain                                                                                                          | Main columns / content                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `01 Overview`        | summary tables                                                                                                 | Export time/zone, release flags, safe filter echo, per-activity status and duration counts, score statistics by compatible rubric/scale context, CEFR counts by activity and total, dimension means, comprehension accuracy, vocabulary item outcomes, metric definitions/denominators, native charts                                                                                                               |
| `02 Student Summary` | one row per participant × activity                                                                             | Participant Ref, Student name (released only), Activity, counts by interaction and assessment status, scored stats, total/average duration and Duration N, first/last activity date, Boolean counts/accuracy/N, pronunciation counts by measurement status, graded/passed items, item pass rate, attempted items, average academic attempts                                                                         |
| `03 Sessions`        | one row per eligible session                                                                                   | Session/Participant Ref, Student name (released only), Activity, unit/scenario slug and title, timestamps, duration, interaction/end reason/assessment status, final score, weighted mean, CEFR, question/accepted counts, Boolean counts, vocabulary item status counts, academic attempts, feedback status/language/original feedback, unit/scenario/configuration/AI/rubric versions, formula key, score min/max |
| `04 Dimensions`      | one row per stored criterion                                                                                   | Both refs, activity, unit/scenario, criterion key/name, rating (rated only), historical weight, weighted score (rated only), evidence status, original dimension feedback, rubric key/version                                                                                                                                                                                                                       |
| `05 Responses`       | one row per Catch the Point submission or Language Boost attempt, plus one placeholder row per unanswered item | Both refs, activity, position, response/item type, permitted question text, reference text, submission and academic attempt numbers, response status, Boolean choice, comprehension result (accepted Boolean only), item score, meets threshold, selected, item final status, attempt feedback, accepted/assessed timestamps                                                                                        |
| `06 Speech Metrics`  | one row per distinct stored measurement                                                                        | Both refs, activity, source type, position, submission number, segment number, accuracy, fluency, completeness, prosody, provider pronunciation score, measurement status, locale, assessed timestamp                                                                                                                                                                                                               |

No raw IDs, slugs of students, emails, transcripts, audio, provider payloads or
technical failure codes are written; the renderer only uses the projected rows
it receives.

## Detail workbook — one authorized session

`01 Session Summary` is a vertical label/value summary (export context, session
identity and versions, status/timing, scores, applicable counts, original
overall feedback) reusing the same raw builders in order:

| Activity                        | Sheets in order                                                            |
| ------------------------------- | -------------------------------------------------------------------------- |
| `conversation` (Meet the Guest) | `01 Session Summary`, `02 Dimensions`, `03 Speech Metrics`                 |
| `activity` (Catch the Point)    | `01 Session Summary`, `02 Dimensions`, `03 Responses`, `04 Speech Metrics` |
| `vocab_focus` (Language Boost)  | `01 Session Summary`, `02 Responses`, `03 Speech Metrics`                  |

The detail summary uses portrait print setup fitted to one page wide; the
remaining detail sheets reuse the bulk table builders (frozen header,
autofilter, landscape fit-to-width).

## Formatting and Excel safety

- Branded overview using the repo palette (ink `#211730` headers, paper/wash
  surfaces, restrained fuchsia/cobalt accents and chart colors).
- Header rows are bold white on ink with frozen panes and autofilter on every
  raw table (`02`–`06`, detail raw sheets). Raw ranges are rectangular and
  unmerged.
- Column widths are bounded to 8–60 characters; feedback/question/reference
  columns wrap and top-align. Rows have no fixed height except title/section/
  header rows.
- Numeric scores/counts/percentages/dates are real numeric cells: source
  decimal strings are stored verbatim (never converted through JS float for
  raw score cells), rates use fraction values with `0.0%`, timestamps use Excel
  date serials in the context account timezone (`Asia/Jakarta`,
  `Asia/Makassar`, `Asia/Jayapura`). Timestamp headers include the zone name;
  the overview and every detail summary state the zone and UTC offset.
- Every string is written as an inline literal string. No sheet XML ever emits
  formulas, hyperlinks, macros, external links or VBA. Strings starting with
  `=`, `+`, `-`, `@` remain literal text. Unicode is preserved; XML entities are
  escaped; XML-invalid control characters use OOXML `_xHHHH_` escapes.
- Excel's 32,767-character cell limit is handled by splitting long text into
  continuation columns (`Header (cont. 2)`) on raw tables and continuation rows
  (`Label (cont. 2)`) on the vertical detail summary. No text is silently
  truncated. Row/column limits (1,048,576 × 16,384) are checked before
  serialization.
- Empty datasets still render exactly six bulk sheets with headers and no
  charts; charts are omitted when their prerequisites are absent.

## Analytics definitions and denominators

All analytics are computed from the projected raw grain without multiplying
rows. Blank rules: null, NE, withheld, missing and empty-denominator metrics stay
blank; numeric zero and Boolean false are preserved; end reason never implies
completion or assessment status.

- **Scores**: only sessions with `assessmentStatus = completed` and a non-null
  `finalScore` enter score statistics. Score rows are grouped by activity,
  rubric key/version, formula key and score min/max, so incompatible scales or
  rubric contexts are never pooled. Mean, median, min, max and sample SD
  (denominator N−1) are blank for N=0; sample SD is blank for N<2. Student
  Summary keeps one row per participant × activity; when that row spans more
  than one score context (rubric key/version, formula key or score min/max),
  mean/median/min/max/sample SD are blank, the scale cell is
  `Mixed (not pooled)`, and Scored N plus counts, durations and non-score
  metrics are kept.
- **Durations**: non-null `durationSeconds` values; average = sum / Duration N.
- **CEFR counts**: completed sessions with non-null `cefrLevel`, counted by
  level and activity plus a total column.
- **Dimension means**: stored criteria with `evidenceStatus = rated` and a
  non-null rating from a completed session (withheld/NE/non-rated and criteria
  whose session is missing or not completed are excluded), grouped by activity,
  criterion key/name and rubric key/version; denominator is Rated N.
- **Comprehension accuracy**: Catch the Point items with an accepted Boolean
  submission and a stored comprehension result; one count per session ×
  position; correct / (correct + incorrect). Accepted audio is never treated as
  correct.
- **Vocabulary items**: Language Boost items are counted once per session ×
  position. Terminal graded items have stored final status `passed`,
  `exhausted` or `failed` and a stored selected attempt with a Boolean
  `meetsThreshold`; skipped and technical-only items are excluded. Item pass
  rate = selected-threshold-true / terminal graded items. First-attempt pass
  rate uses the lowest stored `academicAttemptNo` among assessed attempts per
  attempted item. Average academic attempts = graded academic attempts
  (`responseStatus = assessed` with an academic attempt number) / attempted
  items; technical failures, rejected and insufficient attempts are excluded.
- **Boolean counts/accuracy**: accepted graded Boolean items by stored
  comprehension result; accuracy denominator is Boolean N.
- **Pronunciation counts**: stored speech measurements grouped by
  `valid`/`insufficient`/`technical_failed`.

The `01 Overview` sheet also prints these definitions and denominators in the
workbook itself.

## Native charts

- `Mean score by activity` — only when at least one activity has N ≥ 1 released
  completed non-null score. Categories are the same score-statistics rows
  (activity label, or activity plus rubric/scale when an activity has multiple
  compatible groups); values are the same stored means shown in the table.
- `CEFR counts` — only when at least one completed non-null CEFR level exists.
  Categories are A1–C2; values are the same total count cells shown in the CEFR
  table.
- Charts reference workbook cells and embed cached category/numeric values.
  Cached category, title and series strings use the same OOXML-safe encoding as
  workbook cells (XML escaping, `_xHHHH_` control-character encoding and
  literal `_x` escaping); charts never reference external data, links or
  macros.

## Verification

From the repository worktree:

```sh
bun test tests/results/lecturer-xlsx-workbook.test.ts
```

The focused tests cover bulk six-sheet order, fixed expected analytics
(N/mean/median/min/max/sample SD, dimension means, comprehension, vocabulary
first-attempt/pass rates, average attempts), blanks and zero/false
preservation, release gating, timezone cells, detail sheet order for all three
activities, literal/formula-safe strings, control-character and Unicode
handling, long-text continuation, empty datasets, chart prerequisites/omission,
mixed-score-context non-pooling in Student Summary, chart string cache OOXML
encoding, and orphan dimension exclusion.

Samples and manifest live in `$RUN/B/samples/`; they were generated from the
committed synthetic fixtures through the renderer. To regenerate equivalent
files through the integrated endpoints once A's routes are available, run the
app with the QA export flags and an authorized synthetic session cookie:

```sh
ENABLE_LECTURER_XLSX_QA_EXPORT=true \
LECTURER_XLSX_QA_EXPORT_PROFILE_IDS="<authorized lecturer profile uuid>" \
LECTURER_XLSX_RELEASE_STUDENT_NAME=true \
LECTURER_XLSX_RELEASE_QUESTION_TEXT=true \
bun run dev

# Bulk (all eligible synthetic sessions; filters optional)
curl -sS -b "$LECTURER_COOKIE" \
  "http://localhost:3000/api/v1/results/export/xlsx" -o bulk-multi-activity.xlsx

# Detail (repeat for a conversation, activity and vocab_focus session slug)
curl -sS -b "$LECTURER_COOKIE" \
  "http://localhost:3000/api/v1/results/<sessionSlug>/export/xlsx" -o detail.xlsx
```

A `200` response is the XLSX bytes; `413 PAYLOAD_TOO_LARGE` means more than
1500 eligible sessions (no partial workbook). Missing/invalid QA configuration
returns `503 EXPORT_POLICY_REQUIRED`; unauthorized callers get `403`/`401`.
These are backend/QA endpoints, not the existing CSV export, which is
unchanged and remains synthetic-only.

## Evidence and remaining gates

- Chart spike: `$RUN/B/chart-spike.md`, `$RUN/B/chart-spike.xlsx`.
- Samples: `$RUN/B/samples/{bulk-multi-activity,detail-meet-the-guest,detail-catch-the-point,detail-language-boost}.xlsx`
  plus `manifest.json` (sizes, sheet names, SHA-256).
- Validation evidence: `$RUN/B/evidence.md`.
- No Excel desktop application is installed on this host; visual UI rendering
  was not exercised. Structural proof uses unzip integrity, `xmllint` on every
  XML part, openpyxl 3.1.5 loading every sheet/chart, and the fixed-output unit
  tests.
- Samples are synthetic QA fixtures, not academic validation or real
  participant research data.
