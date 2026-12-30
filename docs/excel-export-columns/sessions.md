# Sheet: Sessions

**Muncul di:** laporan semua sesi (index).

## Untuk apa

Data rinci per sesi. Sheet ini menjadi dasar untuk menyaring, mengurutkan, atau menganalisis sesi satu per satu.

**Satu baris = satu sesi.** Urutan awal: sesi terbaru di atas. Baris judul dibekukan dan memiliki tombol filter.

Kolomnya sama dengan isi [Session Summary](session-summary.md) pada laporan satu sesi, tetapi disusun mendatar. Arti setiap nilai status dijelaskan di sana.

## Identitas dan konten

| Kolom di Excel                | Artinya                 | Untuk apa                                                  | Diambil dari                     | Bisa kosong jika   |
| ----------------------------- | ----------------------- | ---------------------------------------------------------- | -------------------------------- | ------------------ |
| Session Ref                   | Kode samaran sesi       | Menghubungkan dengan Dimensions, Responses, Speech Metrics | Dibuat saat ekspor               | Tidak pernah       |
| Participant Ref               | Kode samaran mahasiswa  | Mengelompokkan per mahasiswa                               | Dibuat saat ekspor               | Tidak pernah       |
| Student name                  | Nama mahasiswa          | Identifikasi                                               | Akun mahasiswa                   | Nama tidak dirilis |
| Activity                      | Aktivitas               | Pengelompokan                                              | Data sesi                        | Tidak pernah       |
| Unit slug, Unit title         | Kode dan judul unit     | Mengetahui materi                                          | Versi unit yang dipakai sesi     | Tidak pernah       |
| Scenario slug, Scenario title | Kode dan judul skenario | Mengetahui situasi latihan                                 | Versi skenario yang dipakai sesi | Tidak pernah       |

_Slug_ adalah kode pendek untuk mengenali unit atau skenario di dalam sistem.

## Waktu

| Kolom di Excel | Artinya                     | Untuk apa                                    | Diambil dari    | Bisa kosong jika        |
| -------------- | --------------------------- | -------------------------------------------- | --------------- | ----------------------- |
| Created at     | Sesi dibuat                 | Urutan kronologis                            | Data sesi       | Tidak pernah            |
| Started at     | Latihan dimulai             | Waktu latihan                                | Data sesi       | Belum dimulai           |
| Ended at       | Latihan berakhir            | Waktu latihan                                | Data sesi       | Belum berakhir          |
| Assessed at    | Penilaian selesai           | Membedakan waktu latihan dan waktu penilaian | Hasil penilaian | Belum dinilai           |
| Duration (s)   | Ended − Started dalam detik | Lama latihan                                 | Dihitung        | Salah satu waktu kosong |

## Status dan skor

| Kolom di Excel     | Artinya                           | Untuk apa                        | Diambil dari    | Bisa kosong jika                       |
| ------------------ | --------------------------------- | -------------------------------- | --------------- | -------------------------------------- |
| Interaction status | Status pengerjaan                 | Mengetahui apakah selesai        | Data sesi       | Tidak pernah                           |
| End reason         | Cara sesi berakhir                | Konteks penghentian              | Data sesi       | Belum berakhir                         |
| Assessment status  | Status penilaian                  | Mengetahui ketersediaan hasil    | Hasil penilaian | Belum ada catatan penilaian            |
| Final score        | Skor akhir                        | Capaian utama sesi               | Hasil penilaian | Status bukan `completed`               |
| Weighted mean      | Rata-rata berbobot pada skala 1–6 | Dasar penentuan level CEFR       | Hasil penilaian | Belum `completed`, atau Language Boost |
| Estimated CEFR     | Perkiraan level                   | Tingkat kemampuan pada tugas itu | Hasil penilaian | Belum `completed`, atau Language Boost |

Rumusnya dijelaskan di [session-summary.md](session-summary.md#scores).

## Hitungan per aktivitas

| Kolom di Excel                                                        | Artinya                               | Untuk apa                     | Diambil dari        | Bisa kosong jika      |
| --------------------------------------------------------------------- | ------------------------------------- | ----------------------------- | ------------------- | --------------------- |
| Question count                                                        | Jumlah soal dalam sesi                | Kelengkapan                   | Daftar soal sesi    | Bukan Catch the Point |
| Accepted count                                                        | Jumlah jawaban yang diterima sistem   | Kelengkapan                   | Status jawaban      | Bukan Catch the Point |
| Boolean correct, Boolean incorrect                                    | Hasil soal Benar/Salah                | Pemahaman                     | Pemeriksaan jawaban | Bukan Catch the Point |
| Item status: pending, in progress, passed, exhausted, failed, skipped | Jumlah item per status                | Perkembangan latihan kosakata | Data item sesi      | Bukan Language Boost  |
| Academic attempts                                                     | Total percobaan akademik yang dinilai | Banyaknya latihan ulang       | Dihitung            | Bukan Language Boost  |
| Vocab item count                                                      | Jumlah item dalam sesi                | Ukuran latihan                | Data item sesi      | Bukan Language Boost  |

"Diterima" berarti jawaban tercatat sah, **bukan** berarti jawabannya benar.

## Umpan balik

| Kolom di Excel    | Artinya                            | Untuk apa                | Diambil dari                 | Bisa kosong jika                     |
| ----------------- | ---------------------------------- | ------------------------ | ---------------------------- | ------------------------------------ |
| Feedback status   | Status pembuatan umpan balik       | Ketersediaan umpan balik | Hasil penilaian              | Belum ada catatan penilaian          |
| Feedback language | `en` atau `id`                     | Bahasa umpan balik       | Hasil penilaian              | Belum ada umpan balik                |
| Overall feedback  | Umpan balik keseluruhan, teks asli | Bahan kualitatif         | Dihasilkan AI saat penilaian | Status umpan balik bukan `completed` |

## Versi konfigurasi

Kolom ini mencatat versi yang berlaku **saat sesi dikerjakan**, sehingga sesi lama tetap dapat ditelusuri setelah materi atau rubrik diubah.

| Kolom di Excel                           | Artinya                       | Untuk apa                                  | Diambil dari          | Bisa kosong jika          |
| ---------------------------------------- | ----------------------------- | ------------------------------------------ | --------------------- | ------------------------- |
| Unit version, Scenario version           | Versi materi                  | Membandingkan sesi dengan materi yang sama | Versi materi sesi     | Tidak pernah              |
| Configuration version                    | Versi pengaturan aktivitas    | Keterlacakan                               | Konfigurasi aktivitas | Tidak pernah              |
| AI configuration version                 | Versi pengaturan penilaian AI | Keterlacakan metode penilaian              | Konfigurasi AI        | Sesi tanpa konfigurasi AI |
| Rubric key, Rubric label, Rubric version | Rubrik yang dipakai           | Kesetaraan perbandingan                    | Rubrik                | Rubrik tidak tercatat     |
| Formula key                              | Rumus skor                    | Keterlacakan rumus                         | Rubrik                | Tidak ada rumus tercatat  |
| Score min, Score max                     | Rentang skor                  | Membaca skor                               | Rubrik                | Tidak tercatat            |

## Perhatikan saat membaca

- Saring `Assessment status = completed` sebelum menghitung statistik skor.
- Jangan menggabungkan skor dari _Rubric key_, _Rubric version_, atau rentang skor yang berbeda.
- Contoh: `Interaction status = active` berarti sesi belum ditutup, meskipun sebagian datanya sudah ada.
