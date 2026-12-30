# Panduan Membaca Ekspor Excel i-serve

Dokumen ini menjelaskan isi file Excel yang diunduh Lecturer: arti setiap sheet dan kolom, kegunaannya, asal datanya, dan cara angkanya dihitung. Nama sheet dan nama kolom ditulis dalam bahasa Inggris, sama persis dengan yang ada di file Excel.

## Status penting sebelum mengutip angka

- **Semua akun Lecturer dapat mengunduh semua sesi**, baik data contoh bawaan sistem maupun percobaan yang benar-benar dikerjakan di aplikasi, selama fitur ekspor diaktifkan di server.
- **File tidak menandai mana data contoh dan mana data asli.** Sebelum memakai angka untuk penelitian, pastikan data contoh tidak ikut terhitung.
- **File dapat memuat nama, skor, dan umpan balik mahasiswa.** Simpan dan bagikan secara terbatas. Persetujuan penelitian dan privasi untuk penggunaan data ini belum tercatat.
- **Aturan penilaian masih bersifat sementara.** Bobot rubrik, batas level CEFR, rumus skor pengucapan, dan ambang lulus belum divalidasi secara akademik dengan sampel yang dinilai manusia. Skor di file ini belum dapat diperlakukan sebagai hasil pengukuran yang tervalidasi.
- **CEFR yang ditampilkan adalah perkiraan** untuk tugas tersebut, bukan sertifikat CEFR resmi.
- Penjelasan "Untuk apa" menggambarkan kegunaan data dari sudut pandang pembacaan laporan. Penjelasan itu bukan aturan akademik yang sudah disetujui.

## Dua jenis unduhan

| Jenis              | Cara mengunduh                                                  | Isi                                                                                                         |
| ------------------ | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Semua sesi (index) | Halaman hasil, tombol **Ekspor Data** → **Unduh Excel (.xlsx)** | Semua sesi yang cocok dengan filter yang sedang dipakai. Maksimal 1.500 sesi; jika lebih, persempit filter. |
| Satu sesi (detail) | Halaman detail satu sesi, tombol **Unduh Laporan**              | Hanya sesi yang sedang dibuka.                                                                              |

Sesi milik peserta yang menarik persetujuan penelitiannya (_consent_) tidak ikut diekspor.

## Sheet di setiap laporan

| Sheet           | Index | Language Boost | Catch the Point | Meet the Guest | Penjelasan                               |
| --------------- | :---: | :------------: | :-------------: | :------------: | ---------------------------------------- |
| Overview        |   ✓   |                |                 |                | [overview.md](overview.md)               |
| Student Summary |   ✓   |                |                 |                | [student-summary.md](student-summary.md) |
| Sessions        |   ✓   |                |                 |                | [sessions.md](sessions.md)               |
| Session Summary |       |       ✓        |        ✓        |       ✓        | [session-summary.md](session-summary.md) |
| Dimensions      |   ✓   |                |        ✓        |       ✓        | [dimensions.md](dimensions.md)           |
| Responses       |   ✓   |       ✓        |        ✓        |                | [responses.md](responses.md)             |
| Speech Metrics  |   ✓   |       ✓        |        ✓        |       ✓        | [speech-metrics.md](speech-metrics.md)   |

Nomor di depan nama sheet (misalnya `01`, `02`) mengikuti urutan di masing-masing laporan.

## Tiga aktivitas

| Nama                | Isi latihan                                           | Yang dinilai                                                    |
| ------------------- | ----------------------------------------------------- | --------------------------------------------------------------- |
| **Meet the Guest**  | Percakapan lisan dengan tamu (AI)                     | Enam dimensi rubrik berbasis CEFR                               |
| **Catch the Point** | Lima soal: satu pilihan Benar/Salah dan jawaban lisan | Pemahaman (Benar/Salah) dilaporkan terpisah dari skor berbicara |
| **Language Boost**  | Membaca kata, frasa, atau kalimat acuan               | Pengucapan per item; tidak menghasilkan level CEFR              |

## Cara membaca

- **Sel kosong tidak sama dengan nol.** Sel kosong berarti nilainya tidak ada, tidak berlaku, tidak dapat dinilai, ditahan, belum selesai diproses, atau tidak dirilis. Angka `0` adalah nilai yang benar-benar tercatat.
- **Persentase** disimpan sebagai angka 0 sampai 1 dan ditampilkan sebagai persen. `1` berarti 100%.
- **Tanggal dan jam** mengikuti zona waktu pada pengaturan akun Lecturer yang mengunduh.
- **Nama mahasiswa dan teks soal** hanya muncul jika perilisannya diaktifkan di server.
- **Akhir sesi tidak menunjukkan keberhasilan.** Alasan sesi berakhir (_End reason_) tidak digunakan untuk menyimpulkan skor atau tercapainya tujuan.

## Session Ref dan Participant Ref

Keduanya adalah kode samaran pengganti identitas asli.

- Di dalam **satu file**, kode yang sama menunjuk sesi atau mahasiswa yang sama, sehingga dapat dipakai untuk menghubungkan antar-sheet.
- **Antar-file, kodenya berubah.** Setiap unduhan membuat kode baru. Kode ini tidak dapat dipakai untuk mencocokkan data dari dua unduhan.
- Kode ini bersifat samaran (_pseudonymous_), bukan anonim penuh. Jika kolom nama mahasiswa dirilis, identitas tetap terlihat.

## Istilah

| Istilah          | Arti                                                                              |
| ---------------- | --------------------------------------------------------------------------------- |
| Sesi             | Satu kali pengerjaan satu aktivitas oleh satu mahasiswa                           |
| Item / Position  | Satu soal atau satu kata/frasa; _Position_ adalah nomor urutnya dalam sesi        |
| Submission       | Setiap kiriman jawaban, termasuk yang gagal atau diulang                          |
| Academic attempt | Kiriman yang dihitung sebagai percobaan akademik; kegagalan teknis tidak dihitung |
| Rubrik           | Kriteria penilaian beserta bobotnya, disimpan per versi                           |
| N                | Jumlah data yang dipakai dalam suatu perhitungan                                  |
| CEFR             | Kerangka tingkat kemampuan bahasa: A1, A2, B1, B2, C1, C2                         |
