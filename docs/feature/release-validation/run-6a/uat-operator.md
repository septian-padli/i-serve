# Run 6B UAT Operator Handoff

> Status: `PREPARATION_ONLY_NO_PARTICIPANT_UAT` | Run 6A generated offline.
> Run 6B prerequisites are compiled by M0 at `docs/feature/release-validation/run-6a/run-6b-prerequisites.md`; this document is the H4 source input.

## Mandatory prerequisites before any live UAT

| ID | Owner | Status | Acceptance IDs | Title | Activation condition |
| --- | --- | --- | --- | --- | --- |
| UAT-RS-01 | Researcher | OPEN | P24-A06, P24-A10, P24-A12, P24-A13, P24-A18 | Persetujuan rubric dan formula penilaian | Researcher menandatangani versi rubric, kunci jawaban kanonik, dan formula agregasi untuk Unit 2 dan Unit 5. |
| UAT-RS-02 | Researcher | OPEN | P24-A10, P24-A12, P24-A18 | Persetujuan kunci Boolean, aturan 2 kata, dan item Language Boost | Researcher menyetujui normalisasi kunci, daftar teks referensi, dan aturan pengucapan. |
| UAT-RS-03 | Researcher | OPEN | P24-A07, P24-A11, P24-A18 | Persetujuan pemetaan eligibilitas kontekstual P12 | Researcher menyetujui sourceKey -> outcomeKey/fact mapping serta semantik resolutions alternatif dan manual_finish. |
| UAT-RS-04 | Researcher + Ethics/Privacy owner | BLOCKED_EXTERNAL_DECISION | P24-A01, P24-A02, P24-A06, P24-A13, P24-A15, P24-A18, P24-A19 | Persetujuan privasi, rekaman suara, dan consent peserta | Persetujuan tertulis untuk consent, retensi/evakuasi data, dan batas pemrosesan suara. |
| UAT-RS-05 | Researcher | OPEN | P24-A15, P24-A18 | Persetujuan kalibrasi manusia dan toleransi penyedia | Researcher mengisi label manusia dan toleransi yang disetujui. |
| UAT-RS-06 | Technical Operator + Project Lead | OPEN | P24-A01, P24-A02, P24-A03, P24-A04, P24-A09, P24-A14, P24-A17, P24-A19 | Lingkungan UAT, perangkat, anggaran, dan penyedia AI | Operator menerbitkan environment readiness, akun sintetis, device matrix, dan batas anggaran. |
| UAT-RS-07 | Technical Operator + Researcher | OPEN | P24-A09, P24-A18, P24-A19 | Rollback, monitoring, dan stop conditions | Operator menetapkan prosedur rollback, monitoring, kriteria penghentian, dan jalur eskalasi defect. |
| UAT-RS-08 | Lecturer + Researcher | PARTIALLY_VERIFIED_OFFLINE | P24-A05, P24-A18, P24-A19, P24-A20 | Kesiapan konten akademik Unit 2 dan Unit 5 | Researcher mengonfirmasi kesetaraan konten terbit dengan dokumen sumber. |
| UAT-RS-09 | Technical Operator | OPEN | P24-A08, P24-A15, P24-A16, P24-A17, P24-A19 | Matriks perangkat, browser, dan kuota uji | Operator menerbitkan daftar perangkat dan browser yang disetujui beserta jadwal uji. |

## Stop conditions

- Akun peserta nyata atau data pribadi terdeteksi sebelum persetujuan privasi O-12.
- Penyedia AI nyata dipanggil tanpa batas anggaran dan persetujuan yang ditetapkan.
- Rekaman suara atau transkrip tersimpan permanen melanggar batas privasi.
- Penilaian menghasilkan skor akademik padahal rubric/formula belum disetujui.
- Penilaian duplikat, kebocoran lintas akun, atau eskalasi peran Student ke Lecturer.

## Physical-device and browser checklist (mobile + desktop; Run 6B only)

P24-A17: prepared checklist matrix only; no physical device, browser, accessibility or responsive validation was executed offline. Every row stays `PREPARED_NOT_EXECUTED` until Run 6B fills the blank fields after UAT-RS-06 and UAT-RS-09.

| ID | Form factor | OS / version (blank) | Browser / version (blank) | Viewport & zoom | Locale | Scenario / check | Evidence file (blank) | Result (blank) | Status | Owner |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| DEV-M01 | Mobile | | | 320px, 200% zoom | ID | UAT-ST-05 mic denial, recovery and interruption | | | PREPARED_NOT_EXECUTED | Technical Operator |
| DEV-M02 | Mobile | | | 320px, 200% zoom | ID / EN | UAT-ST-11 bilingual UI and English exercise content | | | PREPARED_NOT_EXECUTED | Technical Operator |
| DEV-M03 | Mobile | | | Standard mobile viewport | ID | UAT-ST-03 Meet the Guest normal completion | | | PREPARED_NOT_EXECUTED | Technical Operator |
| DEV-D01 | Desktop | | | Standard desktop viewport | ID | UAT-ST-06 conversation reconnect and timeout | | | PREPARED_NOT_EXECUTED | Technical Operator |
| DEV-D02 | Desktop | | | Standard desktop viewport, 200% zoom | ID / EN | UAT-LC-04 monitoring and authorized result inspection | | | PREPARED_NOT_EXECUTED | Technical Operator |
| DEV-D03 | Desktop | | | Standard desktop viewport | ID | UAT-LC-06 research export authorization and privacy boundaries | | | PREPARED_NOT_EXECUTED | Technical Operator |

> Fill only in Run 6B after UAT-RS-06 and UAT-RS-09 are approved; Run 6A executed no physical device or browser checks.

## Environment, accounts and devices

- Synthetic accounts only; public self-registration never grants Lecturer access.
- Provision Lecturer accounts through approved operator process; never use real participant identity or credentials.
- Run 6B environment, approved device/browser matrix, provider quota and budget remain OPEN (UAT-RS-06, UAT-RS-09).
- Voice recording persistence and transcript persistence remain disabled pending O-12 approval (`docs/REQUIREMENTS.md` §8 and BR-006; UAT-RS-04).
- No Docker, database, external network, provider call or browser was used in Run 6A.

## Versioned environment and release-candidate record (blank until Run 6B)

| Field | Value | Owner | Status |
| --- | --- | --- | --- |
| Build / release candidate ID | | Technical Operator | OPEN |
| Environment identity and version | | Technical Operator | OPEN |
| Synthetic account inventory | | Technical Operator | OPEN |
| Approved physical device / browser matrix | | Technical Operator | OPEN |

## Defect triage and rollback

- Release-blocking: Eskalasi peran atau otorisasi lintas akun; Penyimpanan rekaman/transkrip tanpa izin; Skor rekaan atau kunci jawaban bocor ke klien; Penilaian duplikat atau kehilangan sesi terminal; Pelanggaran stop condition dari daftar researcher-prerequisites.json.
- Logged non-blocking: Ketidaknyamanan UI minor tanpa dampak pada hasil atau privasi; Keterbatasan perangkat yang terdokumentasi pada matriks P19.
- Escalation: Catat ID skenario, langkah, bukti tanpa data pribadi, lalu eskalasi ke Technical Operator untuk bug teknis atau Researcher untuk keputusan akademik.
- Rollback: no Run 6A schema or runtime change; revert this documentation-only commit if required. Run 6B rollback follows `docs/feature/conversation/run-3/migration-rollback.md` and `docs/DEPLOYMENT.md`.

## Incident register template (P24-A18; blank until Run 6B)

| Incident ID | Scenario / Journey ID | Severity | Summary & reproduction steps | Sanitized evidence ref | Decision owner | Status | Fix ref | Retest result | Retested by / date |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| INC-001 | | | | | | OPEN | | | |
| INC-002 | | | | | | OPEN | | | |

### Incident report detail (blank until Run 6B)

| Field | Value |
| --- | --- |
| Incident ID / Scenario ID | |
| Severity (release-blocking / non-blocking logged) | |
| Reproduction steps and sanitized evidence | |
| Decision owner (Technical Operator / Researcher) | |
| Fix reference and retest result | |

### Retest procedure

1. Log the incident in the register above with scenario/journey ID, severity, sanitized evidence and decision owner; never attach raw audio, transcript or participant identity.
2. Release-blocking defects stop UAT immediately and escalate to Technical Operator (technical) or Researcher (academic/privacy); non-blocking defects are logged and may continue with explicit note.
3. Apply the approved fix in the Run 6B environment; record the fix reference and increment the incident retest attempt counter.
4. Re-run the affected scenario and any linked journeys from the original preconditions using the same synthetic test data; capture blank result fields (Actual, Evidence, Outcome, Defect, Retest).
5. If the issue persists, reopen the incident as release-blocking; if resolved, record retest result and retester/date, then obtain decision-owner sign-off before resuming UAT.
6. Cross-check stop conditions and authorization boundaries after retest; no retest claim is entered during Run 6A.

## Sign-off template (P24-A19; blank until Run 6B)

| Sign-off ID | Role | Evidence reference | Decision | Signature | Date |
| --- | --- | --- | --- | --- | --- |
| SO-01 | Technical Operator (environment readiness) | | | | |
| SO-02 | Lecturer representative | | | | |
| SO-03 | Researcher (academic / privacy gates) | | | | |
| SO-04 | Student representative | | | | |

- Never fabricate participant feedback, scores, screenshots, signatures or approvals.
- Keep raw audio out of logs and exports; do not enable transcript persistence before approval.
- All acceptance rows stay `PROPOSED` until Run 6B executes against an approved environment.
