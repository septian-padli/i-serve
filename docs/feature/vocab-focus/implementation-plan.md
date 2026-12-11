# M05 Vocab Focus & Pronunciation Practice — Implementation Plan

> Version: 1.0 | Baseline: 2026-12-11 | Branch: `feature/vocab-focus` | Codename: `i-serve`

## Objective

Implement the complete M05 Vocab Focus & Pronunciation Practice vertical slice across contracts/DTOs, backend session lifecycle and immediate Azure speech scoring, pg-boss `assess-vocab` aggregation + feedback worker, `m05Client`, and `vocab-focus-practice.tsx` UI, replacing all prototype state with real API-backed execution while keeping unapproved academic rules (`O-03`, `O-06`, `O-11`) explicitly fail-closed or mock-pinned.

## Planned Architecture

1. **Canonical DTOs & Parity:** Add `src/contracts/dto/vocab.ts` (`vocabSlotSchema`, `vocabProgressSchema`, `vocabSessionSchema`), export `VocabAttempt` from `src/contracts/dto/assessment.ts`, register all four schemas in `src/contracts/dto/registry.ts` + `index.ts`, and add `scripts/contracts/lib/vocab-parity-cases.ts`.
2. **Speech Adapter & Domain Lifecycle:** Extend `SpeechSegmentInput` (`referenceText`, `assessmentMode`) and `MockAzureSpeechAdapter` (`enqueueScores`, shared test hook); create `src/features/vocab-focus/vocab-lifecycle.ts` (`createVocabSession`, `loadVocabSessionDetail`, `authorizeReferenceAudioPlayback`, `submitVocabAttempt`, `getVocabAttempt`, `lookupVocabAttempt`, `finishVocabSession`) preserving `technical_failed` and `insufficient` attempts without consuming academic retries and storing zero permanent student audio files (`VOC-19`).
3. **API Routes & Result Projection:** Wire `vocab_focus` in `POST /api/v1/sessions`, `GET /api/v1/sessions/{sessionSlug}`, `POST /api/v1/sessions/{sessionSlug}/finish`, and `result-projection.ts` (`vocabItems` + `vocab_attempt` speech metrics); add the 4 new `/vocab-focus/items/[position]/{audio,attempts,attempts/[submissionNo],attempts/lookup}` endpoints.
4. **Worker & UI:** Add `ASSESS_VOCAB_QUEUE` + `src/worker/handlers/assess-vocab.ts` computing deterministic arithmetic mean across resolved item scores (with `cefrLevel = null` and `weightedMean = null` per `AI_ARCHITECTURE.md §5.2`); build `src/features/vocab-focus/api-client.ts` and rewrite `src/features/student/vocab-focus-practice.tsx`.
5. **Verification:** Integration & worker E2E tests under `tests/vocab-focus/`, contract parity checks, student SSR guard tests, `typecheck`, `lint`, `build`, Prettier, and full regression check across existing suites.
