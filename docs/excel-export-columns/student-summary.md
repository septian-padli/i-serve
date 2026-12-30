# Sheet: Student Summary

**Muncul di:** laporan semua sesi (index).

## Untuk apa

Melihat capaian dan keaktifan tiap mahasiswa pada tiap aktivitas, tanpa harus menjumlahkan baris sesi secara manual.

**Satu baris = satu mahasiswa × satu aktivitas.** Mahasiswa yang mengerjakan tiga aktivitas memiliki tiga baris. Ringkasan hanya mencakup sesi yang lolos filter unduhan.

Semua kolom hitungan dibuat saat file dibuat.

## Identitas

| Kolom di Excel  | Artinya                | Untuk apa                       | Diambil dari       | Bisa kosong jika   |
| --------------- | ---------------------- | ------------------------------- | ------------------ | ------------------ |
| Participant Ref | Kode samaran mahasiswa | Menghubungkan dengan sheet lain | Dibuat saat ekspor | Tidak pernah       |
| Student name    | Nama mahasiswa         | Identifikasi oleh Lecturer      | Akun mahasiswa     | Nama tidak dirilis |
| Activity        | Aktivitas              | Identitas baris                 | Data sesi          | Tidak pernah       |
| Sessions        | Jumlah sesi            | Keaktifan                       | Dihitung           | Tidak pernah       |

## Status

| Kolom di Excel                                                                             | Artinya                           | Untuk apa                              | Diambil dari    | Bisa kosong jika      |
| ------------------------------------------------------------------------------------------ | --------------------------------- | -------------------------------------- | --------------- | --------------------- |
| Interaction: created, active, interrupted, finished, failed, cancelled                     | Jumlah sesi per status pengerjaan | Mengetahui sesi yang tidak selesai     | Status sesi     | Tidak pernah (bisa 0) |
| Assessment: pending, processing, completed, withheld, failed, not applicable, not recorded | Jumlah sesi per status penilaian  | Mengetahui sesi yang belum punya hasil | Hasil penilaian | Tidak pernah (bisa 0) |

## Skor

| Kolom di Excel | Artinya                                                                   | Untuk apa                 | Diambil dari | Bisa kosong jika                            |
| -------------- | ------------------------------------------------------------------------- | ------------------------- | ------------ | ------------------------------------------- |
| Scored N       | Sesi `completed` yang punya skor akhir                                    | Penyebut statistik        | Dihitung     | Tidak pernah                                |
| Score scale    | Rentang skor; `Mixed (not pooled)` jika rubrik atau skalanya berbeda-beda | Membaca besaran skor      | Rubrik       | Tidak ada sesi bernilai                     |
| Mean, Median   | Rata-rata dan nilai tengah skor akhir                                     | Capaian tipikal mahasiswa | Dihitung     | Scored N = 0 atau rubrik campuran           |
| Min, Max       | Skor terendah dan tertinggi                                               | Rentang capaian           | Dihitung     | Scored N = 0 atau rubrik campuran           |
| Sample SD      | Simpangan baku sampel (N−1)                                               | Konsistensi antar-sesi    | Dihitung     | Scored N kurang dari 2 atau rubrik campuran |

## Waktu

| Kolom di Excel       | Artinya                             | Untuk apa               | Diambil dari                          | Bisa kosong jika         |
| -------------------- | ----------------------------------- | ----------------------- | ------------------------------------- | ------------------------ |
| Total duration (s)   | Jumlah durasi sesi dalam detik      | Lama latihan            | Dihitung dari waktu mulai dan selesai | Tidak ada sesi berdurasi |
| Average duration (s) | Total ÷ Duration N                  | Lama rata-rata per sesi | Dihitung                              | Duration N = 0           |
| Duration N           | Sesi yang punya durasi              | Penyebut                | Dihitung                              | Tidak pernah             |
| First activity date  | Tanggal pembuatan sesi paling awal  | Awal periode latihan    | Data sesi                             | Tidak pernah             |
| Last activity date   | Tanggal pembuatan sesi paling akhir | Akhir periode latihan   | Data sesi                             | Tidak pernah             |

## Pemahaman (hanya Catch the Point)

| Kolom di Excel                     | Artinya                                  | Untuk apa      | Diambil dari        | Bisa kosong jika                  |
| ---------------------------------- | ---------------------------------------- | -------------- | ------------------- | --------------------------------- |
| Boolean correct, Boolean incorrect | Jawaban Benar/Salah yang benar dan salah | Pemahaman      | Pemeriksaan jawaban | Aktivitas bukan Catch the Point   |
| Boolean N                          | Benar + salah                            | Penyebut       | Dihitung            | Aktivitas bukan Catch the Point   |
| Comprehension accuracy             | Boolean correct ÷ Boolean N              | Proporsi benar | Dihitung            | Boolean N = 0 atau aktivitas lain |

## Pengukuran suara (semua aktivitas)

| Kolom di Excel                 | Artinya                        | Untuk apa                                 | Diambil dari         | Bisa kosong jika      |
| ------------------------------ | ------------------------------ | ----------------------------------------- | -------------------- | --------------------- |
| Pronunciation measurements     | Jumlah hasil pengukuran suara  | Ketersediaan data suara                   | Hasil analisis suara | Tidak pernah (bisa 0) |
| Pronunciation valid            | Pengukuran yang berhasil       | Data yang dapat dipakai                   | Status pengukuran    | Tidak pernah (bisa 0) |
| Pronunciation insufficient     | Suara tidak cukup untuk diukur | Kualitas rekaman                          | Status pengukuran    | Tidak pernah (bisa 0) |
| Pronunciation technical failed | Gagal karena masalah teknis    | Memisahkan gangguan sistem dari kemampuan | Status pengukuran    | Tidak pernah (bisa 0) |

Kolom-kolom ini menghitung **jumlah** pengukuran, bukan nilai pengucapan. Nilainya ada di [speech-metrics.md](speech-metrics.md).

## Kosakata (hanya Language Boost)

| Kolom di Excel            | Artinya                                                      | Untuk apa           | Diambil dari | Bisa kosong jika      |
| ------------------------- | ------------------------------------------------------------ | ------------------- | ------------ | --------------------- |
| Graded items N            | Item dengan status akhir dan percobaan terpilih yang dinilai | Penyebut            | Dihitung     | Aktivitas lain        |
| Passed items N            | Item yang mencapai ambang                                    | Keberhasilan        | Dihitung     | Aktivitas lain        |
| Item pass rate            | Passed ÷ Graded                                              | Tingkat lulus       | Dihitung     | Graded items N = 0    |
| Attempted items N         | Item yang pernah dicoba dan dinilai                          | Penyebut rata-rata  | Dihitung     | Aktivitas lain        |
| Average academic attempts | Percobaan akademik ÷ Attempted items                         | Kebutuhan mengulang | Dihitung     | Attempted items N = 0 |

## Perhatikan saat membaca

- Kata atau kalimat yang sama yang dilatih pada dua sesi berbeda dihitung sebagai dua item.
- Contoh: `Sessions = 2` dan `Scored N = 1` berarti rata-rata hanya berasal dari satu sesi.
- _Participant Ref_ berubah pada unduhan berikutnya, sehingga tidak dapat dipakai untuk mengikuti mahasiswa antar-file.
