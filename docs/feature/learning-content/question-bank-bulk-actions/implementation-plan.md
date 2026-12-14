# Question Bank Bulk Actions — Implementation Plan

## Scope

Enhance the scenario-scoped Lecturer Question Bank with three centralized actions
(Generate All TTS, Approve All Audio, Save Draft), conditional row actions, dirty
tracking, atomic batch saving, missing-only audio generation, bulk approval, safe
regeneration, and draft audio invalidation when question text changes.

Out of scope: real Gemini TTS, provider architecture, assessment policy, Catch the
Point selection, Vocab Focus bulk actions, cross-scenario operations, automatic
publication, and database schema changes.

## Contract changes

| Contract | Purpose |
|---|---|
| `QuestionBatchWrite` | `{ updates: [{ questionKey, questionText, referenceAnswer, expectedPoints, eligible, position }] }` |
| `QuestionBatchUpdate` | `{ items: Question[] }` authoritative result |
| `QuestionAudioSummary` | Entire-bank counts: total, not generated, awaiting approval, approved, needs attention |
| `QuestionAudioBatchResult` | Per-question `generated / approved / skipped / failed` outcomes plus summary |

New operations: `saveQuestionBatch` (`PUT .../questions`),
`getQuestionAudioSummary` (`GET .../questions/audio-summary`),
`generateMissingQuestionAudio` (`POST .../questions/generate-missing-audio`),
`approveQuestionBankAudio` (`POST .../questions/approve-audio`).

## Backend design

- **Save Draft** validates the whole payload before any write: duplicate keys are
  rejected, every key must belong to the active draft, and final positions must be
  unique. All updates run in one transaction after the scenario row lock and
  `If-Match` verification. Returning a domain failure after writes is avoided, so
  a `{ ok: false }` result cannot commit partial work.
- **Audio invalidation** is derived server-side, never trusted from the client:
  question text changes clear `audioAssetId`; unchanged text preserves the current
  association only while the asset `sourceDigest` still matches the text. Batch
  writes do not accept `audioAssetId` at all.
- **Generate All TTS** selects missing associations once, then processes each
  question in its own transaction that rechecks `audioAssetId IS NULL` under the
  scenario lock. Existing associations are never replaced. Failures are reported
  per question; successful assets stay committed. A stale `If-Match` stops further
  processing. The client `Idempotency-Key` scopes each per-question TTS intent.
- **Approve All Audio** filters only ready, unreviewed `activity_question_audio`
  assets associated with the active bank and reuses `reviewAsset`, preserving
  `reviewedAt`, `reviewedBy`, asset ETags and audit behavior.
- **Regeneration** remains the existing single-question endpoint: a new asset is
  created with a new operation identity, the association is replaced only after
  successful generation, and the previous asset is never deleted.

## Frontend design

- Stable activity-tab component identity (no ETag React key). Server data syncs
  into local editable state only when no unsaved edits exist.
- Editable rows are compared against a saved baseline to derive a dirty set;
  Save Draft sends only changed questions.
- Header actions live in the Question Bank section header. Row actions follow the
  matrix: no audio → Remove; awaiting approval → Regenerate, Approve, Remove;
  approved or recoverable invalid state → Regenerate, Remove.
- Generate/Approve/Regenerate/Approve Audio and publication are disabled while
  edits are unsaved; Add and Remove are also guarded. Leaving the tab asks for
  confirmation, and reload/close triggers the browser unload warning.
- Audio previews use the authorized asset access URL instead of mock content.
- Counts come from the whole-bank summary endpoint, not the visible page.

## Verification

- `bun run typecheck`
- `bun run lint`
- `bun run contracts:verify`
- `bun test --timeout 60000 tests/learning-content`
- Production build and browser verification where practical.
