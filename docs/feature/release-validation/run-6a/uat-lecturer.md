# UAT Skenario Dosen (Lecturer) — Run 6A

> Status: `PROPOSED` | Bahasa: Bahasa Indonesia | Konten latihan: English | Akun sintetis hanya.
> Peran Lecturer tidak pernah diberikan melalui registrasi publik.

| ID | Audiens | Peran | P24 / Roadmap | Tujuan | Status |
| --- | --- | --- | --- | --- | --- |
| UAT-LC-01 | Lecturer | Lecturer (Dosen) | P24-A04 / P01, P16 | Verifikasi login, akses /admin, pembuatan dan penerbitan Unit, Skenario, serta aktivitas dengan kontrol konten siap/draft/invalid. | PROPOSED |
| UAT-LC-02 | Lecturer | Lecturer (Dosen) | P24-A14 / P07, P08, P16 | Verifikasi kebijakan kesiapan akademik, penolakan konten real dengan konfigurasi synthetic, dan penyegelan konfigurasi versi persis satu kali. | PROPOSED |
| UAT-LC-03 | Lecturer | Lecturer (Dosen) | P24-A15 / P10, P11, P16 | Verifikasi pengelolaan bank soal Catch the Point, kunci jawaban, pool teks Language Boost, dan unggahan aset audio/gambar. | PROPOSED |
| UAT-LC-04 | Lecturer | Lecturer (Dosen) | P24-A17 / P06, P15, P16 | Verifikasi monitor aktivitas dan statistik untuk Skenario, Unit, serta detail hasil Student tanpa kebocoran lintas akun. | PROPOSED |
| UAT-LC-05 | Lecturer | Lecturer (Dosen) | P24-A17 / P10, P11, P15 | Verifikasi manajemen pengguna, penangguhan/aktivasi akun, dan penolakan akses bagi akun nonaktif. | PROPOSED |

## Detail skenario

### UAT-LC-01 — Verifikasi login, akses /admin, pembuatan dan penerbitan Unit, Skenario, serta aktivitas dengan kontrol konten siap/draft/invalid.

- **Peran:** Lecturer (Dosen)
- **Cakupan:** P24-A04 (P01, P16)
- **Prasyarat:** Akun Lecturer sintetis disetujui operator; akun Student sintetis tersedia untuk penyemakan katalog; tidak ada data peserta nyata.
- **Lingkungan:** Environment UAT dengan penyimpanan aset mock disetujui bila O-11 masih terbuka.
- **Data uji:** [UAT SYNTHETIC] Unit dan Skenario berakhiran <run_id>; satu aktivitas sengaja tidak lengkap.
- **Langkah:**
  1. Masuk melalui /login dengan akun Lecturer, buka /admin.
  2. Buat Unit, Skenario, dan aktivitas di /admin/learning/content/[unitSlug] dengan awalan [UAT SYNTHETIC].
  3. Simpan draft, periksa ketidakhadirannya di katalog /app/learning milik Student.
  4. Lengkapi field wajib, publikasikan, lalu periksa kemunculannya pada katalog Student.
- **Hasil diharapkan:** Peran Lecturer hanya dapat diperoleh melalui provisioning resmi; hanya konten readiness penuh yang dapat dipublikasikan; draft tidak bocor ke Student; versi-terikat tercatat saat publikasi.
- **Hasil aktual:** (belum dijalankan)
- **Bukti:** (belum ada)
- **Outcome:** (belum dinilai)
- **Defect / Retest:** - / -
- **Pemilik keputusan:** Technical Operator (akun) + Lecturer (konten)
- **Batas privasi:** Synthetic content only; no participant data or real student records.
- **Label status:** PROPOSED

### UAT-LC-02 — Verifikasi kebijakan kesiapan akademik, penolakan konten real dengan konfigurasi synthetic, dan penyegelan konfigurasi versi persis satu kali.

- **Peran:** Lecturer (Dosen)
- **Cakupan:** P24-A14 (P07, P08, P16)
- **Prasyarat:** Konteks akademik tersedia; konfigurasi AI yang disegel serta rubric bersumber pada ADR-043/keputusan peneliti.
- **Lingkungan:** Environment UAT dengan mode AI disetujui; konten [SYNTHETIC] dan konten real uji disiapkan secara terpisah.
- **Data uji:** Synthetic content [SYNTHETIC] dan satu konten uji bertanda real tanpa kredensial penyedia nyata.
- **Langkah:**
  1. Buka /admin/learning/readiness dan periksa inventaris kesiapan.
  2. Publikasikan aktivitas [SYNTHETIC] tanpa aiConfigurationVersionId eksplisit.
  3. Coba publikasikan aktivitas real tanpa konfigurasi yang sah.
  4. Ubah konfigurasi sumber setelah publikasi lalu bandingkan versi terikat.
- **Hasil diharapkan:** Hanya konten [SYNTHETIC] yang mewarisi bundle synthetic; konten real gagal tertutup tanpa konfigurasi sah; versi konfigurasi/rubric tersegel saat publikasi dan tidak berubah oleh penyuntingan berikutnya.
- **Hasil aktual:** (belum dijalankan)
- **Bukti:** (belum ada)
- **Outcome:** (belum dinilai)
- **Defect / Retest:** - / -
- **Pemilik keputusan:** Researcher (O-01/O-02/O-07/O-08) + Technical Operator
- **Batas privasi:** No real provider calls or participant content; synthetic fixtures explicitly labeled.
- **Label status:** PROPOSED

### UAT-LC-03 — Verifikasi pengelolaan bank soal Catch the Point, kunci jawaban, pool teks Language Boost, dan unggahan aset audio/gambar.

- **Peran:** Lecturer (Dosen)
- **Cakupan:** P24-A15 (P10, P11, P16)
- **Prasyarat:** Unit dan Skenario aktif; izin unggah aset mock tersedia; kunci Boolean kanonik disetujui bila konten real diuji.
- **Lingkungan:** Environment UAT dengan LocalMockAssetStorage/MockTtsGenerator bila O-11 masih terbuka.
- **Data uji:** Synthetic question pool minimal 5 eligible; 13 kunci penjelasan uji negatif; 3 referensi vocab; berkas audio sintetis.
- **Langkah:**
  1. Buka /admin/learning/content/[unitSlug] dan kelola item Catch the Point serta kunci jawabannya.
  2. Coba simpan kunci Boolean ekspositori yang tidak kanonik.
  3. Kelola pool teks Language Boost pada /admin/learning/vocab-pool.
  4. Unggah aset di /admin/learning/assets dan putar kembali untuk memeriksa ketersediaan.
- **Hasil diharapkan:** Bank soal dan pool vocab tersimpan dengan kunci dan referensi yang benar; kunci yang tidak dapat dinormalisasi gagal tertutup, bukan dianggap salah; aset dapat diputar atau mengembalikan pesan kegagalan jelas; tidak ada kunci yang bocor ke klien Student.
- **Hasil aktual:** (belum dijalankan)
- **Bukti:** (belum ada)
- **Outcome:** (belum dinilai)
- **Defect / Retest:** - / -
- **Pemilik keputusan:** Researcher (format kunci, daftar referensi) + Lecturer
- **Batas privasi:** No participant voice or real media; mock storage reset behavior documented.
- **Label status:** PROPOSED

### UAT-LC-04 — Verifikasi monitor aktivitas dan statistik untuk Skenario, Unit, serta detail hasil Student tanpa kebocoran lintas akun.

- **Peran:** Lecturer (Dosen)
- **Cakupan:** P24-A17 (P06, P15, P16)
- **Prasyarat:** Beberapa sesi Student sintetis dengan status berbeda; data statistik tersedia di /admin.
- **Lingkungan:** Environment UAT dengan akun Student dan Lecturer sintetis terpisah.
- **Data uji:** Synthetic students A dan B; sesi selesai, withheld, failed, dan cancelled.
- **Langkah:**
  1. Buka /admin, /admin/learning, /admin/scenarios/[scenarioSlug], dan /admin/results/[sessionSlug].
  2. Periksa statistik Skenario/Unit serta detail hasil Student A.
  3. Amati pembaruan statistik setelah penilaian sesi selesai.
  4. Coba buka detail hasil Student B dari akun Student A.
- **Hasil diharapkan:** Statistik dan detail hasil hanya menampilkan data yang diizinkan, konsisten dengan status terminal, tanpa skor rekaan untuk hasil withheld/failed; akses lintas Student ditolak; tidak ada agregasi nilai gabungan lintas aktivitas.
- **Hasil aktual:** (belum dijalankan)
- **Bukti:** (belum ada)
- **Outcome:** (belum dinilai)
- **Defect / Retest:** - / -
- **Pemilik keputusan:** Technical Operator (otorisasi) + Researcher (interpretasi statistik)
- **Batas privasi:** Synthetic student records only; no real participant identity or voice.
- **Label status:** PROPOSED

### UAT-LC-05 — Verifikasi manajemen pengguna, penangguhan/aktivasi akun, dan penolakan akses bagi akun nonaktif.

- **Peran:** Lecturer (Dosen)
- **Cakupan:** P24-A17 (P10, P11, P15)
- **Prasyarat:** Dua akun Student sintetis aktif dengan sesi uji minimal.
- **Lingkungan:** Environment UAT dengan endpoint /admin/users dan /admin/users/[userSlug].
- **Data uji:** Synthetic student suspend-target@example.test; bukan akun peserta nyata.
- **Langkah:**
  1. Buka /admin/users lalu /admin/users/[userSlug] untuk Student A.
  2. Tangguhkan akun A, lalu coba akses /app dengan akun A.
  3. Aktifkan kembali akun A dan periksa pemulihan akses.
  4. Coba mengubah peran akun Student menjadi Lecturer melalui UI publik atau endpoint admin.
- **Hasil diharapkan:** Penangguhan langsung mencabut akses dan ditegakkan di server; aktivasi memulihkan akses; tidak ada jalur publik/UI yang mengeskalasi Student ke Lecturer.
- **Hasil aktual:** (belum dijalankan)
- **Bukti:** (belum ada)
- **Outcome:** (belum dinilai)
- **Defect / Retest:** - / -
- **Pemilik keputusan:** Technical Operator (kebijakan akun)
- **Batas privasi:** Synthetic accounts only; no real participant account suspension.
- **Label status:** PROPOSED

## Catatan pengisian hasil

- Kolom Hasil aktual, Bukti, dan Outcome sengaja kosong pada Run 6A; isi hanya saat Run 6B berjalan.
- Awali semua konten uji dengan `[UAT SYNTHETIC]` dan akhiran `<run_id>` agar mudah dibersihkan.
- Jangan menaikkan peran Student ke Lecturer atau memakai data mahasiswa nyata.
