# P19 Physical Device Manual Checklist (NOT_RUN)

Status: **NOT_RUN**. No physical iPhone, iPad or Android device was connected or tested. Do not cite this document as validation evidence; complete the steps below on real hardware and record actual observations before marking P19 physically verified.

## Prerequisites

- Run the application against the approved staging or managed E2E environment (`bun run test:auto -- --plan` / `bun run test:env:status t1` for managed slots), with `AI_*_MODE=mock` and synthetic fixtures only.
- Do not use real student voices or real participant data. Use a labeled synthetic fixture clip and controlled test accounts.
- Record device model, OS version, browser version, network type and time for each row.

## iPhone / Safari (iOS)

| # | Reproducible step | Expected result | Status |
|---|---|---|---|
| 1 | Open a published activity with an audio question in Safari; tap Play. | Player shows loading state, then plays the synthetic clip with visible progress and duration. | NOT_RUN |
| 2 | Scrub the seek bar with a finger; tap Pause, then Play again. | Seek lands within the tapped region; playback resumes from that position. | NOT_RUN |
| 3 | Lock the screen or switch to another app during playback, then return. | Playback stops or pauses cleanly; returning does not produce a stuck spinner or duplicate audio. | NOT_RUN |
| 4 | Toggle Silent Switch / volume buttons during playback. | Audio routing and volume follow OS controls; no crash or silent failure misreported as decode error. | NOT_RUN |
| 5 | Connect and disconnect Bluetooth headphones mid-playback. | Audio route switches without crashing; controls remain responsive. | NOT_RUN |
| 6 | Trigger a failed signed URL or corrupted fixture clip. | Player shows localized MediaError message (`Kesalahan Jaringan` / `Kesalahan Dekode` / `Sumber Tidak Didukung`) and recovers when a valid source is retried. | NOT_RUN |
| 7 | Rotate portrait ↔ landscape and scroll the audio row inside a DataTable. | No horizontal overflow; controls remain tappable. | NOT_RUN |
| 8 | Revoke/expire the signed URL while the page is open, then start a new question. | Client rejects cached expired URL, re-signs and plays without a stale token. | NOT_RUN |

## Android / Chrome

| # | Reproducible step | Expected result | Status |
|---|---|---|---|
| 1 | Open a published activity with an audio question in Chrome; tap Play. | Player loads and plays the synthetic clip with visible progress and duration. | NOT_RUN |
| 2 | Pull down notification shade or switch apps mid-playback. | Playback pauses or stops cleanly; no duplicate audio on return. | NOT_RUN |
| 3 | Change volume or switch speaker/Bluetooth output mid-playback. | Output follows OS route; no MediaError misclassification. | NOT_RUN |
| 4 | Trigger a failed signed URL or corrupted fixture clip. | Localized MediaError message appears and valid retry recovers. | NOT_RUN |
| 5 | Rotate portrait ↔ landscape and scroll DataTable audio rows. | No horizontal overflow; controls remain tappable. | NOT_RUN |
| 6 | Use Chrome DevTools remote debugging to confirm range requests (`206 Partial Content`, `cache-control: no-store`) and absence of signed query tokens in console logs. | Range requests present; no credentials or signed URLs leaked to console. | NOT_RUN |

## Recording results

Append a dated evidence file under `docs/feature/operational-readiness/run-5/` with device/OS/browser versions, observed pass/fail per step, and screenshots or logs only if they contain no real participant audio or credentials.
