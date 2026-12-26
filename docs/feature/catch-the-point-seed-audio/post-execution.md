# Catch the Point seed audio — post-execution

## Delivered

- 80 WAV files (about 20 MB, 2.3–10.0 s each), manifest and transcripts in `scripts/database/fixtures/audio/catch-the-point/`; model `gemini-3.8-flash-lite-tts`, voice `Kore`.
- `generate-staging-audio.ts` (resumable generator) and `seed-staging-audio.ts` (attach, review mark, publish).
- `staging:init` runs the seeder. An initialized database uses `bun scripts/database/seed-staging-audio.ts --confirm-fingerprint <24hex>`.
- Decision record `ADR-121`.

## Verification

- `tests/database/staging-content.test.ts` and `staging-init.test.ts`: 48 passed against a temporary PostgreSQL 18.3 database. Covers an edited bank being left alone, three banks published with 60 reviewed assets, five-question selection, and a second run changing nothing. Storage is an in-memory double.
- Type check, lint (no errors) and format check passed.
- All files are non-silent and have distinct digests.

## Not verified / open

- Pronunciation and wording: the project owner must listen before commit.
- Upload to real Garage storage and the run on staging.
- A full Student session. Catch the Point requires a finished Meet the Guest on the same scenario first.

Language Boost was added to the same seeder afterwards (`ADR-121`, clause 4).

## Language Boost

- 80 files (about 8 MB, 0.6-7.4 s) in `scripts/database/fixtures/audio/language-boost/`: 18 from `gemini-3.8-flash-lite-tts`, 62 from `gemini-3.8-flash-tts`, all voice `Kore`.
- Unit 2 has 30 references and Unit 5 has 53, including sentences.
- All database tests passed against a temporary PostgreSQL 18.3 database. Pronunciation is still unheard.
