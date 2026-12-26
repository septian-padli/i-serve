# Catch the Point seed audio — implementation plan

## Outcome

Staging seeding leaves the four fixture Catch the Point banks with real, reviewed audio and published. Language Boost and production seeding are excluded. Nothing is committed until the project owner has listened to the audio and approved it.

## Steps

1. Generate one WAV per fixture question with the existing Gemini TTS adapter (voice `Kore`), at most nine requests per minute, resumable.
2. Commit the files, a digest manifest and a transcript list under `scripts/database/fixtures/audio/catch-the-point/`.
3. Attach, mark reviewed and publish from `staging:init`, and from `seed-staging-audio.ts` for an initialized database.
4. Never overwrite published banks, edited questions or existing audio.
5. Cover the seeder in `tests/database/staging-content.test.ts`.

Language Boost was added to the same seeder afterwards (`ADR-121`, clause 4).
