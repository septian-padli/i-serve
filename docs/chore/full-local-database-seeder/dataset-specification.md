# Full Local Development Dataset

## Scope and ownership

This dataset is local development and QA data only. Every generated practice, result, operational record, configuration parameter and audio asset is labeled synthetic. Academic parameter values in this document are fixture settings, not production defaults or researcher approval. Full seeding refuses non-local database/storage targets and non-mock AI modes.

## Fixture identities

The local-only account seeder creates `dosen@example.com`, `dosen2@example.com`, `dosen3@example.com` and `mahasiswa@example.com` through `mahasiswa25@example.com`. The first two Lecturers are active; the third is inactive. Students are 18 active/verified with history, four active/verified without history, one active/unverified and two inactive. The development-only password is `password123`. Existing account credentials and user-authored profile fields are not silently replaced; conflicting fixture identities are reported.

## Content and configuration

Content is preserved from the current Unit 2 (Menu Talk and Order Taking) and Unit 5 (Handling Complaint) source fixtures, including four scenarios, 80 questions, existing vocabulary pools, source keys, reference answers and simulation facts. The local path prepares and publishes the three activity types for each scenario using the existing publication readiness checks. The shared legacy content seeder continues to leave activity and vocabulary configurations in draft for its existing consumers.

Local fixture parameters use the approved limits in the task: Conversation 10 minutes and 60-second inactivity; Catch the Point five questions (2 case studies, 1 true/false, 1 completion, 1 short answer), three audio replays, 60-second spoken answer and three submissions; Language Boost five items, minimum 70, three attempts, reference audio and three replays. These values remain attached to local synthetic configuration versions.

## Dummy audio

The exact owner-supplied `public/assets/audio/tts/questions/dummy-audio.wav` bytes are validated as PCM WAV and persisted to local Garage once per question and vocabulary reference. Each reference gets a distinct deterministic asset identity and object key. The byte checksum is expected to match across assets; source digests use the individual source text/kind/voice. Metadata says `mock-tts` and identifies a dummy fixture. It does not claim that Gemini generated this audio for each text or that it matches the learning text. It does not validate pronunciation quality. The file is excluded from Docker build context and is not included in production static assets.

## Practice history and results

The dataset uses a stable timestamp anchor of `2026-12-16T12:00:00Z` and a deterministic PRNG. It creates 300 sessions over the preceding 90 days, 100 per activity. The target logical distribution per activity is 70 completed/scored, 8 pending, 8 failed, 5 withheld, 5 cancelled and 4 in progress. All sessions carry synthetic fixture ownership and deterministic creation keys.

Current runtime constraints affect the requested practice distribution. The database requires Catch the Point questions to be selected while a parent session is `created`, and its lifecycle guard requires five accepted answers before the session can finish. The answer contract has boolean and audio evidence; it has no supported text-answer form for these five slots. The task also forbids fabricating Student voice evidence. Therefore the requested completed, pending and withheld Catch the Point fixtures cannot be represented consistently by current lifecycle rules. Full-seed/reset preflight now stops before reset or practice writes and explains this conflict. This is a confirmed blocker, not a passing full seed.

Conversation results use the existing six-dimension scorer and deterministic CEFR mapping. Catch the Point and Language Boost final scoring require modality-specific Student voice evidence or policy that this task does not approve. The implementation withholds final scores instead of fabricating recordings or assessment evidence. This means the desired 70 scored results per activity is not achievable under current contracts; only Conversation can receive synthetic final scores. No production scoring policy is changed.

AI usage rows are labeled local synthetic examples with mock provider metadata, no request IDs, billable usage or running work. No SMTP, Gemini or Azure request is issued. No active auth session, verification secret, OAuth token, realtime ticket or temporary Student evidence reference is created.

## Repeated execution and repair

`make db-seed-full` is non-destructive and uses fixture identity keys, source content checks and deterministic object keys. Existing user-created content/results and conflicting fixture accounts are preserved. Missing fixture storage objects can be repaired only when the database row and expected checksum identify the object as a seed-owned dummy. Reset does not purge Garage or remove Docker volumes. It drops only the managed database schemas after explicit confirmation and successful full preflight.

## Verification status

Unit tests cover the deterministic schedule, supported Conversation scoring, environment guard and WAV validation. Database/Garage end-to-end seed, restart persistence, playback, idempotent reseed and application smoke flows require a disposable local database and Garage target; they were not run against the owner's current development data.
