# Sheet: Session Summary

**Muncul di:** laporan satu sesi Language Boost, Catch the Point, dan Meet the Guest.

## Untuk apa

Satu halaman yang merangkum seluruh informasi tentang satu sesi: siapa, materi apa, kapan, hasilnya, dan umpan baliknya.

Sheet ini hanya memiliki **dua kolom**: kolom A berisi nama data, kolom B berisi nilainya. Tabel di bawah menjelaskan setiap baris, dikelompokkan sesuai blok di Excel.

## 1. Export context

| Baris di Excel        | Artinya                      | Untuk apa                    | Diambil dari             | Bisa kosong jika |
| --------------------- | ---------------------------- | ---------------------------- | ------------------------ | ---------------- |
| Exported at           | Waktu file dibuat            | Waktu pengambilan data       | Jam server               | Tidak pernah     |
| Time zone             | Zona waktu tanggal di file   | Membaca jam dengan benar     | Pengaturan akun Lecturer | Tidak pernah     |
| Scope                 | `Detail`, yaitu satu sesi    | Jenis laporan                | Jenis unduhan            | Tidak pernah     |
| Student name release  | Apakah nama ditampilkan      | Menjelaskan nama yang kosong | Pengaturan server        | Tidak pernah     |
| Question text release | Apakah teks soal ditampilkan | Menjelaskan soal yang kosong | Pengaturan server        | Tidak pernah     |

## 2. Session identity

| Baris di Excel                                  | Artinya                         | Untuk apa                                | Diambil dari             | Bisa kosong jika   |
| ----------------------------------------------- | ------------------------------- | ---------------------------------------- | ------------------------ | ------------------ |
| Session Ref, Participant Ref                    | Kode samaran sesi dan mahasiswa | Menghubungkan antar-sheet dalam file ini | Dibuat saat ekspor       | Tidak pernah       |
| Student name                                    | Nama mahasiswa                  | Identifikasi                             | Akun mahasiswa           | Nama tidak dirilis |
| Activity                                        | Aktivitas                       | Konteks                                  | Data sesi                | Tidak pernah       |
| Unit slug, Unit title, Unit version             | Unit materi dan versinya        | Keterlacakan materi                      | Materi yang dipakai sesi | Tidak pernah       |
| Scenario slug, Scenario title, Scenario version | Skenario dan versinya           | Keterlacakan situasi                     | Materi yang dipakai sesi | Tidak pernah       |
| Configuration version                           | Versi pengaturan aktivitas      | Keterlacakan                             | Konfigurasi aktivitas    | Tidak pernah       |
| AI configuration version                        | Versi pengaturan penilaian AI   | Keterlacakan metode                      | Konfigurasi AI           | Tidak tercatat     |
| Rubric key, Rubric label, Rubric version        | Rubrik yang dipakai             | Dasar penilaian                          | Rubrik                   | Tidak tercatat     |
| Formula key, Score min, Score max               | Rumus dan rentang skor          | Membaca skor                             | Rubrik                   | Tidak tercatat     |

## 3. Status and timing

| Baris di Excel                   | Artinya                         | Untuk apa                 | Diambil dari    | Bisa kosong jika        |
| -------------------------------- | ------------------------------- | ------------------------- | --------------- | ----------------------- |
| Interaction status               | Status pengerjaan               | Mengetahui apakah selesai | Data sesi       | Tidak pernah            |
| End reason                       | Cara sesi berakhir              | Konteks penghentian       | Data sesi       | Belum berakhir          |
| Assessment status                | Status penilaian                | Ketersediaan hasil        | Hasil penilaian | Belum ada catatan       |
| Feedback status                  | Status umpan balik              | Ketersediaan umpan balik  | Hasil penilaian | Belum ada catatan       |
| Feedback language                | `en` atau `id`                  | Bahasa umpan balik        | Hasil penilaian | Belum ada umpan balik   |
| Created at, Started at, Ended at | Waktu dibuat, dimulai, berakhir | Kronologi                 | Data sesi       | Tahap itu belum terjadi |
| Assessed at                      | Waktu dinilai                   | Waktu penilaian           | Hasil penilaian | Belum dinilai           |
| Duration (s)                     | Ended − Started dalam detik     | Lama latihan              | Dihitung        | Salah satu waktu kosong |

### Arti nilai status

| Interaction status | Arti                                                   |
| ------------------ | ------------------------------------------------------ |
| created            | Sesi dibuat, belum dimulai                             |
| active             | Sedang berlangsung atau belum ditutup                  |
| interrupted        | Terputus                                               |
| finished           | Selesai                                                |
| failed             | Gagal                                                  |
| cancelled          | Dibatalkan; tidak dianggap sebagai kegagalan penilaian |

| End reason        | Arti                                              |
| ----------------- | ------------------------------------------------- |
| manual_finish     | Diakhiri oleh mahasiswa                           |
| objectives_met    | Tujuan percakapan dinyatakan tercapai oleh sistem |
| inactivity        | Tidak ada aktivitas                               |
| duration_limit    | Batas waktu tercapai                              |
| all_answers       | Semua jawaban sudah dikirim                       |
| vocab_policy      | Berakhir sesuai aturan latihan kosakata           |
| cancelled         | Dibatalkan                                        |
| technical_failure | Gangguan teknis                                   |

| Assessment / Feedback status | Arti                                                                    |
| ---------------------------- | ----------------------------------------------------------------------- |
| pending                      | Menunggu diproses                                                       |
| processing                   | Sedang diproses                                                         |
| completed                    | Selesai, hasil tersedia                                                 |
| withheld                     | Skor ditahan karena syarat penilaian tidak terpenuhi (hanya Assessment) |
| failed                       | Proses gagal                                                            |
| not_applicable               | Tidak berlaku                                                           |

## Scores

| Baris di Excel | Artinya                      | Untuk apa                        | Diambil dari                                              | Bisa kosong jika                       |
| -------------- | ---------------------------- | -------------------------------- | --------------------------------------------------------- | -------------------------------------- |
| Final score    | Skor akhir                   | Capaian utama                    | Disimpan saat penilaian; tidak dihitung ulang saat ekspor | Status bukan `completed`               |
| Weighted mean  | Rata-rata berbobot skala 1–6 | Dasar level CEFR                 | Sama                                                      | Belum `completed`, atau Language Boost |
| Estimated CEFR | Perkiraan level              | Tingkat kemampuan pada tugas itu | Sama                                                      | Belum `completed`, atau Language Boost |

### Cara skor dihitung: Meet the Guest dan Catch the Point

1. Setiap dimensi rubrik diberi rating 1 sampai 6.
2. **Final score** = jumlah dari (rating ÷ 6 × bobot dimensi). Total bobot 100%, sehingga nilai terendah yang mungkin adalah sekitar 16,7 dan tertinggi 100.
3. **Weighted mean** = Final score × 6 ÷ 100.
4. **Estimated CEFR** ditentukan dari Weighted mean:

| Weighted mean              | Level |
| -------------------------- | ----- |
| 1 sampai kurang dari 1,5   | A1    |
| 1,5 sampai kurang dari 2,5 | A2    |
| 2,5 sampai kurang dari 3,5 | B1    |
| 3,5 sampai kurang dari 4,5 | B2    |
| 4,5 sampai kurang dari 5,5 | C1    |
| 5,5 sampai 6               | C2    |

Jika ada satu dimensi wajib yang tidak dapat dinilai (`ne`), skor akhir dan level CEFR **ditahan**. Sistem tidak mengisi nilai perkiraan untuk dimensi itu.

Khusus Catch the Point: soal Benar/Salah tidak ikut dalam skor berbicara. Skor berbicara diproses hanya jika pemeriksaan pemahaman sah dan sedikitnya tiga dari empat jawaban lisan memiliki data suara yang valid.

Bobot dan batas level di atas masih bersifat sementara dan menunggu validasi akademik.

### Cara skor dihitung: Language Boost

1. Setiap item mendapat skor pengucapan dari percobaan yang terpilih.
2. **Final score** = rata-rata skor item yang dapat dinilai. Cara penggabungan lain hanya berlaku jika diatur dalam konfigurasi.
3. Jika tidak ada item yang dapat dinilai, skor ditahan.
4. Weighted mean dan CEFR tidak dihasilkan.

## 4. Applicable counts

Barisnya berbeda menurut aktivitas.

### Language Boost

| Baris di Excel            | Artinya / cara hitung                                           | Untuk apa                             | Diambil dari   | Bisa kosong jika      |
| ------------------------- | --------------------------------------------------------------- | ------------------------------------- | -------------- | --------------------- |
| Vocabulary item count     | Jumlah item dalam sesi                                          | Ukuran latihan                        | Data item sesi | Tidak pernah          |
| Item status: pending      | Belum dikerjakan                                                | Kelengkapan                           | Data item      | Tidak pernah (bisa 0) |
| Item status: in_progress  | Sedang dikerjakan                                               | Kelengkapan                           | Data item      | Tidak pernah (bisa 0) |
| Item status: passed       | Lulus                                                           | Keberhasilan                          | Data item      | Tidak pernah (bisa 0) |
| Item status: exhausted    | Kesempatan mengulang habis                                      | Item yang sulit dicapai               | Data item      | Tidak pernah (bisa 0) |
| Item status: failed       | Gagal                                                           | Item tidak berhasil                   | Data item      | Tidak pernah (bisa 0) |
| Item status: skipped      | Dilewati                                                        | Item yang tidak dicoba sampai selesai | Data item      | Tidak pernah (bisa 0) |
| Graded items N            | Item passed/exhausted/failed yang percobaan terpilihnya dinilai | Penyebut                              | Dihitung       | Tidak pernah          |
| Passed items N            | Dari Graded items, yang mencapai ambang                         | Keberhasilan                          | Dihitung       | Tidak pernah          |
| Item pass rate            | Passed ÷ Graded                                                 | Tingkat lulus                         | Dihitung       | Graded items N = 0    |
| First-attempt N           | Item yang punya hasil percobaan pertama                         | Penyebut                              | Dihitung       | Tidak pernah          |
| First-attempt passed N    | Lulus pada percobaan pertama                                    | Kemampuan awal                        | Dihitung       | Tidak pernah          |
| First-attempt pass rate   | First-attempt passed ÷ First-attempt N                          | Membandingkan dengan hasil akhir      | Dihitung       | First-attempt N = 0   |
| Attempted items N         | Item dengan minimal satu percobaan dinilai                      | Penyebut                              | Dihitung       | Tidak pernah          |
| Academic attempts         | Total percobaan akademik dinilai                                | Banyaknya mengulang                   | Dihitung       | Tidak pernah          |
| Average academic attempts | Academic attempts ÷ Attempted items                             | Rata-rata percobaan per item          | Dihitung       | Attempted items N = 0 |

Contoh: dua item, satu lulus dan satu dilewati, menghasilkan _Item pass rate_ 100%, karena item yang dilewati tidak masuk penyebut.

### Catch the Point

| Baris di Excel             | Artinya / cara hitung                       | Untuk apa                    | Diambil dari        | Bisa kosong jika      |
| -------------------------- | ------------------------------------------- | ---------------------------- | ------------------- | --------------------- |
| Question count             | Jumlah soal                                 | Ukuran latihan               | Daftar soal sesi    | Tidak pernah          |
| Accepted count             | Jawaban yang diterima (belum tentu benar)   | Kelengkapan                  | Status jawaban      | Tidak pernah (bisa 0) |
| Accepted Boolean correct   | Soal Benar/Salah dijawab benar              | Pemahaman                    | Pemeriksaan jawaban | Tidak pernah (bisa 0) |
| Accepted Boolean incorrect | Dijawab salah                               | Pemahaman                    | Pemeriksaan jawaban | Tidak pernah (bisa 0) |
| Comprehension N            | Benar + salah                               | Penyebut                     | Dihitung            | Tidak pernah          |
| Comprehension accuracy     | Benar ÷ N                                   | Proporsi benar               | Dihitung            | N = 0                 |
| Stored dimension criteria  | Jumlah dimensi yang punya catatan penilaian | Kelengkapan sheet Dimensions | Penilaian           | Tidak pernah (bisa 0) |

### Meet the Guest

| Baris di Excel            | Artinya                                     | Untuk apa                    | Diambil dari | Bisa kosong jika      |
| ------------------------- | ------------------------------------------- | ---------------------------- | ------------ | --------------------- |
| Stored dimension criteria | Jumlah dimensi yang punya catatan penilaian | Kelengkapan sheet Dimensions | Penilaian    | Tidak pernah (bisa 0) |

### Ketiga aktivitas

| Baris di Excel                                             | Artinya                                          | Untuk apa               | Diambil dari      | Bisa kosong jika      |
| ---------------------------------------------------------- | ------------------------------------------------ | ----------------------- | ----------------- | --------------------- |
| Speech measurements                                        | Jumlah pengukuran suara                          | Ketersediaan data suara | Analisis suara    | Tidak pernah (bisa 0) |
| Speech measurements: valid, insufficient, technical failed | Berhasil diukur, suara tidak cukup, gagal teknis | Menilai keandalan data  | Status pengukuran | Tidak pernah (bisa 0) |

## 5. Original overall feedback

| Baris di Excel   | Artinya                            | Untuk apa                          | Diambil dari                 | Bisa kosong jika                     |
| ---------------- | ---------------------------------- | ---------------------------------- | ---------------------------- | ------------------------------------ |
| Overall feedback | Umpan balik keseluruhan, teks asli | Bahan kualitatif dan tindak lanjut | Dihasilkan AI saat penilaian | Status umpan balik bukan `completed` |

Umpan balik tidak mengubah skor hasil perhitungan.

Baris terakhir di sheet adalah catatan berbahasa Inggris tentang arti sel kosong.
