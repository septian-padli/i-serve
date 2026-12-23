# UAT Persetujuan Peneliti dan Prasyarat Akademik — Run 6A

> Status: `BLOCKED_EXTERNAL_DECISION` untuk gerbang akademik/privasi utama | Tidak ada persetujuan yang direkayasa.
> Sumber H4 untuk M0; dokumen kompilasi ada di `docs/feature/release-validation/run-6a/run-6b-prerequisites.md` (M0-owned artifact present in Run 6A).

## Kependidikan, privasi, dan keputusan terbuka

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

## Rincian dampak dan aktivasi

### UAT-RS-01 — Persetujuan rubric dan formula penilaian

- **Pemilik:** Researcher
- **Status:** OPEN
- **Cakupan:** P24-A06, P24-A10, P24-A12, P24-A13, P24-A18 (P15)
- **Referensi / keputusan:** O-01/O-02/O-03/O-06/O-07/O-08/O-11/O-12; ADR-043; docs/feature/conversation/run-3/academic-decisions.md
- **Dampak:** Menentukan apakah penilaian tiga aktivitas dapat menghasilkan skor nyata atau harus tetap withheld; tidak ada angka, bobot, atau ambang yang boleh direkayasa.
- **Kondisi aktivasi:** Researcher menandatangani versi rubric, kunci jawaban kanonik, dan formula agregasi untuk Unit 2 dan Unit 5.

### UAT-RS-02 — Persetujuan kunci Boolean, aturan 2 kata, dan item Language Boost

- **Pemilik:** Researcher
- **Status:** OPEN
- **Cakupan:** P24-A10, P24-A12, P24-A18 (P04, P05, P16)
- **Referensi / keputusan:** 13 kunci ekspositori fail closed `invalid_key`; U2 Indonesian glosses; `Cross-contact` dan jumlah frasa U2
- **Dampak:** Menentukan item eligible dan kunci penilaian; kunci tidak kanonik tidak boleh dianggap salah secara diam-diam.
- **Kondisi aktivasi:** Researcher menyetujui normalisasi kunci, daftar teks referensi, dan aturan pengucapan.

### UAT-RS-03 — Persetujuan pemetaan eligibilitas kontekstual P12

- **Pemilik:** Researcher
- **Status:** OPEN
- **Cakupan:** P24-A07, P24-A11, P24-A18 (P12, P16)
- **Referensi / keputusan:** docs/feature/conversation/run-3/p12-contextual-eligibility.md dan p12-academic-inventory.md (draft, default OFF)
- **Dampak:** UAT-ST-08 hanya dapat diverifikasi sebagai perilaku nyata bila pemetaan disetujui dan flag diaktifkan; selain itu tetap uji negatif default OFF.
- **Kondisi aktivasi:** Researcher menyetujui sourceKey -> outcomeKey/fact mapping serta semantik resolutions alternatif dan manual_finish.

### UAT-RS-04 — Persetujuan privasi, rekaman suara, dan consent peserta

- **Pemilik:** Researcher + Ethics/Privacy owner
- **Status:** BLOCKED_EXTERNAL_DECISION
- **Cakupan:** P24-A01, P24-A02, P24-A06, P24-A13, P24-A15, P24-A18, P24-A19 (P17, P20)
- **Referensi / keputusan:** O-12 (docs/REQUIREMENTS.md §8 dan BR-006); voice recording persistence dan transcript persistence dinonaktifkan; dokumen privasi khusus bukan artifact repo ini
- **Dampak:** Menjadi gerbang keras sebelum UAT nyata dengan peserta: tanpa persetujuan, hanya akun sintetis yang boleh digunakan dan tidak ada pemrosesan peserta nyata.
- **Kondisi aktivasi:** Persetujuan tertulis untuk consent, retensi/evakuasi data, dan batas pemrosesan suara.

### UAT-RS-05 — Persetujuan kalibrasi manusia dan toleransi penyedia

- **Pemilik:** Researcher
- **Status:** OPEN
- **Cakupan:** P24-A15, P24-A18 (P15, P17)
- **Referensi / keputusan:** P06 golden dataset dan ORACLE_UNCONFIGURED tolerances; docs/feature/conversation/run-3/p06-calibration.md
- **Dampak:** Menentukan batas penerimaan akurasi penyedia nyata; tanpa itu UAT hanya memverifikasi mekanisme, bukan akurasi akademik.
- **Kondisi aktivasi:** Researcher mengisi label manusia dan toleransi yang disetujui.

### UAT-RS-06 — Lingkungan UAT, perangkat, anggaran, dan penyedia AI

- **Pemilik:** Technical Operator + Project Lead
- **Status:** OPEN
- **Cakupan:** P24-A01, P24-A02, P24-A03, P24-A04, P24-A09, P24-A14, P24-A17, P24-A19 (P19, P20)
- **Referensi / keputusan:** docs/DEPLOYMENT.md; docs/AI_ARCHITECTURE.md; P19 device/browser matrix
- **Dampak:** UAT fisik memerlukan perangkat mobile/desktop, koneksi, kuota penyedia, dan lingkungan yang disetujui; Run 6A tidak menyediakan ini.
- **Kondisi aktivasi:** Operator menerbitkan environment readiness, akun sintetis, device matrix, dan batas anggaran.

### UAT-RS-07 — Rollback, monitoring, dan stop conditions

- **Pemilik:** Technical Operator + Researcher
- **Status:** OPEN
- **Cakupan:** P24-A09, P24-A18, P24-A19 (P20, P22, P23)
- **Referensi / keputusan:** docs/DEPLOYMENT.md; docs/TEST_STRATEGY.md; docs/feature/conversation/run-3/migration-rollback.md
- **Dampak:** Diperlukan sebelum sesi UAT nyata dimulai agar kegagalan dapat dihentikan dan dipulihkan tanpa kehilangan integritas data.
- **Kondisi aktivasi:** Operator menetapkan prosedur rollback, monitoring, kriteria penghentian, dan jalur eskalasi defect.

### UAT-RS-08 — Kesiapan konten akademik Unit 2 dan Unit 5

- **Pemilik:** Lecturer + Researcher
- **Status:** PARTIALLY_VERIFIED_OFFLINE
- **Cakupan:** P24-A05, P24-A18, P24-A19, P24-A20 (P15, P21, P22)
- **Referensi / keputusan:** ADR-043; 80 soal / 100 poin / 55 kosakata / worked example; binary DOCX asli absen (P08)
- **Dampak:** Sumber terindeks terverifikasi, tetapi provenance dokumen biner asli belum tertutup; UAT nyata tidak boleh mengklaim validitas akademik penuh.
- **Kondisi aktivasi:** Researcher mengonfirmasi kesetaraan konten terbit dengan dokumen sumber.

### UAT-RS-09 — Matriks perangkat, browser, dan kuota uji

- **Pemilik:** Technical Operator
- **Status:** OPEN
- **Cakupan:** P24-A08, P24-A15, P24-A16, P24-A17, P24-A19 (P19, P20)
- **Referensi / keputusan:** P19 device/browser matrix; docs/TEST_STRATEGY.md §9.1
- **Dampak:** Menentukan kombinasi perangkat nyata yang wajib diuji pada UAT-ST-05/06/11; Run 6A tidak menjalankan perangkat fisik.
- **Kondisi aktivasi:** Operator menerbitkan daftar perangkat dan browser yang disetujui beserta jadwal uji.

## Stop conditions

- Akun peserta nyata atau data pribadi terdeteksi sebelum persetujuan privasi O-12.
- Penyedia AI nyata dipanggil tanpa batas anggaran dan persetujuan yang ditetapkan.
- Rekaman suara atau transkrip tersimpan permanen melanggar batas privasi.
- Penilaian menghasilkan skor akademik padahal rubric/formula belum disetujui.
- Penilaian duplikat, kebocoran lintas akun, atau eskalasi peran Student ke Lecturer.

## Triase defect

- **Release-blocking:** Eskalasi peran atau otorisasi lintas akun; Penyimpanan rekaman/transkrip tanpa izin; Skor rekaan atau kunci jawaban bocor ke klien; Penilaian duplikat atau kehilangan sesi terminal; Pelanggaran stop condition dari daftar researcher-prerequisites.json.
- **Non-blocking tercatat:** Ketidaknyamanan UI minor tanpa dampak pada hasil atau privasi; Keterbatasan perangkat yang terdokumentasi pada matriks P19.
- **Eskalasi:** Catat ID skenario, langkah, bukti tanpa data pribadi, lalu eskalasi ke Technical Operator untuk bug teknis atau Researcher untuk keputusan akademik.

## Batas tanda tangan

- Tidak ada tanda tangan, umpan balik, atau data peserta nyata dalam paket Run 6A.
- P24-A18 dan P24-A19 tetap BLOCKED_EXTERNAL_DECISION sampai prasyarat Run 6B dipenuhi.
