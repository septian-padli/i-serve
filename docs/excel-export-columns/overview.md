# Sheet: Overview

**Muncul di:** laporan semua sesi (index).

## Untuk apa

Memberi gambaran keseluruhan sebelum membaca data rinci: berapa sesi dan mahasiswa yang tercakup, bagaimana status sesinya, serta ringkasan skor dan hasil per aktivitas.

Sheet ini berisi beberapa tabel yang tersusun ke bawah. Semua angkanya dihitung saat file dibuat, dari sesi yang lolos filter.

## 1. Keterangan ekspor

| Kolom di Excel        | Artinya                           | Untuk apa                                    | Diambil dari                  | Bisa kosong jika |
| --------------------- | --------------------------------- | -------------------------------------------- | ----------------------------- | ---------------- |
| Exported at           | Waktu file dibuat                 | Mengetahui kapan potret data diambil         | Jam server saat mengunduh     | Tidak pernah     |
| Time zone             | Zona waktu semua tanggal di file  | Membaca jam dengan benar                     | Pengaturan akun Lecturer      | Tidak pernah     |
| Scope                 | `Bulk`, yaitu banyak sesi         | Membedakan dari laporan satu sesi            | Jenis unduhan                 | Tidak pernah     |
| Eligible sessions     | Jumlah sesi yang masuk file       | Ukuran data                                  | Dihitung                      | Tidak pernah     |
| Unique participants   | Jumlah mahasiswa berbeda          | Membedakan banyak sesi dari banyak mahasiswa | Dihitung dari Participant Ref | Tidak pernah     |
| Student name release  | Apakah nama mahasiswa ditampilkan | Menjelaskan kolom nama yang kosong           | Pengaturan server             | Tidak pernah     |
| Question text release | Apakah teks soal ditampilkan      | Menjelaskan kolom soal yang kosong           | Pengaturan server             | Tidak pernah     |

## 2. Applied filters

Tabel dua kolom (**Filter**, **Applied value**) yang mencatat filter saat mengunduh. Gunanya agar file dapat ditafsirkan ulang di kemudian hari. `Not applied` berarti filter tidak dipakai.

| Filter                                | Artinya                                                                                                         |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Unit slug, Scenario slug              | Kode unit dan skenario yang dipilih                                                                             |
| Activity type                         | Jenis aktivitas (`conversation` = Meet the Guest, `activity` = Catch the Point, `vocab_focus` = Language Boost) |
| From, To                              | Batas tanggal **pembuatan** sesi. _From_ ikut dihitung, _To_ tidak ikut                                         |
| Interaction status, Assessment status | Status yang dipilih                                                                                             |
| Student filter, Search filter         | Hanya ditandai `Applied`; isi filternya tidak ditulis demi privasi                                              |

## 3. Activity overview

Satu baris per aktivitas.

| Kolom di Excel                                                               | Artinya                                        | Untuk apa                                         | Diambil dari               | Bisa kosong jika      |
| ---------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------- | -------------------------- | --------------------- |
| Activity                                                                     | Nama aktivitas                                 | Identitas baris                                   | Data sesi                  | Tidak pernah          |
| Sessions                                                                     | Jumlah sesi aktivitas itu                      | Ukuran data                                       | Dihitung                   | Tidak pernah          |
| Unique participants                                                          | Jumlah mahasiswa berbeda                       | Cakupan peserta                                   | Dihitung                   | Tidak pernah          |
| Interaction: created, active, interrupted, finished, failed, cancelled       | Jumlah sesi per status pengerjaan              | Melihat berapa latihan yang selesai atau terhenti | Status sesi                | Tidak pernah (bisa 0) |
| Assessment: pending, processing, completed, withheld, failed, not_applicable | Jumlah sesi per status penilaian               | Melihat berapa sesi yang sudah punya hasil        | Hasil penilaian            | Tidak pernah (bisa 0) |
| Assessment: not recorded                                                     | Sesi tanpa catatan penilaian                   | Memisahkan "belum ada catatan" dari "gagal"       | Dihitung                   | Tidak pernah (bisa 0) |
| Duration N                                                                   | Jumlah sesi yang punya waktu mulai dan selesai | Penyebut rata-rata durasi                         | Dihitung                   | Tidak pernah          |
| Average duration (s)                                                         | Rata-rata durasi dalam detik                   | Gambaran lama latihan                             | Jumlah durasi ÷ Duration N | Duration N = 0        |

Arti setiap status dijelaskan di [session-summary.md](session-summary.md).

## 4. Score statistics by activity and score scale

Satu baris per kombinasi aktivitas, rubrik, versi rubrik, rumus, dan skala skor. **Skor dari rubrik atau skala yang berbeda sengaja tidak digabung**, sehingga satu aktivitas bisa memiliki lebih dari satu baris.

| Kolom di Excel                           | Artinya                                                                | Untuk apa                                       | Diambil dari               | Bisa kosong jika                                  |
| ---------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------- | -------------------------- | ------------------------------------------------- |
| Activity                                 | Nama aktivitas; diberi keterangan rubrik jika barisnya lebih dari satu | Identitas baris                                 | Data sesi                  | Tidak pernah                                      |
| Rubric key, Rubric label, Rubric version | Rubrik yang dipakai                                                    | Menjaga perbandingan tetap setara               | Konfigurasi penilaian sesi | Rubrik tidak tercatat                             |
| Formula key                              | Rumus skor                                                             | Menandai cara skor dihitung                     | Rubrik                     | Tidak ada rumus tercatat (umumnya Language Boost) |
| Score scale                              | Rentang skor, misalnya 0–100                                           | Membaca besaran skor                            | Rubrik                     | Tertulis `Not recorded`                           |
| Scored N                                 | Sesi dengan penilaian `completed` dan punya skor akhir                 | Penyebut statistik                              | Dihitung                   | Tidak pernah                                      |
| Mean                                     | Rata-rata skor akhir                                                   | Pusat data                                      | Dihitung                   | Scored N = 0                                      |
| Median                                   | Nilai tengah                                                           | Pusat data yang tidak terpengaruh nilai ekstrem | Dihitung                   | Scored N = 0                                      |
| Min, Max                                 | Skor terendah dan tertinggi                                            | Rentang data                                    | Dihitung                   | Scored N = 0                                      |
| Sample SD                                | Simpangan baku sampel (pembagi N−1)                                    | Sebaran skor                                    | Dihitung                   | Scored N kurang dari 2                            |

## 5. CEFR level counts

| Kolom di Excel                                  | Artinya                       | Untuk apa                             | Diambil dari                           | Bisa kosong jika      |
| ----------------------------------------------- | ----------------------------- | ------------------------------------- | -------------------------------------- | --------------------- |
| CEFR level                                      | A1 sampai C2, dan baris Total | Identitas baris                       | Tetap                                  | Tidak pernah          |
| Meet the Guest, Catch the Point, Language Boost | Jumlah sesi pada level itu    | Sebaran perkiraan level per aktivitas | Penilaian `completed` yang punya level | Tidak pernah (bisa 0) |
| Total                                           | Jumlah semua aktivitas        | Ringkasan                             | Dihitung                               | Tidak pernah          |

Language Boost tidak menghasilkan level CEFR dari proses penilaiannya, sehingga kolomnya diharapkan bernilai 0. Penghitungan ini berdasarkan sesi, bukan mahasiswa: satu mahasiswa dengan tiga sesi dihitung tiga kali.

## 6. Dimension means

Satu baris per aktivitas, kriteria, rubrik, dan versi rubrik.

| Kolom di Excel                | Artinya                                         | Untuk apa                                    | Diambil dari            | Bisa kosong jika                 |
| ----------------------------- | ----------------------------------------------- | -------------------------------------------- | ----------------------- | -------------------------------- |
| Activity                      | Aktivitas                                       | Identitas baris                              | Data sesi               | Tidak pernah                     |
| Criterion key, Criterion name | Kode dan nama dimensi penilaian                 | Identitas baris                              | Rubrik                  | Tidak pernah                     |
| Rubric key, Rubric version    | Rubrik yang dipakai                             | Mencegah penggabungan rubrik berbeda         | Penilaian               | Tidak tercatat                   |
| Rated N                       | Jumlah penilaian dimensi yang berstatus `rated` | Penyebut rata-rata                           | Dihitung                | Tidak pernah                     |
| Mean rating                   | Rata-rata rating (skala 1–6)                    | Melihat dimensi yang relatif kuat atau lemah | Jumlah rating ÷ Rated N | Tidak ada baris jika Rated N = 0 |

Dimensi yang tidak dapat dinilai (`ne`), tidak berlaku, atau berasal dari penilaian yang belum `completed` tidak dihitung.

## 7. Comprehension accuracy (Catch the Point)

| Kolom di Excel             | Artinya                             | Untuk apa              | Diambil dari              | Bisa kosong jika      |
| -------------------------- | ----------------------------------- | ---------------------- | ------------------------- | --------------------- |
| Accepted Boolean correct   | Soal Benar/Salah yang dijawab benar | Pemahaman              | Hasil pemeriksaan jawaban | Tidak pernah (bisa 0) |
| Accepted Boolean incorrect | Soal Benar/Salah yang dijawab salah | Pemahaman              | Hasil pemeriksaan jawaban | Tidak pernah (bisa 0) |
| Comprehension N            | Benar + salah                       | Penyebut akurasi       | Dihitung                  | Tidak pernah          |
| Comprehension accuracy     | Benar ÷ Comprehension N             | Proporsi jawaban benar | Dihitung                  | Comprehension N = 0   |

Jawaban lisan yang diterima tidak dianggap sebagai jawaban benar. Angka ini terpisah dari skor berbicara.

## 8. Vocabulary item outcomes (Language Boost)

| Kolom di Excel            | Artinya                                                                                | Untuk apa                                | Diambil dari | Bisa kosong jika      |
| ------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------- | ------------ | --------------------- |
| Graded items N            | Item berstatus passed, exhausted, atau failed yang percobaan terpilihnya sudah dinilai | Penyebut tingkat lulus                   | Dihitung     | Tidak pernah          |
| Passed items N            | Dari Graded items, yang percobaan terpilihnya mencapai ambang                          | Keberhasilan                             | Dihitung     | Tidak pernah          |
| Not passed items N        | Graded − Passed                                                                        | Kegagalan                                | Dihitung     | Tidak pernah          |
| Item pass rate            | Passed ÷ Graded                                                                        | Tingkat lulus akhir                      | Dihitung     | Graded items N = 0    |
| First-attempt N           | Item yang punya hasil percobaan akademik pertama                                       | Penyebut                                 | Dihitung     | Tidak pernah          |
| First-attempt passed N    | Item yang lulus pada percobaan pertama                                                 | Kemampuan sebelum mengulang              | Dihitung     | Tidak pernah          |
| First-attempt pass rate   | First-attempt passed ÷ First-attempt N                                                 | Membandingkan dengan tingkat lulus akhir | Dihitung     | First-attempt N = 0   |
| Attempted items N         | Item dengan minimal satu percobaan dinilai                                             | Penyebut rata-rata percobaan             | Dihitung     | Tidak pernah          |
| Academic attempts         | Total percobaan akademik yang dinilai                                                  | Banyaknya latihan ulang                  | Dihitung     | Tidak pernah          |
| Average academic attempts | Academic attempts ÷ Attempted items                                                    | Rata-rata percobaan per item             | Dihitung     | Attempted items N = 0 |

Item yang dilewati (`skipped`) tidak masuk penyebut tingkat lulus.

## 9. Metric definitions and denominators

Tabel tiga kolom (**Metric**, **Definition**, **Denominator / N**) berbahasa Inggris yang mencatat definisi perhitungan di dalam file itu sendiri.

## 10. Charts

| Grafik                 | Isi                                    | Muncul jika                     |
| ---------------------- | -------------------------------------- | ------------------------------- |
| Mean score by activity | Kolom _Mean_ dari tabel statistik skor | Ada minimal satu rata-rata skor |
| CEFR counts            | Kolom _Total_ per level                | Ada minimal satu sesi berlevel  |

## Perhatikan saat membaca

Contoh: `Sessions = 2` dengan `Unique participants = 1` berarti dua sesi milik satu mahasiswa. Sesi dari mahasiswa yang sama tidak independen, sehingga perlu dipertimbangkan sebelum memakai rata-rata per sesi dalam analisis.
