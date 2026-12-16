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

A fresh dataset resolves one current UTC timestamp anchor. Tests can supply `SEED_DATASET_ANCHOR` explicitly. Existing fixture account and practice timestamps recover the original anchor; conflicting recovered values or overrides fail rather than rewriting history. No new metadata table is introduced. Account creation offsets precede the 90-day practice window and vary by account. Fresh fixture content and configuration availability precede practice; immutable existing versions are not rewritten.

The schedule targets 300 sessions, 100 per activity, within the preceding 90 days. Original logical targets remain 70 completed/scored, 8 pending, 8 failed, 5 withheld, 5 cancelled and 4 in progress per activity. All sessions carry synthetic ownership and stable creation keys. The primary Student remains free to start practice; active fixtures have distinct eligible owners.

The F01–F07 remediation explicitly authorizes generated local synthetic Student PCM/WAV evidence, separate from learning TTS. Catch the Point uses the categorized selector, exactly five distinct questions, supported Boolean/audio answers and five accepted answers before finalization. Temporary audio exists during fixture construction and is cleaned afterward. Language Boost uses existing provisional synthetic scoring for valid generated mock metrics, including pass, below-threshold, retry, exhaustion and technical-failure examples. These are not participant recordings or Azure assessments.

Conversation uses the deterministic six-dimension scorer with varied ratings. Language Boost can receive supported provisional synthetic scores. Catch the Point retains mixed-modality withholding: its original 70 scored plus five withheld targets yield zero scored and 75 withheld results. B06 owner approval of this revised distribution remains open. No global scoring policy or primary question bank is changed. See [remediation decisions and execution status](remediation.md).

AI usage rows are labeled local synthetic examples with mock provider metadata, no request IDs, billable usage or running work. No SMTP, Gemini or Azure request is issued. No active auth session, verification secret, OAuth token, realtime ticket or temporary Student evidence reference is created.

## Repeated execution and repair

`make db-seed-full` is non-destructive and uses fixture identity keys, source content checks and deterministic object keys. Existing user-created content/results and conflicting fixture accounts are preserved. Missing fixture storage objects can be repaired only when the database row and expected checksum identify the object as a seed-owned dummy. Reset does not purge Garage or remove Docker volumes. It drops only the managed database schemas after explicit confirmation and successful full preflight.

## Verification status

The original implementation and verification evidence remain in [post-execution.md](post-execution.md). Current F01–F07 decisions and actual execution evidence belong in [remediation.md](remediation.md). Planned checks are not passing evidence. All destructive QA operations require isolated local targets; the owner's primary database is excluded.
