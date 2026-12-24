# Run 6A — P24 UAT Preparation Plan

> Status: `PREPARATION_ONLY_NO_PARTICIPANT_UAT` | Branch: `validation-r6-uat` | Worktree: `Run6A-UAT`
> Strict offline: no external network, real UAT, real participant data, provider calls, Docker, database or browser.
> Prepared documents and scenarios are `PROPOSED`; journeys are `NOT_RUN_OFFLINE`; Run 6B prerequisites remain `OPEN` / `BLOCKED_EXTERNAL_DECISION`.

## 1. Purpose, scope and boundaries

- Prepare the complete synthetic-only UAT package for P24 (UAT preparation) ahead of Run 6B.
- Cover A01-A20 with a single traceable acceptance matrix, participant-facing scripts in Indonesian, operator handoff, and researcher approval gates.
- No academic rubric, threshold, score, participant feedback, signature, or approval is invented or simulated.
- Voice recording persistence and transcript persistence remain disabled; no real participant processing before approval.
- Run 6B executes this package only after M0 compiles `docs/feature/release-validation/run-6a/run-6b-prerequisites.md` and all blocking gates clear.

## 1.1 Versioned environment and release-candidate identification (A02)

| Field | Value (blank until Run 6B) | Owner | Status |
| --- | --- | --- | --- |
| Release candidate / build ID | | Technical Operator | OPEN |
| Environment identity, version and seed hash | | Technical Operator | OPEN |
| Content/config version binding | | Technical Operator | OPEN |
| Provider mode and quota ceiling | | Technical Operator | OPEN |

## 1.2 Physical-device and browser checklist (A17)

See `uat-operator.md` "Physical-device and browser checklist" (`DEV-M01..M03`, `DEV-D01..D03`) for the prepared mobile/desktop matrix with blank Run 6B device, browser and result fields; all rows are `PREPARED_NOT_EXECUTED`. Run 6A executed no physical device, browser or accessibility check.

## 1.3 Entry and exit criteria (A01)

- Entry: approved synthetic accounts, sealed RC/environment identity, UAT-RS-01..UAT-RS-09 gates owned by Researcher and Technical Operator, and confirmed privacy/consent decision (O-12); no real participant processing before approval.
- Exit: all executed scenarios recorded with sanitized evidence, release-blocking incidents resolved and retested via `uat-operator.md` (`INC-001`/`INC-002`, 6-step retest procedure), and `SO-01..SO-04` sign-off templates completed by the named owners; no approval or score is invented in Run 6A.

## 2. Source hierarchy and authoritative references

| Area | Reference |
| --- | --- |
| Product behavior and acceptance | `docs/REQUIREMENTS.md`, `docs/sitemap.yaml` |
| UI/UX and bilingual presentation | `docs/DESIGN.md` |
| Stack, privacy and deployment | `docs/ARCHITECTURE.md`, `docs/REQUIREMENTS.md` (§8 Research Data and Privacy, BR-006), `docs/DEPLOYMENT.md` |
| Academic reconciliation and source gaps | `ADR-043`, `docs/academic/`, `docs/feature/conversation/run-3/academic-decisions.md` |
| Prior offline engineering evidence | `docs/feature/conversation/run-2-1/acceptance.md`, `docs/feature/conversation/run-3/acceptance.md`, `docs/feature/conversation/run-3/report.md` |
| Testing policy | `docs/TEST_STRATEGY.md` §9.1 |

## 3. A01-A20 acceptance matrix

| ID | Area | Requirement | Acceptance criteria | Evidence | Audience | Status | Owner |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P24-A01 | UAT scope and entry criteria | UAT scope and entry criteria | uat-plan.md states synthetic-only preparation, A01-A20 matrix, scope, open gates and Run 6B handoff | uat-plan.md; uat-acceptance-matrix.csv; UAT-RS-04; UAT-RS-06 | ISOLATION | PROPOSED | H4 / Technical Operator |
| P24-A02 | Versioned environment and release-candidate identification | Versioned environment and release-candidate identification | Operator records build/version ID, environment identity and release candidate before Run 6B | uat-plan.md §1.1; uat-operator.md (Versioned environment and release-candidate record); validate-package.ts; UAT-RS-04; UAT-RS-06 | ISOLATION | PROPOSED | Technical Operator |
| P24-A03 | Artificial test account requirements | Artificial Student and Lecturer test accounts | Synthetic accounts provisioned; no real participant identity or public Lecturer escalation | uat-plan.md §1.3; uat-operator.md; UAT-ST-01; UAT-LC-01; UAT-LC-05; UAT-RS-06 | MIXED | PROPOSED | Technical Operator |
| P24-A04 | Student invitation and authentication journey | Student invitation, verification, login, logout and password recovery | Synthetic Student completes invite/verify/login/logout/recovery without role escalation | UAT-ST-01; uat-student.md; UAT-RS-06 | MIXED | PROPOSED | Technical Operator |
| P24-A05 | Learning catalog and scenario discovery | Published Unit -> Scenario -> optional activities visibility | Draft/invalid content absent from Student catalog; published content opens with valid readiness | UAT-ST-02; uat-student.md; UAT-RS-08 | STUDENT | PROPOSED | Lecturer / Researcher |
| P24-A06 | Meet the Guest normal completion | Briefing, microphone readiness, live conversation, objective lifecycle and post-session assessment | Terminal outcome recorded once; withheld/pending stays non-scored while approvals are open | UAT-ST-03; uat-student.md; UAT-RS-01; UAT-RS-04 | STUDENT | PROPOSED | Researcher / Technical Operator |
| P24-A07 | Meet the Guest alternative resolution and manual completion | Eligible alternative resolution and manual finish semantics | Eligible resolutions recorded once; cancelled session does not unlock downstream activity | UAT-ST-04; uat-student.md; UAT-RS-03 | STUDENT | PROPOSED | Researcher |
| P24-A08 | Microphone denial, recovery and interruption | Permission denial, recovery and barge-in handling | Denied permission gives recovery guidance; no fabricated score from failed audio | UAT-ST-05; uat-student.md; UAT-RS-09 | STUDENT | PROPOSED | Technical Operator / Researcher |
| P24-A09 | Conversation reconnect and timeout | Session reconnect, inactivity/duration timeout and pending assessment recovery | Reconnect restores state without duplicate progress; timeout terminates once without fabricated score | UAT-ST-06; uat-student.md; UAT-RS-06; UAT-RS-07 | STUDENT | PROPOSED | Technical Operator / Researcher |
| P24-A10 | Catch the Point mixed-answer journey | Five unique eligible questions, mixed Boolean/audio answers, post-completion assessment | False correct not missing; incorrect false not speech penalty; withheld when formula unapproved | UAT-ST-07; uat-student.md; UAT-RS-01; UAT-RS-02 | STUDENT | PROPOSED | Researcher / Technical Operator |
| P24-A11 | Contextual eligibility and insufficient-question handling subject to approved mappings | Server-side evidence-derived eligibility and explicit insufficient-candidate state | Invalidated facts excluded; client claims rejected; no partial package when fewer than five eligible | UAT-ST-08; uat-student.md; UAT-RS-03 | STUDENT | PROPOSED | Researcher |
| P24-A12 | Language Boost item attempts, retry and result handling | Reference-text pronunciation, approved retry rules, independent session score | Invalid/silent audio never scored as academic zero; unrelated activity scores unchanged | UAT-ST-09; uat-student.md; UAT-RS-01; UAT-RS-02 | STUDENT | PROPOSED | Researcher / Technical Operator |
| P24-A13 | Student results, history and withheld states | History list, per-activity detail, withheld/pending/failed/cancelled states, cross-account isolation | No combined score; own results only; version and status visible | UAT-ST-10; uat-student.md; UAT-RS-01; UAT-RS-04 | STUDENT | PROPOSED | Researcher / Technical Operator |
| P24-A14 | Lecturer monitoring and authorized result inspection | Dashboard, unit/scenario statistics, user history and authorized session result detail | Only assigned/owned records visible; cross-student or Student-role access denied; no combined scores | UAT-LC-02; UAT-LC-03; UAT-LC-04; uat-lecturer.md; UAT-RS-06 | LECTURER | PROPOSED | Lecturer / Technical Operator |
| P24-A15 | Research export authorization and privacy boundaries | Export authorization, de-identification, voice/transcript prohibition and stop conditions | Unauthorized export denied; no voice recording or transcript persistence; privacy gate stays OPEN | UAT-LC-06; UAT-RS-04; UAT-RS-05; UAT-RS-09; uat-researcher.md; uat-operator.md | LECTURER | PROPOSED | Researcher / Ethics-Privacy owner |
| P24-A16 | Indonesian and English UX | Bilingual UI consistency with English exercise content | Locale switch updates UI labels/messages; reference text and questions stay English at 320px and 200% zoom | UAT-ST-11; uat-student.md; UAT-RS-09 | STUDENT | PROPOSED | Technical Operator |
| P24-A17 | Mobile and desktop physical-device checklist | Prepared physical-device and browser checklist (not executed offline) | Device/browser matrix (DEV-M01..M03, DEV-D01..D03) recorded PREPARED_NOT_EXECUTED; no claimed device validation | uat-operator.md (Physical-device and browser checklist, DEV-M01..M03 and DEV-D01..D03, blank until Run 6B); uat-plan.md §1.2; UAT-RS-06; UAT-RS-09 | ISOLATION | PROPOSED | Technical Operator |
| P24-A18 | Incident reporting, defect severity and retest procedure | Incident capture, severity classification, escalation and retest workflow | Incident register (INC-001/INC-002), severity rules, escalation path and 6-step retest procedure defined; no executed incident or retest | uat-operator.md (Incident register template and Retest procedure); uat-researcher.md; uat-plan.md §1.3; uat-scenarios.csv; UAT-RS-01; UAT-RS-02; UAT-RS-03; UAT-RS-04; UAT-RS-05; UAT-RS-07; UAT-RS-08 | ISOLATION | PROPOSED | Technical Operator / Researcher |
| P24-A19 | UAT evidence collection and sign-off templates | Evidence capture contract and sign-off templates with blank result/decision fields | Scenario CSV and journey templates have blank Actual/Evidence/Outcome/Defect/Retest; SO-01..SO-04 sign-off template blank; no fabricated feedback or signature | uat-scenarios.csv; uat-journeys.md (Run 6B result template and Sign-off template); uat-operator.md (Sign-off template SO-01..SO-04); validate-package.ts; UAT-RS-04; UAT-RS-06; UAT-RS-07; UAT-RS-08; UAT-RS-09 | ISOLATION | PROPOSED | Technical Operator |
| P24-A20 | Traceability matrix covering P01-P24 | Full P01-P24 roadmap traceability with accurate OPEN/BLOCKED status | uat-roadmap-traceability.csv tracks P01..P24 with status and evidence, matching roadmap-trace.ts; uat-acceptance-matrix.csv tracks P24-A01..A20; validator and coverage tests enforce full coverage without approval claims | uat-roadmap-traceability.csv; uat-acceptance-matrix.csv (P24-A01..A20); validate-package.ts; coverage.ts; coverage.test.ts; UAT-RS-08 | ISOLATION | PROPOSED | H4 / M0 |

Coverage: 20/20 (P24-A01..P24-A20); all rows are `PROPOSED`.

## 4. Participant-facing scripts (Bahasa Indonesia; English exercises)

- Student: `uat-student.md` (11 scenarios, UAT-ST-01..UAT-ST-11).
- Lecturer: `uat-lecturer.md` (6 scenarios, UAT-LC-01..UAT-LC-06).
- Machine-readable execution sheet: `uat-scenarios.csv` (17 participant-facing rows, result columns blank).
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
| UAT-LC-01 | Lecturer | Lecturer (Dosen) | P24-A03 / P01, P16 | Verifikasi login, akses /admin, pembuatan dan penerbitan Unit, Skenario, serta aktivitas dengan kontrol konten siap/draft/invalid. | PROPOSED |
| UAT-LC-02 | Lecturer | Lecturer (Dosen) | P24-A14 / P07, P08, P16 | Verifikasi kebijakan kesiapan akademik, penolakan konten real dengan konfigurasi synthetic, dan penyegelan konfigurasi versi persis satu kali. | PROPOSED |
| UAT-LC-03 | Lecturer | Lecturer (Dosen) | P24-A14 / P10, P11, P16 | Verifikasi pengelolaan bank soal Catch the Point, kunci jawaban, pool teks Language Boost, dan unggahan aset audio/gambar. | PROPOSED |
| UAT-LC-04 | Lecturer | Lecturer (Dosen) | P24-A14 / P06, P15, P16, P17 | Verifikasi monitor aktivitas dan statistik untuk Skenario, Unit, serta detail hasil Student tanpa kebocoran lintas akun. | PROPOSED |
| UAT-LC-05 | Lecturer | Lecturer (Dosen) | P24-A03 / P10, P11, P15 | Verifikasi manajemen pengguna, penangguhan/aktivasi akun, dan penolakan akses bagi akun nonaktif. | PROPOSED |
| UAT-LC-06 | Lecturer | Lecturer (Dosen) | P24-A15 / P10, P11, P17, P20 | Verifikasi otorisasi ekspor data penelitian, de-identifikasi, dan batas privasi rekaman suara/transkrip. | PROPOSED |

## 5. Cross-audience offline journey matrix (J6-15..J6-20)

See `uat-journeys.md`. All six journeys are `NOT_RUN_OFFLINE`; they specify Run 6B execution order, linked scenarios, expected result and evidence to capture, plus per-journey blank Actual/Evidence/Outcome/Defect/Retest result templates and the blank `SO-01..SO-04` sign-off template.

## 6. Researcher and operator prerequisites

- Researcher approvals and privacy gates: `uat-researcher.md` and `uat-operator.md`.
- M0 compiles the final Run 6B prerequisite document (`docs/feature/release-validation/run-6a/run-6b-prerequisites.md`, M0-owned and present in Run 6A) from this plan plus `uat-operator.md` and `uat-researcher.md`.

| ID | P24 / Roadmap | Pemilik | Status | Prasyarat | Aktivasi |
| --- | --- | --- | --- | --- | --- |
| UAT-RS-01 | P24-A06, P24-A10, P24-A12, P24-A13, P24-A18 / P15 | Researcher | OPEN | Persetujuan rubric dan formula penilaian | Researcher menandatangani versi rubric, kunci jawaban kanonik, dan formula agregasi untuk Unit 2 dan Unit 5. |
| UAT-RS-02 | P24-A10, P24-A12, P24-A18 / P04, P05, P16 | Researcher | OPEN | Persetujuan kunci Boolean, aturan 2 kata, dan item Language Boost | Researcher menyetujui normalisasi kunci, daftar teks referensi, dan aturan pengucapan. |
| UAT-RS-03 | P24-A07, P24-A11, P24-A18 / P12, P16 | Researcher | OPEN | Persetujuan pemetaan eligibilitas kontekstual P12 | Researcher menyetujui sourceKey -> outcomeKey/fact mapping serta semantik resolutions alternatif dan manual_finish. |
| UAT-RS-04 | P24-A01, P24-A02, P24-A06, P24-A13, P24-A15, P24-A18, P24-A19 / P17, P20 | Researcher + Ethics/Privacy owner | BLOCKED_EXTERNAL_DECISION | Persetujuan privasi, rekaman suara, dan consent peserta | Persetujuan tertulis untuk consent, retensi/evakuasi data, dan batas pemrosesan suara. |
| UAT-RS-05 | P24-A15, P24-A18 / P15, P17 | Researcher | OPEN | Persetujuan kalibrasi manusia dan toleransi penyedia | Researcher mengisi label manusia dan toleransi yang disetujui. |
| UAT-RS-06 | P24-A01, P24-A02, P24-A03, P24-A04, P24-A09, P24-A14, P24-A17, P24-A19 / P19, P20 | Technical Operator + Project Lead | OPEN | Lingkungan UAT, perangkat, anggaran, dan penyedia AI | Operator menerbitkan environment readiness, akun sintetis, device matrix, dan batas anggaran. |
| UAT-RS-07 | P24-A09, P24-A18, P24-A19 / P20, P22, P23 | Technical Operator + Researcher | OPEN | Rollback, monitoring, dan stop conditions | Operator menetapkan prosedur rollback, monitoring, kriteria penghentian, dan jalur eskalasi defect. |
| UAT-RS-08 | P24-A05, P24-A18, P24-A19, P24-A20 / P15, P21, P22 | Lecturer + Researcher | PARTIALLY_VERIFIED_OFFLINE | Kesiapan konten akademik Unit 2 dan Unit 5 | Researcher mengonfirmasi kesetaraan konten terbit dengan dokumen sumber. |
| UAT-RS-09 | P24-A08, P24-A15, P24-A16, P24-A17, P24-A19 / P19, P20 | Technical Operator | OPEN | Matriks perangkat, browser, dan kuota uji | Operator menerbitkan daftar perangkat dan browser yang disetujui beserta jadwal uji. |

## 7. Privacy, safety and stop conditions

- Akun peserta nyata atau data pribadi terdeteksi sebelum persetujuan privasi O-12.
- Penyedia AI nyata dipanggil tanpa batas anggaran dan persetujuan yang ditetapkan.
- Rekaman suara atau transkrip tersimpan permanen melanggar batas privasi.
- Penilaian menghasilkan skor akademik padahal rubric/formula belum disetujui.
- Penilaian duplikat, kebocoran lintas akun, atau eskalasi peran Student ke Lecturer.

## 8. Offline validation and regeneration

- Source of truth: `scripts/validation/uat/data/*.json`, `scripts/validation/uat/coverage.ts`, `scripts/validation/uat/roadmap-trace.ts`, `scripts/validation/uat/journeys.ts`.
- Full P01-P24 roadmap traceability: `uat-roadmap-traceability.csv` (24 rows generated from `roadmap-trace.ts`, no approval or execution claimed); `uat-acceptance-matrix.csv` holds P24-A01..A20 only.
- `AI_PROVIDER_MODE=mock bun scripts/validation/uat/validate-package.ts` validates structure, A01-A20 coverage, audience isolation, synthetic markers and blank result columns.
- `AI_PROVIDER_MODE=mock bun scripts/validation/uat/generate.ts` regenerates all H4 docs and CSVs, including `uat-roadmap-traceability.csv`.
- `AI_PROVIDER_MODE=mock bun test tests/validation/uat` runs offline document, coverage, journey and validator tests.

## 9. Handoff status

- M0 compilation target: `docs/feature/release-validation/run-6a/run-6b-prerequisites.md` (M0-owned artifact present in Run 6A).
- Not ready for live UAT until UAT-RS-01..UAT-RS-09 clear under the Run 6B operator and researcher owners.
