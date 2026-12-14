# Question Bank Bulk Actions — Post-Execution Record

## Delivered

### Contracts

- Added canonical schemas `QuestionBatchWrite`, `QuestionBatchUpdate`,
  `QuestionAudioSummary`, `QuestionAudioBatchResult`, their Zod DTOs, registry
  entries, parity fixtures and traceability mappings.
- Added `PUT /activities/activity/questions`,
  `GET /activities/activity/questions/audio-summary`,
  `POST /activities/activity/questions/generate-missing-audio`, and
  `POST /activities/activity/questions/approve-audio`.
- Regenerated `docs/contracts/generated/openapi.bundle.yaml` and
  `src/contracts/generated/api-types.ts`.

### Backend

- `batchUpdateQuestions` applies all edits atomically after full validation
  (duplicates, membership, final position uniqueness) under the existing scenario
  lock and `If-Match` check.
- `resolveAudioAssociationForText` invalidates draft audio when question text
  changes and rejects stale associations by comparing `sourceDigest`.
- `generateMissingQuestionAudio` processes only questions with no association,
  one transaction per question, with per-question outcomes, partial success,
  stale-ETag stop, and idempotent per-question intents.
- `approveQuestionBankAudio` approves only ready, unreviewed question audio in the
  active bank through `reviewAsset`.
- `getQuestionAudioSummary` reports whole-bank audio status counts.
- `asset-dto.ts` breaks the previous service import cycle so approval can reuse the
  existing review service through a static import.

### Frontend

- `ScenarioActivityTab` header now owns Save Draft, Generate All TTS and Approve All
  Audio; individual Save Draft is gone and Generate TTS is replaced by Regenerate
  only for questions that already have audio.
- Dirty baseline/count, per-row unsaved badge, discard action, guarded Add/Remove,
  disabled audio operations and publication while dirty, tab-leave confirmation
  and unload warning.
- Whole-bank counts, operation progress text, per-operation result summary, bulk
  approval confirmation with candidate count, and authorized audio preview URLs.
- `ScenarioDetail` no longer keys the activity tab by ETag; parent tracks dirty
  state and guards publish/availability and tab navigation.

## Key decisions

- Batch writes intentionally omit `audioAssetId`; the server derives association
  preservation/invalidation. This prevents stale or malicious audio references.
- Bulk generation is server-orchestrated in a single request, but each question
  commits independently; no long transaction spans external TTS work.
- Approval reuses asset-level review semantics instead of mutating review fields
  directly, preserving audit and ETag behavior.
- Audio previews call the existing authorized asset access endpoint; no new player
  or storage architecture.

## Verification evidence

| Check | Result |
|---|---|
| `bun run typecheck` | PASS |
| `bun run contracts:check` | PASS — schemas 160, paths 94, operations 115 |
| `bun run contracts:fixtures` | PASS — 73 fixtures |
| `bun run contracts:parity` | PASS — 376 cases |
| `bun run contracts:lint` | PASS |
| `bun test tests/learning-content/activities-assets-api.test.ts` | PASS — 3 tests, 117 assertions |

The new integration test covers the synthetic 20-question bank: 12 missing, 5
awaiting approval, 3 approved; exactly 12 assets generated, existing associations
preserved, repeat generation produces none, 17 approvals applied, repeat approval
is a no-op, atomic batch save, reference-only edit preserving audio, text edit
clearing audio, stale `If-Match` rejection, duplicate/foreign key rejection,
position collision rejection, regeneration creating a new unreviewed asset while
the old asset remains, and Student rejection.

## Remaining gates

- Browser-level visual verification was not performed in this run.
- Production build was not executed in this run.
- Reviewer/approval identity is stored as today; this feature does not claim that
  recorded approval implies software listened to or academically validated audio.
