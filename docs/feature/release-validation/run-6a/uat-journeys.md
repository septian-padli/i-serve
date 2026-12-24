# J6-15 .. J6-20 Cross-Audience Offline Journey Matrix

> Status: `NOT_RUN_OFFLINE` for all six journeys. Run 6A is strict offline preparation only; no browser, database, provider, real UAT, participant data or approvals.

| ID | Audience | Acceptance IDs | Scenario IDs | Status |
| --- | --- | --- | --- | --- |
| J6-15 | MIXED | P24-A03, P24-A04, P24-A05 | UAT-ST-01, UAT-ST-02, UAT-LC-01 | NOT_RUN_OFFLINE |
| J6-16 | STUDENT | P24-A06, P24-A07, P24-A08, P24-A09 | UAT-ST-03, UAT-ST-04, UAT-ST-05, UAT-ST-06 | NOT_RUN_OFFLINE |
| J6-17 | STUDENT | P24-A10, P24-A11 | UAT-ST-07, UAT-ST-08 | NOT_RUN_OFFLINE |
| J6-18 | STUDENT | P24-A12, P24-A13 | UAT-ST-09, UAT-ST-10 | NOT_RUN_OFFLINE |
| J6-19 | LECTURER | P24-A03, P24-A14, P24-A15 | UAT-LC-02, UAT-LC-03, UAT-LC-04, UAT-LC-05, UAT-LC-06 | NOT_RUN_OFFLINE |
| J6-20 | MIXED | P24-A16, P24-A17, P24-A18, P24-A19, P24-A20 | UAT-ST-11 | NOT_RUN_OFFLINE |

## Journey detail

### J6-15 — Akun sintetis, peran, dan penemuan konten

- **Audience:** MIXED
- **Acceptance IDs:** P24-A03, P24-A04, P24-A05
- **Linked scenarios:** UAT-ST-01, UAT-ST-02, UAT-LC-01
- **Status:** NOT_RUN_OFFLINE
- **Steps:**
  1. Operator menyiapkan akun Student dan Lecturer sintetis.
  1. Student mendaftar, verifikasi email, login, dan menolak akses /admin.
  1. Lecturer membuat draft, mempublikasikan Unit/Skenario/aktivitas, lalu Student memverifikasi katalog.
- **Expected result:** RBAC ditegakkan di server; draft tidak bocor; konten published tampil lengkap dengan versi terikat.
- **Evidence to capture in Run 6B:** HTTP status, tangkapan layar tanpa data pribadi, ID konten [UAT SYNTHETIC], catatan waktu.
- **Participant limitation:** Synthetic accounts only; no real participant identity or credentials.
- **Run 6B result template (blank until executed):**
| Actual | Evidence | Outcome | Defect | Retest |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |

### J6-16 — Meet the Guest normal, alternatif, izin mikrofon, dan pemulihan

- **Audience:** STUDENT
- **Acceptance IDs:** P24-A06, P24-A07, P24-A08, P24-A09
- **Linked scenarios:** UAT-ST-03, UAT-ST-04, UAT-ST-05, UAT-ST-06
- **Status:** NOT_RUN_OFFLINE
- **Steps:**
  1. Jalankan sesi normal hingga terminal; catat status objektif dan penilaian.
  1. Ulangi dengan resolusi alternatif sah dan manual_finish, lalu dengan sesi dibatalkan.
  1. Tolak izin mikrofon, pulihkan izin, lalu uji barge-in dan reconnect/timeout.
- **Expected result:** Satu hasil terminal per sesi; resolusi sah dicatat tanpa duplikasi; kegagalan audio/timeout tidak menghasilkan skor rekaan.
- **Evidence to capture in Run 6B:** Session slug sintetis, status transisi, log aplikasi tanpa audio mentah, tangkapan layar pesan pemulihan.
- **Participant limitation:** Synthetic sessions only; no permanent voice recordings or transcript persistence.
- **Run 6B result template (blank until executed):**
| Actual | Evidence | Outcome | Defect | Retest |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |

### J6-17 — Catch the Point lima soal, jawaban campuran, dan eligibilitas kontekstual

- **Audience:** STUDENT
- **Acceptance IDs:** P24-A10, P24-A11
- **Linked scenarios:** UAT-ST-07, UAT-ST-08
- **Status:** NOT_RUN_OFFLINE
- **Steps:**
  1. Selesaikan prasyarat percakapan, buka paket lima pertanyaan unik dengan jawaban Boolean/audio campuran.
  1. Sengaja menjawab False benar dan False salah; periksa pemisahan pemahaman dan bicara.
  1. Jika P12 disetujui dan aktif, verifikasi filter bukti, invalidasi, dan kurang dari lima eligible.
- **Expected result:** Kunci False tidak dianggap hilang; tidak ada penalti bicara untuk Boolean; kekurangan eligible gagal eksplisit tanpa paket parsial.
- **Evidence to capture in Run 6B:** Session slug sintetis, status penilaian, pesan kegagalan kontekstual; tanpa kunci jawaban di klien.
- **Participant limitation:** Synthetic answers only; P12 remains default OFF unless researcher approves mapping.
- **Run 6B result template (blank until executed):**
| Actual | Evidence | Outcome | Defect | Retest |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |

### J6-18 — Vocab Focus, riwayat independen, dan isolasi antar akun

- **Audience:** STUDENT
- **Acceptance IDs:** P24-A12, P24-A13
- **Linked scenarios:** UAT-ST-09, UAT-ST-10
- **Status:** NOT_RUN_OFFLINE
- **Steps:**
  1. Selesaikan item dengan teks referensi, retry di bawah ambang disetujui, dan satu input invalid/silent.
  1. Periksa riwayat dan detail ketiga aktivitas pada status selesai, pending, withheld, failed, cancelled.
  1. Dengan akun Student kedua, coba akses hasil akun pertama.
- **Expected result:** Skor tiga aktivitas independen tanpa skor gabungan; hasil withheld/failed bukan nol akademik; akses lintas akun ditolak.
- **Evidence to capture in Run 6B:** Session slug sintetis, status terminal, respons penolakan lintas akun; tanpa audio mentah.
- **Participant limitation:** Synthetic references and accounts only; no aggregate academic score invented.
- **Run 6B result template (blank until executed):**
| Actual | Evidence | Outcome | Defect | Retest |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |

### J6-19 — Kesiapan akademik, konfigurasi tersegel, bank konten, dan aset

- **Audience:** LECTURER
- **Acceptance IDs:** P24-A03, P24-A14, P24-A15
- **Linked scenarios:** UAT-LC-02, UAT-LC-03, UAT-LC-04, UAT-LC-05, UAT-LC-06
- **Status:** NOT_RUN_OFFLINE
- **Steps:**
  1. Periksa /admin/learning/[unitSlug] (panel kesiapan), publikasikan [SYNTHETIC], dan uji penolakan konten real tanpa config sah.
  1. Kelola bank soal, kunci ekspositori tidak kanonik, pool vocab, dan aset mock.
  1. Periksa statistik, detail hasil, penangguhan/aktivasi akun, dan penolakan eskalasi peran.
  1. Uji otorisasi ekspor CSV sintetis, de-identifikasi, dan penolakan ekspor lintas wewenang/peran Student sesuai batas privasi O-12.
- **Expected result:** Konfigurasi tersegel tidak berubah; kunci tidak kanonik gagal tertutup; akun nonaktif ditolak server; tidak ada eskalasi peran atau ekspor tidak terotorisasi.
- **Evidence to capture in Run 6B:** ID konfigurasi/versi, pesan kegagalan, status akun; tanpa data participant nyata.
- **Participant limitation:** Synthetic content and accounts only; no real provider call.
- **Run 6B result template (blank until executed):**
| Actual | Evidence | Outcome | Defect | Retest |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |

### J6-20 — Bilingual UI, aksesibilitas, dan serah terima Run 6B

- **Audience:** MIXED
- **Acceptance IDs:** P24-A16, P24-A17, P24-A18, P24-A19, P24-A20
- **Linked scenarios:** UAT-ST-11
- **Status:** NOT_RUN_OFFLINE
- **Steps:**
  1. Uji bahasa ID/EN, latihan English, 320px, 200% zoom, Dark default/Light optional pada perangkat sesuai matriks P19.
  1. Lengkapi checklist perangkat fisik mobile/desktop di uat-operator.md dan uat-plan.md; verifikasi semua prasyarat UAT-RS-01..UAT-RS-09 sebelum eksekusi Run 6B.
  1. Catat insiden dengan severity dan jalur retest pada template uat-operator.md/uat-researcher.md; kumpulkan bukti kolom kosong tanpa tanda tangan rekaan.
  1. Serahkan paket ke M0 untuk kompilasi `docs/feature/release-validation/run-6a/run-6b-prerequisites.md` (M0-owned artifact) bersama matriks P01-P24.
- **Expected result:** UI mengikuti locale tanpa mengubah latihan; checklist perangkat fisik dan alur insiden/evidence/sign-off siap pakai; gerbang akademik/privasi tetap OPEN/BLOCKED sampai disetujui pemilik.
- **Evidence to capture in Run 6B:** Checklist perangkat fisik, template insiden dan sign-off, matriks prasyarat bertanda OPEN/BLOCKED, uat-roadmap-traceability.csv, tanpa tanda tangan rekaan.
- **Participant limitation:** Synthetic UI content only; no participant feedback or signoff simulated.
- **Run 6B result template (blank until executed):**
| Actual | Evidence | Outcome | Defect | Retest |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |

## Sign-off template (blank until Run 6B)

| Sign-off ID | Role | Evidence reference | Decision | Signature | Date |
| --- | --- | --- | --- | --- | --- |
| SO-01 | Technical Operator (environment readiness) | | | | |
| SO-02 | Lecturer representative | | | | |
| SO-03 | Researcher (academic / privacy gates) | | | | |
| SO-04 | Student representative | | | | |
