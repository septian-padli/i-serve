# Run 6A — P24 UAT Preparation Plan

> Status: `PREPARATION_ONLY_NO_PARTICIPANT_UAT` | Branch: `validation-r6-uat` | Worktree: `Run6A-UAT`
> Strict offline: no external network, real UAT, real participant data, provider calls, Docker, database or browser.
> Prepared documents and scenarios are `PROPOSED`; journeys are `NOT_RUN_OFFLINE`; Run 6B prerequisites remain `OPEN` / `BLOCKED_EXTERNAL_DECISION`.

## 1. Purpose, scope and boundaries

- Prepare the complete synthetic-only UAT package for P24 (UAT preparation) ahead of Run 6B.
- Cover A01-A20 with a single traceable acceptance matrix, participant-facing scripts in Indonesian, operator handoff, and researcher approval gates.
- No academic rubric, threshold, score, participant feedback, signature, or approval is invented or simulated.
- Voice recording persistence and transcript persistence remain disabled; no real participant processing before approval.
- Run 6B executes this package only after M0 compiles `docs/feature/release-validation/run-6b/uat/run-6b-prerequisites.md` and all blocking gates clear.

## 2. Source hierarchy and authoritative references

| Area | Reference |
| --- | --- |
| Product behavior and acceptance | `docs/REQUIREMENTS.md`, `docs/sitemap.yaml` |
| UI/UX and bilingual presentation | `docs/DESIGN.md` |
| Stack, privacy and deployment | `docs/ARCHITECTURE.md`, `docs/PRIVACY.md`, `docs/DEPLOYMENT.md` |
| Academic reconciliation and source gaps | `ADR-043`, `docs/academic/`, `docs/feature/conversation/run-3/academic-decisions.md` |
| Prior offline engineering evidence | `docs/feature/conversation/run-2-1/acceptance.md`, `docs/feature/conversation/run-3/acceptance.md`, `docs/feature/conversation/run-3/report.md` |
| Testing policy | `docs/TEST_STRATEGY.md` §9.1 |

## 3. A01-A20 acceptance matrix

| ID | Area | Requirement | Acceptance criteria | Evidence | Audience | Status | Owner |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P24-A01 | UAT plan and scope | Package name, scope, open gates, and explicit distinction from Run 6B execution | uat-plan.md states synthetic-only preparation, A01-A20 matrix, no participant data, and Run 6B handoff | docs/feature/release-validation/run-6a/uat-plan.md; uat-acceptance-matrix.csv | ISOLATION | PROPOSED | H4 / Technical Operator |
| P24-A02 | Shared environment and offline validator | Shared UAT prerequisites and deterministic offline package validation | scripts/validation/uat/validate-package.ts exits 0 on coherent package and non-zero on any structural defect | validate-package.ts; tests/validation/uat/validate-package.test.ts; render.test.ts | ISOLATION | PROPOSED | H4 / M0 |
| P24-A03 | Student auth and RBAC | Synthetic Student registration, verification, login, logout, password recovery, and non-escalation | Student cannot obtain Lecturer access via public registration or password recovery | UAT-ST-01; uat-student.md | STUDENT | PROPOSED | Technical Operator |
| P24-A04 | Student and Lecturer access | Role boundaries and authenticated access to /app and /admin | Student denied /admin; Lecturer accesses /admin; account status enforced server-side | UAT-ST-01; UAT-LC-01; uat-student.md; uat-lecturer.md | MIXED | PROPOSED | Technical Operator |
| P24-A05 | Content discovery | Published Unit -> Scenario -> optional activities visibility | Draft/invalid content absent from Student catalog; published content opens with valid readiness | UAT-ST-02; uat-student.md | STUDENT | PROPOSED | Lecturer / Researcher |
| P24-A06 | Meet the Guest normal completion | Briefing, microphone readiness, live conversation, objective lifecycle, and post-session assessment | Terminal outcome recorded once; withheld/pending stays non-scored when approvals are open | UAT-ST-03; uat-student.md | STUDENT | PROPOSED | Researcher / Technical Operator |
| P24-A07 | Meet the Guest alternative resolution | Eligible alternative resolution and manual finish semantics | Eligible resolutions recorded once; cancelled session does not unlock downstream activity | UAT-ST-04; uat-student.md | STUDENT | PROPOSED | Researcher |
| P24-A08 | Microphone and audio interruption | Permission denial, recovery, and barge-in handling | Denied permission gives recovery guidance; no fabricated score from failed audio | UAT-ST-05; uat-student.md | STUDENT | PROPOSED | Technical Operator / Researcher |
| P24-A09 | Reconnect and timeout | Session reconnect, inactivity/duration timeout, and pending assessment recovery | Reconnect restores state without duplicate progress; timeout terminates once without fabricated score | UAT-ST-06; uat-student.md | STUDENT | PROPOSED | Technical Operator / Researcher |
| P24-A10 | Catch the Point mixed answers | Five unique eligible questions, mixed Boolean/audio answers, post-completion assessment | False correct not missing; incorrect false not speech penalty; withheld when formula unapproved | UAT-ST-07; uat-student.md | STUDENT | PROPOSED | Researcher / Technical Operator |
| P24-A11 | Contextual question eligibility | Server-side evidence-derived eligibility and explicit insufficient-candidate state | Invalidated facts excluded; client claims rejected; no partial package when fewer than five eligible | UAT-ST-08; uat-student.md | STUDENT | PROPOSED | Researcher |
| P24-A12 | Vocab Focus retry and scoring | Reference-text pronunciation, approved retry rules, independent session score | Invalid/silent audio never scored as academic zero; unrelated activity scores unchanged | UAT-ST-09; uat-student.md | STUDENT | PROPOSED | Researcher / Technical Operator |
| P24-A13 | Independent results and history | History list, per-activity detail, withheld/pending/failed/cancelled states, cross-account isolation | No combined score; own results only; version and status visible | UAT-ST-10; uat-student.md | STUDENT | PROPOSED | Researcher / Technical Operator |
| P24-A14 | Lecturer content publishing | Unit, Scenario, optional activities creation, readiness gating, and publication | Only ready content publishes; draft never leaks to Student catalog | UAT-LC-01; uat-lecturer.md | LECTURER | PROPOSED | Lecturer / Technical Operator |
| P24-A15 | Progress, statistics, and user management | Scenario/Unit/Activity statistics, Student detail, suspend/activate without role escalation | Authorized data only; suspension enforced server-side; no Student -> Lecturer escalation | UAT-LC-04; UAT-LC-05; uat-lecturer.md | LECTURER | PROPOSED | Technical Operator / Researcher |
| P24-A16 | Bilingual UI and responsive layout | Indonesian/English UI with English exercises, 320px, 200% zoom, Dark default/Light optional | Locale switch changes UI only; no overflow at 320px/200%; appearance preference persists | UAT-ST-11; uat-student.md | STUDENT | PROPOSED | Lecturer / Technical Operator |
| P24-A17 | Academic readiness and AI config sealing | Readiness index, synthetic/real config isolation, version binding, question/vocab/asset management | Real content fails closed without valid config; sealed version immutable after publication | UAT-LC-02; UAT-LC-03; UAT-LC-04; uat-lecturer.md | LECTURER | PROPOSED | Researcher / Lecturer / Technical Operator |
| P24-A18 | Researcher academic approvals | Rubric, Boolean keys, vocab policy, P12 mapping, calibration, privacy/consent, and source provenance | All OPEN/BLOCKED academic and privacy gates recorded with owner and activation condition | UAT-RS-01..UAT-RS-05, UAT-RS-08; uat-researcher.md | ISOLATION | PROPOSED | Researcher / Ethics owner |
| P24-A19 | Run 6B operational prerequisites | Accounts, environment, devices, budget, rollback, monitoring, and stop conditions | Operator handoff document lists every prerequisite, owner, and stop condition before live UAT | UAT-RS-04, UAT-RS-06, UAT-RS-07, UAT-RS-09; uat-operator.md | ISOLATION | PROPOSED | Technical Operator / Project Lead |
| P24-A20 | Delivery and Run 6B handoff | Compile final Run 6B prerequisites from uat-plan.md without claiming execution or approval | M0 compiles run-6b-prerequisites.md; Run 6A labels all results PROPOSED/NOT_RUN_OFFLINE | uat-plan.md; run-6b-prerequisites.md (M0 owned); tests/validation/uat | ISOLATION | PROPOSED | M0 / H4 |

Coverage: 20/20 (P24-A01..P24-A20); all rows are `PROPOSED`.

## 4. Participant-facing scripts (Bahasa Indonesia; English exercises)

- Student: `uat-student.md` (11 scenarios, UAT-ST-01..UAT-ST-11).
- Lecturer: `uat-lecturer.md` (5 scenarios, UAT-LC-01..UAT-LC-05).
- Machine-readable execution sheet: `uat-scenarios.csv` (16 participant-facing rows, result columns blank).
- UI copy is Indonesian or English per active locale; exercise content stays English.

| ID | Audiens | Peran | P24 / Roadmap | Tujuan | Status |
| --- | --- | --- | --- | --- | --- |
| UAT-ST-01 | Student | Student (Mahasiswa) | P24-A03, P24-A04 / P01, P18 | Verifikasi undangan akun sintetis, verifikasi email, login, logout, dan pemulihan kata sandi tanpa eskalasi peran. | PROPOSED |
| UAT-ST-02 | Student | Student (Mahasiswa) | P24-A05 / P02, P08, P16 | Verifikasi penemuan unit, materi, skenario, dan aktivitas yang dipublikasikan serta tersedia. | PROPOSED |
| UAT-ST-03 | Student | Student (Mahasiswa) | P24-A06 / P01, P03, P09 | Verifikasi penyelesaian normal Meet the Guest dari briefing hingga penilaian pasca-sesi. | PROPOSED |
| UAT-ST-04 | Student | Student (Mahasiswa) | P24-A07 / P01, P03, P12 | Verifikasi resolusi alternatif yang sah dan penyelesaian manual Meet the Guest serta dampaknya pada eligibilitas kontekstual. | PROPOSED |
| UAT-ST-05 | Student | Student (Mahasiswa) | P24-A08 / P09, P13, P19 | Verifikasi penolakan mikrofon, pemulihan izin, dan interupsi audio tanpa menghasilkan hasil akademik palsu. | PROPOSED |
| UAT-ST-06 | Student | Student (Mahasiswa) | P24-A09 / P13, P14 | Verifikasi reconnect, timeout, dan pemulihan sesi percakapan yang terputus. | PROPOSED |
| UAT-ST-07 | Student | Student (Mahasiswa) | P24-A10 / P04, P09, P16 | Verifikasi perjalanan jawaban campuran Catch the Point, penilaian setelah lima jawaban, dan pemisahan jawaban Boolean dari bukti bicara. | PROPOSED |
| UAT-ST-08 | Student | Student (Mahasiswa) | P24-A11 / P01, P12 | Verifikasi eligibilitas kontekstual berbasis bukti percakapan dan penanganan kekurangan pertanyaan eligible. | PROPOSED |
| UAT-ST-09 | Student | Student (Mahasiswa) | P24-A12 / P05, P09, P16 | Verifikasi percobaan item Language Boost, retry di bawah ambang, dan penanganan hasil sesi. | PROPOSED |
| UAT-ST-10 | Student | Student (Mahasiswa) | P24-A13 / P03, P04, P05, P16 | Verifikasi riwayat hasil, detail per aktivitas, status ditahan, dan isolasi antar akun Student. | PROPOSED |
| UAT-ST-11 | Student | Student (Mahasiswa) | P24-A16 / P21, P22 | Verifikasi konsistensi UI Bahasa Indonesia dan English, konten latihan tetap English, serta keterbacaan pada 320px dan 200% zoom. | PROPOSED |

| ID | Audiens | Peran | P24 / Roadmap | Tujuan | Status |
| --- | --- | --- | --- | --- | --- |
| UAT-LC-01 | Lecturer | Lecturer (Dosen) | P24-A04 / P01, P16 | Verifikasi login, akses /admin, pembuatan dan penerbitan Unit, Skenario, serta aktivitas dengan kontrol konten siap/draft/invalid. | PROPOSED |
| UAT-LC-02 | Lecturer | Lecturer (Dosen) | P24-A14 / P07, P08, P16 | Verifikasi kebijakan kesiapan akademik, penolakan konten real dengan konfigurasi synthetic, dan penyegelan konfigurasi versi persis satu kali. | PROPOSED |
| UAT-LC-03 | Lecturer | Lecturer (Dosen) | P24-A15 / P10, P11, P16 | Verifikasi pengelolaan bank soal Catch the Point, kunci jawaban, pool teks Language Boost, dan unggahan aset audio/gambar. | PROPOSED |
| UAT-LC-04 | Lecturer | Lecturer (Dosen) | P24-A17 / P06, P15, P16 | Verifikasi monitor aktivitas dan statistik untuk Skenario, Unit, serta detail hasil Student tanpa kebocoran lintas akun. | PROPOSED |
| UAT-LC-05 | Lecturer | Lecturer (Dosen) | P24-A17 / P10, P11, P15 | Verifikasi manajemen pengguna, penangguhan/aktivasi akun, dan penolakan akses bagi akun nonaktif. | PROPOSED |

## 5. Cross-audience offline journey matrix (J6-15..J6-20)

See `uat-journeys.md`. All six journeys are `NOT_RUN_OFFLINE`; they specify Run 6B execution order, linked scenarios, expected result and evidence to capture.

## 6. Researcher and operator prerequisites

- Researcher approvals and privacy gates: `uat-researcher.md` and `uat-operator.md`.
- M0 compiles the final Run 6B prerequisite document from this plan plus `uat-operator.md` and `uat-researcher.md`.

| ID | P24 / Roadmap | Pemilik | Status | Prasyarat | Aktivasi |
| --- | --- | --- | --- | --- | --- |
| UAT-RS-01 | P24-A18 / P15 | Researcher | OPEN | Persetujuan rubric dan formula penilaian | Researcher menandatangani versi rubric, kunci jawaban kanonik, dan formula agregasi untuk Unit 2 dan Unit 5. |
| UAT-RS-02 | P24-A18 / P04, P05, P16 | Researcher | OPEN | Persetujuan kunci Boolean, aturan 2 kata, dan item Language Boost | Researcher menyetujui normalisasi kunci, daftar teks referensi, dan aturan pengucapan. |
| UAT-RS-03 | P24-A18 / P12, P16 | Researcher | OPEN | Persetujuan pemetaan eligibilitas kontekstual P12 | Researcher menyetujui sourceKey -> outcomeKey/fact mapping serta semantik resolutions alternatif dan manual_finish. |
| UAT-RS-04 | P24-A18, P24-A19 / P17, P20 | Researcher + Ethics/Privacy owner | BLOCKED_EXTERNAL_DECISION | Persetujuan privasi, rekaman suara, dan consent peserta | Persetujuan tertulis untuk consent, retensi/evakuasi data, dan batas pemrosesan suara. |
| UAT-RS-05 | P24-A18 / P15, P17 | Researcher | OPEN | Persetujuan kalibrasi manusia dan toleransi penyedia | Researcher mengisi label manusia dan toleransi yang disetujui. |
| UAT-RS-06 | P24-A19 / P19, P20 | Technical Operator + Project Lead | OPEN | Lingkungan UAT, perangkat, anggaran, dan penyedia AI | Operator menerbitkan environment readiness, akun sintetis, device matrix, dan batas anggaran. |
| UAT-RS-07 | P24-A19 / P20, P22, P23 | Technical Operator + Researcher | OPEN | Rollback, monitoring, dan stop conditions | Operator menetapkan prosedur rollback, monitoring, kriteria penghentian, dan jalur eskalasi defect. |
| UAT-RS-08 | P24-A18, P24-A19 / P15, P21, P22 | Lecturer + Researcher | PARTIALLY_VERIFIED_OFFLINE | Kesiapan konten akademik Unit 2 dan Unit 5 | Researcher mengonfirmasi kesetaraan konten terbit dengan dokumen sumber. |
| UAT-RS-09 | P24-A19 / P19, P20 | Technical Operator | OPEN | Matriks perangkat, browser, dan kuota uji | Operator menerbitkan daftar perangkat dan browser yang disetujui beserta jadwal uji. |

## 7. Privacy, safety and stop conditions

- Akun peserta nyata atau data pribadi terdeteksi sebelum persetujuan privasi O-12.
- Penyedia AI nyata dipanggil tanpa batas anggaran dan persetujuan yang ditetapkan.
- Rekaman suara atau transkrip tersimpan permanen melanggar batas privasi.
- Penilaian menghasilkan skor akademik padahal rubric/formula belum disetujui.
- Penilaian duplikat, kebocoran lintas akun, atau eskalasi peranStudent ke Lecturer.

## 8. Offline validation and regeneration

- Source of truth: `scripts/validation/uat/data/*.json`, `scripts/validation/uat/coverage.ts`, `scripts/validation/uat/journeys.ts`.
- `AI_PROVIDER_MODE=mock bun scripts/validation/uat/validate-package.ts` validates structure, A01-A20 coverage, audience isolation, synthetic markers and blank result columns.
- `AI_PROVIDER_MODE=mock bun scripts/validation/uat/generate.ts` regenerates `uat-plan.md`, `uat-acceptance-matrix.csv`, `uat-scenarios.csv`, `uat-journeys.md` and `uat-operator.md`.
- `AI_PROVIDER_MODE=mock bun test tests/validation/uat` runs offline document, coverage, journey and validator tests.

## 9. Handoff status

- Ready for M0 compilation of `docs/feature/release-validation/run-6b/uat/run-6b-prerequisites.md`.
- Not ready for live UAT until UAT-RS-01..UAT-RS-09 clear under the Run 6B operator and researcher owners.
