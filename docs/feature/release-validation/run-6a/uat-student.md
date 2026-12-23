# UAT Skenario Mahasiswa (Student) — Run 6A

> Status: `PROPOSED` | Bahasa: Bahasa Indonesia | Konten latihan: English | Tidak ada data peserta nyata.
> Jalankan hanya pada Run 6B setelah akun sintetis, lingkungan, dan persetujuan yang diperlukan tersedia.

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

## Detail skenario

### UAT-ST-01 — Verifikasi undangan akun sintetis, verifikasi email, login, logout, dan pemulihan kata sandi tanpa eskalasi peran.

- **Peran:** Student (Mahasiswa)
- **Cakupan:** P24-A03, P24-A04 (P01, P18)
- **Ketergantungan Run 4/5:** Run 5 dependency (P18 authentication); Run 4 dependency (P10 account lifecycle). Pending operator-provisioned synthetic accounts.
- **Prasyarat:** Akun sintetis disediakan operator; email verifikasi dapat diakses di kotak uji; tidak ada data peserta nyata.
- **Lingkungan:** Run 6B staging atau environment UAT yang disetujui; mode AI mock untuk pra-pemeriksaan, penyedia disetujui untuk UAT nyata bila diizinkan.
- **Data uji:** Synthetic account uat.student.<run>@example.test; kata sandi uji; akun Lecturer sintetis untuk undangan.
- **Langkah:**
  1. Buka /register, isi data akun sintetis, kirim pendaftaran.
  2. Buka tautan verifikasi di /verify-email, lalu masuk melalui /login.
  3. Periksa /app, keluar, lalu uji /forgot-password dan /reset-password dengan token uji.
  4. Coba membuka /admin dan periksa penolakan akses.
- **Hasil diharapkan:** Registrasi hanya membuat peran Student; verifikasi email diperlukan sebelum akses workspace; logout membatalkan sesi; pemulihan kata sandi berlaku sekali; /admin ditolak.
- **Hasil aktual:** (belum dijalankan)
- **Bukti:** (belum ada)
- **Outcome:** (belum dinilai)
- **Defect / Retest:** - / -
- **Pemilik keputusan:** Technical Operator + Researcher (akun dan kebijakan akses)
- **Batas privasi:** Synthetic accounts only; no real participant identity or credential; no email to real address.
- **Label status:** PROPOSED

### UAT-ST-02 — Verifikasi penemuan unit, materi, skenario, dan aktivitas yang dipublikasikan serta tersedia.

- **Peran:** Student (Mahasiswa)
- **Cakupan:** P24-A05 (P02, P08, P16)
- **Ketergantungan Run 4/5:** Run 4 dependency (P16 student results); Run 5 dependency (P09 learning audio). Pending approved content readiness.
- **Prasyarat:** Unit 2 dan Unit 5 dipublikasikan dengan materi, skenario, dan aktivitas valid; akun Student aktif.
- **Lingkungan:** Environment UAT dengan katalog publikasi tersedia; tanpa data peserta nyata.
- **Data uji:** Synthetic published Unit 2 dan Unit 5 content (referensi ADR-043); satu draft sintetis sebagai negatif control.
- **Langkah:**
  1. Buka /app lalu /app/learning.
  2. Pilih unit yang dipublikasikan dan buka /app/learning/[unitSlug].
  3. Periksa materi, skenario, dan tombol aktivitas yang tersedia.
  4. Coba akses tautan unit draft secara langsung.
- **Hasil diharapkan:** Hanya unit, skenario, dan aktivitas published/enabled/valid yang tampil dan dapat dibuka; draft tidak terlihat dan ditolak; pilihan aktivitas bebas tanpa prasyarat antar unit.
- **Hasil aktual:** (belum dijalankan)
- **Bukti:** (belum ada)
- **Outcome:** (belum dinilai)
- **Defect / Retest:** - / -
- **Pemilik keputusan:** Lecturer + Researcher (konten dan publikasi)
- **Batas privasi:** No real participant data; exercise content stays English.
- **Label status:** PROPOSED

### UAT-ST-03 — Verifikasi penyelesaian normal Meet the Guest dari briefing hingga penilaian pasca-sesi.

- **Peran:** Student (Mahasiswa)
- **Cakupan:** P24-A06 (P01, P03, P09)
- **Ketergantungan Run 4/5:** Run 5 dependency (P09 learning audio); Run 4 dependency (P15 AI usage accounting). Real provider and rubric approval pending.
- **Prasyarat:** Skenario dengan Meet the Guest aktif; mikrofon diizinkan; sesi sinkron tersedia; objektif dan batas durasi sesuai konfigurasi tersetujui.
- **Lingkungan:** Perangkat fisik dengan mikrofon; koneksi stabil; penyedia suara disetujui; mode mock hanya untuk sandbox offline.
- **Data uji:** Synthetic scenario Unit 2 atau Unit 5; skrip percakapan sintetis; tidak ada rekaman peserta nyata.
- **Langkah:**
  1. Buka /app/learning/[unitSlug]/[scenarioSlug]/conversation, baca brief peran dan tujuan.
  2. Periksa kesiapan mikrofon, lalu mulai sesi di .../conversation/live.
  3. Berbicara mengikuti peran hingga tujuan terpenuhi atau sesi berakhir secara alami.
  4. Periksa ringkasan pasca-panggilan, lalu buka /app/history/[sessionSlug].
- **Hasil diharapkan:** Tujuan tercatat berbasis bukti sesi, sesi berakhir sekali, penilaian pasca-sesi muncul sesuai rubric disetujui, dan hasil tersimpan sekali di riwayat; bila rubric belum disetujui, hasil berstatus withheld/pending tanpa skor palsu.
- **Hasil aktual:** (belum dijalankan)
- **Bukti:** (belum ada)
- **Outcome:** (belum dinilai)
- **Defect / Retest:** - / -
- **Pemilik keputusan:** Researcher (rubric dan objektif) + Technical Operator (audio)
- **Batas privasi:** No permanent voice recordings; transcript persistence requires researcher approval; no real participant processing before consent approval.
- **Label status:** PROPOSED

### UAT-ST-04 — Verifikasi resolusi alternatif yang sah dan penyelesaian manual Meet the Guest serta dampaknya pada eligibilitas kontekstual.

- **Peran:** Student (Mahasiswa)
- **Cakupan:** P24-A07 (P01, P03, P12)
- **Ketergantungan Run 4/5:** Run 4 dependency (P12 contextual eligibility mapping); Run 5 dependency (P09 learning audio). Mapping approval pending (UAT-RS-03).
- **Prasyarat:** Skenario dengan jalur resolusi alternatif; pemetaan eligibilitas P12 disetujui peneliti bila diaktifkan; sesi dapat diakhiri manual.
- **Lingkungan:** Environment UAT dengan konfigurasi objektif dan pemetaan yang dipublikasikan.
- **Data uji:** Synthetic outcomeKeys alternatif; sesi dengan Ended manually; status incomplete untuk negatif control.
- **Langkah:**
  1. Selesaikan sesi Meet the Guest melalui jalur alternatif yang sah menuju objectives_met atau manual_finish.
  2. Amati status interaksi dan status penilaian.
  3. Periksa ketersediaan Catch the Point untuk skenario yang sama.
  4. Ulangi dengan sesi dibatalkan untuk memastikan tidak membuka paket pertanyaan.
- **Hasil diharapkan:** Resolusi alternatif dan manual_finish yang memenuhi prasyarat dicatat tanpa duplikasi hasil; sesi dibatalkan tidak memenuhi prasyarat; pemetaan kontekstual P12 hanya aktif bila disetujui dan gagal tertutup bila data tidak cukup; tidak ada skor rekaan.
- **Hasil aktual:** (belum dijalankan)
- **Bukti:** (belum ada)
- **Outcome:** (belum dinilai)
- **Defect / Retest:** - / -
- **Pemilik keputusan:** Researcher (semantik resolusi alternatif, manual_finish, pemetaan P12)
- **Batas privasi:** Synthetic interactions only; no transcript retention without approval.
- **Label status:** PROPOSED

### UAT-ST-05 — Verifikasi penolakan mikrofon, pemulihan izin, dan interupsi audio tanpa menghasilkan hasil akademik palsu.

- **Peran:** Student (Mahasiswa)
- **Cakupan:** P24-A08 (P09, P13, P19)
- **Ketergantungan Run 4/5:** Run 5 dependency (P09 learning audio, P13 conversation resilience, P19 browser compatibility). Physical devices pending.
- **Prasyarat:** Perangkat fisik dengan izin mikrofon dapat dicabut/dikembalikan; sesi Meet the Guest atau aktivitas suara tersedia.
- **Lingkungan:** Perangkat mobile dan desktop nyata; browser yang ditentukan dalam matriks P19 yang disetujui.
- **Data uji:** Synthetic session; tidak ada rekaman yang disimpan permanen.
- **Langkah:**
  1. Tolak izin mikrofon saat diminta, amati pesan dan status sesi.
  2. Kembalikan izin melalui pengaturan browser, muat ulang, lalu coba mulai lagi.
  3. Potong percakapan (barge-in) atau jeda playback saat sesi berjalan, lalu lanjutkan atau akhiri.
- **Hasil diharapkan:** Penolakan menampilkan panduan pemulihan yang jelas; tidak ada skor atau hasil selesai dari sesi gagal; interupsi tertangani tanpa duplikasi hasil akhir.
- **Hasil aktual:** (belum dijalankan)
- **Bukti:** (belum ada)
- **Outcome:** (belum dinilai)
- **Defect / Retest:** - / -
- **Pemilik keputusan:** Technical Operator + Researcher (kebijakan sesi tidak lengkap)
- **Batas privasi:** No permanent audio; device permission checks only; no real participant recordings.
- **Label status:** PROPOSED

### UAT-ST-06 — Verifikasi reconnect, timeout, dan pemulihan sesi percakapan yang terputus.

- **Peran:** Student (Mahasiswa)
- **Cakupan:** P24-A09 (P13, P14)
- **Ketergantungan Run 4/5:** Run 5 dependency (P13 conversation resilience); Run 4 dependency (P14 worker recovery). Network interruption tests pending Run 6B.
- **Prasyarat:** Sesi Meet the Guest aktif; gateway realtime dan worker tersedia; batas timeout/inaktivitas sesuai konfigurasi.
- **Lingkungan:** Environment UAT dengan gateway ws dan pemulihan worker; uji jaringan lokal yang dapat diputus tanpa penyedia eksternal.
- **Data uji:** Synthetic session dengan status interrupted dan pending assessment.
- **Langkah:**
  1. Mulai sesi, putuskan jaringan sebentar lalu sambungkan kembali.
  2. Amati status reconnect dan apakah progres objektif kembali tanpa duplikasi.
  3. Biarkan sesi mencapai inactivity/duration limit atau picu timeout.
  4. Segarkan halaman dan periksa status akhir serta riwayat.
- **Hasil diharapkan:** Reconnect memulihkan status sesi tanpa duplikasi progres; timeout/inactivity mengakhiri sesi sekali; status gagal/terputus dibedakan dari hasil selesai; tidak ada skor rekaan.
- **Hasil aktual:** (belum dijalankan)
- **Bukti:** (belum ada)
- **Outcome:** (belum dinilai)
- **Defect / Retest:** - / -
- **Pemilik keputusan:** Technical Operator (recovery) + Researcher (incomplete-session policy)
- **Batas privasi:** No raw audio in logs or exports; synthetic session evidence only.
- **Label status:** PROPOSED

### UAT-ST-07 — Verifikasi perjalanan jawaban campuran Catch the Point, penilaian setelah lima jawaban, dan pemisahan jawaban Boolean dari bukti bicara.

- **Peran:** Student (Mahasiswa)
- **Cakupan:** P24-A10 (P04, P09, P16)
- **Ketergantungan Run 4/5:** Run 4 dependency (P16 student results, P04 mixed-answer distinctions); Run 5 dependency (P09 learning audio). Final formula pending (UAT-RS-01).
- **Prasyarat:** Bank soal berisi minimal lima pertanyaan eligible dengan audio telaah; tipe jawaban campuran (Boolean dan audio) tersedia; rubric disetujui bila hasil nyata diuji.
- **Lingkungan:** Environment UAT dengan audio soal dapat diputar dan mikrofon berfungsi.
- **Data uji:** Synthetic five-question package; kunci Boolean benar/salah; satu jawaban audio sengaja salah untuk membedakan nilai nol sah dari data hilang.
- **Langkah:**
  1. Buka /app/learning/[unitSlug]/[scenarioSlug]/activity.
  2. Dengarkan kelima pertanyaan dan jawab sesuai tipe (Boolean / suara).
  3. Periksa progres dan pemetaan pertanyaan-jawaban setelah penyegaran halaman.
  4. Selesaikan sesi, tunggu status penilaian terminal, lalu buka hasil di /app/history/[sessionSlug].
- **Hasil diharapkan:** Lima pertanyaan unik dipilih dari bank eligible tanpa pengganti AI; penilaian hanya dibuat setelah kelima jawaban diterima; False yang benar tidak dianggap hilang; False yang salah bukan penalti bicara; bila formula belum disetujui, skor akhir ditahan dengan alasan eksplisit tanpa angka rekaan.
- **Hasil aktual:** (belum dijalankan)
- **Bukti:** (belum ada)
- **Outcome:** (belum dinilai)
- **Defect / Retest:** - / -
- **Pemilik keputusan:** Researcher (format kunci Boolean dan formula lima item) + Technical Operator
- **Batas privasi:** No permanent voice recordings; no answer key exposure to student; synthetic fixtures only.
- **Label status:** PROPOSED

### UAT-ST-08 — Verifikasi eligibilitas kontekstual berbasis bukti percakapan dan penanganan kekurangan pertanyaan eligible.

- **Peran:** Student (Mahasiswa)
- **Cakupan:** P24-A11 (P01, P12)
- **Ketergantungan Run 4/5:** Run 4 dependency (P12 contextual eligibility mapping). Approval pending (UAT-RS-03); default OFF negative check remains.
- **Prasyarat:** Pemetaan kontekstual P12 disetujui peneliti dan diaktifkan; bank uji dengan jumlah eligible cukup dan tidak cukup tersedia.
- **Lingkungan:** Environment UAT dengan flag kontekstual aktif hanya setelah persetujuan; mode default OFF sebagai kontrol.
- **Data uji:** Synthetic verified_event outcomeKeys alternatif; synthesized invalidated fact; bank 4 eligible item untuk uji negatif.
- **Langkah:**
  1. Selesaikan Meet the Guest dengan resolusi yang memenuhi pemetaan.
  2. Buka Catch the Point dan amati apakah paket kontekstual dibentuk dari bukti tersimpan.
  3. Ulangi dengan fakta yang dibatalkan (invalidated) sebelum konfirmasi ulang.
  4. Uji bank dengan kurang dari lima item eligible pada skenario terpisah.
- **Hasil diharapkan:** Hanya pertanyaan yang memenuhi pemetaan disetujui yang masuk; fakta terinvalidasi tidak memenuhi syarat; klaim eligibilitas dari klien ditolak; kurang dari lima item menghasilkan pesan kegagalan jelas berbahasa UI aktif tanpa paket parsial atau skor rekaan.
- **Hasil aktual:** (belum dijalankan)
- **Bukti:** (belum ada)
- **Outcome:** (belum dinilai)
- **Defect / Retest:** - / -
- **Pemilik keputusan:** Researcher (pemetaan P12, resolusi alternatif, manual_finish)
- **Batas privasi:** Eligibility derived server-side from persisted synthetic evidence only; no participant facts invented.
- **Label status:** PROPOSED

### UAT-ST-09 — Verifikasi percobaan item Language Boost, retry di bawah ambang, dan penanganan hasil sesi.

- **Peran:** Student (Mahasiswa)
- **Cakupan:** P24-A12 (P05, P09, P16)
- **Ketergantungan Run 4/5:** Run 4 dependency (P05 vocabulary policy, P16 student results); Run 5 dependency (P09 learning audio). Thresholds/retry policy pending (UAT-RS-02).
- **Prasyarat:** Kumpulan teks referensi eligible tersedia; kebijakan numerik (ambang, batas retry, agregasi) disetujui peneliti bila hasil nyata diuji.
- **Lingkungan:** Environment UAT dengan penilaian pengucapan tersedia; mode mock hanya untuk sandbox offline.
- **Data uji:** Synthetic reference word, 2-word phrase, dan sentence; satu pembacaan sengaja di bawah ambang; audio invalid/silent untuk uji negatif.
- **Langkah:**
  1. Buka /app/learning/[unitSlug]/[scenarioSlug]/vocab-focus.
  2. Baca item sesuai teks referensi dan amati umpan balik per item.
  3. Lakukan retry bila di bawah ambang yang disetujui hingga batas percobaan.
  4. Selesaikan sesi dan periksa ringkasan skor terpisah di /app/history/[sessionSlug].
- **Hasil diharapkan:** Setiap item berasal dari pool eligible dan dipasangkan teks referensi benar; retry mengikuti aturan disetujui; audio invalid/silent tidak dihitung sebagai nilai nol akademik; skor sesi dihitung sesuai formula disetujui dan tidak mengubah skor Meet the Guest/Catch the Point; bila kebijakan belum disetujui, hasil ditahan tanpa skor rekaan.
- **Hasil aktual:** (belum dijalankan)
- **Bukti:** (belum ada)
- **Outcome:** (belum dinilai)
- **Defect / Retest:** - / -
- **Pemilik keputusan:** Researcher (O-03/O-06 ambang, retry, agregasi, aturan 2 kata) + Technical Operator
- **Batas privasi:** No permanent student voice storage; Gemini feedback cannot alter numeric score; synthetic references only.
- **Label status:** PROPOSED

### UAT-ST-10 — Verifikasi riwayat hasil, detail per aktivitas, status ditahan, dan isolasi antar akun Student.

- **Peran:** Student (Mahasiswa)
- **Cakupan:** P24-A13 (P03, P04, P05, P16)
- **Ketergantungan Run 4/5:** Run 4 dependency (P16 student results, P05 vocabulary policy); Run 5 dependency (P09 learning audio). Rubric approval pending (UAT-RS-01).
- **Prasyarat:** Tersedia sesi selesai, pending, withheld, failed, dan cancelled dari ketiga aktivitas; dua akun Student sintetis.
- **Lingkungan:** Environment UAT dengan riwayat dan statistik tersemat pada halaman yang ada.
- **Data uji:** Synthetic sessions across Unit 2 dan Unit 5; tanpa skor gabungan.
- **Langkah:**
  1. Buka /app lalu /app/history; gunakan filter yang tersedia.
  2. Buka beberapa /app/history/[sessionSlug] untuk menyelidiki detail dan status.
  3. Periksa statistik tersemat di /app dan halaman unit.
  4. Dengan akun Student kedua, coba akses URL hasil milik akun pertama.
- **Hasil diharapkan:** Nilai tiga aktivitas tetap independen tanpa skor gabungan; withheld (ditahan)/pending/failed/cancelled tidak ditampilkan sebagai nilai nol atau sukses; riwayat hanya berisi sesi milik sendiri; akses lintas akun ditolak; versi konten/rubric tercatat pada hasil.
- **Hasil aktual:** (belum dijalankan)
- **Bukti:** (belum ada)
- **Outcome:** (belum dinilai)
- **Defect / Retest:** - / -
- **Pemilik keputusan:** Researcher (interpretasi hasil) + Technical Operator (isolasi akses)
- **Batas privasi:** Own results only; no cross-student access; no raw audio in result detail.
- **Label status:** PROPOSED

### UAT-ST-11 — Verifikasi konsistensi UI Bahasa Indonesia dan English, konten latihan tetap English, serta keterbacaan pada 320px dan 200% zoom.

- **Peran:** Student (Mahasiswa)
- **Cakupan:** P24-A16 (P21, P22)
- **Ketergantungan Run 4/5:** Run 5 dependency (P19 browser compatibility, P22 UX/accessibility); Run 4 dependency (P21 diagnostics). Physical devices pending.
- **Prasyarat:** Pemilih bahasa tersedia; tampilan Dark default dan Light tersedia di Account Settings.
- **Lingkungan:** Perangkat mobile dan desktop fisik; browser sesuai matriks P19.
- **Data uji:** Synthetic content bilingual untuk UI; exercise reference text English.
- **Langkah:**
  1. Ganti bahasa UI ke Bahasa Indonesia dan periksa /app, /app/learning, /app/history, /app/settings.
  2. Ganti ke English dan bandingkan label serta pesan kesalahan.
  3. Periksa teks latihan tetap English pada kedua locale.
  4. Periksa kontras, fokus keyboard, 320px, dan 200% zoom; ubah penampilan di /app/settings lalu muat ulang.
- **Hasil diharapkan:** Seluruh label dan pesan status mengikuti locale aktif; isi latihan tidak berubah bahasa; tidak ada teks terpotong pada 320px/200%; preferensi penampilan tersimpan untuk akun dan tidak muncul di halaman publik/auth/email.
- **Hasil aktual:** (belum dijalankan)
- **Bukti:** (belum ada)
- **Outcome:** (belum dinilai)
- **Defect / Retest:** - / -
- **Pemilik keputusan:** Lecturer (bahasa UI) + Technical Operator (aksesibilitas)
- **Batas privasi:** No real participant data; mock/synthetic content only.
- **Label status:** PROPOSED

## Catatan pengisian hasil

- Kolom Hasil aktual, Bukti, dan Outcome sengaja kosong pada Run 6A; isi hanya saat Run 6B berjalan dengan bukti tanpa data pribadi.
- Jika rubric/formula belum disetujui, catat status `WITHHELD` atau `PENDING` sesuai perilaku aplikasi; jangan mengarang angka.
- Jangan menyimpan rekaman suara mentah atau transkrip peserta dalam bukti.
