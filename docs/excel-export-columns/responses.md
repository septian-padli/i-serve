# Sheet: Responses

**Muncul di:** laporan semua sesi, laporan Catch the Point, dan laporan Language Boost. Meet the Guest tidak memiliki sheet ini karena berbentuk percakapan, bukan jawaban per item.

## Untuk apa

Menunjukkan jejak pengerjaan per soal atau per item, termasuk pengulangan.

**Satu baris = satu kiriman (_submission_) untuk satu item.** Item yang dikirim tiga kali memiliki tiga baris. Item yang tidak pernah dikirim tetap tampil satu baris dengan kolom kirimannya kosong.

## Kolom bersama

| Kolom di Excel               | Artinya                                 | Untuk apa                           | Diambil dari       | Bisa kosong jika     |
| ---------------------------- | --------------------------------------- | ----------------------------------- | ------------------ | -------------------- |
| Session Ref, Participant Ref | Kode samaran                            | Menghubungkan antar-sheet           | Dibuat saat ekspor | Tidak pernah         |
| Activity                     | Aktivitas                               | Konteks                             | Data sesi          | Tidak pernah         |
| Position                     | Nomor urut item dalam sesi              | Mengenali item                      | Daftar item sesi   | Tidak pernah         |
| Response type                | `catch_the_point` atau `language_boost` | Jenis baris                         | Data sesi          | Tidak pernah         |
| Item type                    | Jenis item (lihat di bawah)             | Membandingkan antar-jenis           | Bank soal / acuan  | Tidak tercatat       |
| Submission number            | Kiriman ke berapa                       | Urutan pengulangan                  | Data kiriman       | Belum pernah dikirim |
| Response status              | Status kiriman                          | Membedakan sah, ditolak, atau gagal | Data kiriman       | Belum pernah dikirim |

_Item type_ untuk Catch the Point: `true_false` (Benar/Salah), `short_answer` (jawaban singkat), `sentence_completion` (melengkapi kalimat), `case_study` (studi kasus). Untuk Language Boost: `word` (kata), `phrase` (frasa), `sentence` (kalimat).

## Khusus Catch the Point

| Kolom di Excel       | Artinya                        | Untuk apa                      | Diambil dari                       | Bisa kosong jika                                                |
| -------------------- | ------------------------------ | ------------------------------ | ---------------------------------- | --------------------------------------------------------------- |
| Question text        | Teks soal                      | Mengetahui apa yang ditanyakan | Bank soal                          | Teks soal tidak dirilis, atau baris Language Boost              |
| Boolean choice       | Pilihan mahasiswa (TRUE/FALSE) | Jawaban yang dipilih           | Kiriman                            | Bukan soal Benar/Salah                                          |
| Comprehension result | `correct` atau `incorrect`     | Ketepatan pemahaman            | Pemeriksaan jawaban saat penilaian | Kiriman tidak diterima, bukan Benar/Salah, atau belum diperiksa |
| Accepted at          | Waktu jawaban diterima         | Kronologi                      | Data kiriman                       | Tidak diterima                                                  |

`FALSE` pada _Boolean choice_ adalah jawaban yang dipilih, **bukan** berarti jawabannya salah. Benar atau salahnya ada di _Comprehension result_.

## Khusus Language Boost

| Kolom di Excel          | Artinya                                     | Untuk apa                            | Diambil dari                              | Bisa kosong jika                                  |
| ----------------------- | ------------------------------------------- | ------------------------------------ | ----------------------------------------- | ------------------------------------------------- |
| Reference text          | Kata, frasa, atau kalimat yang harus dibaca | Mengetahui sasaran latihan           | Acuan yang disiapkan Lecturer             | Baris Catch the Point                             |
| Academic attempt number | Percobaan akademik ke berapa                | Menghitung pengulangan yang sah      | Data percobaan                            | Kiriman tidak dihitung sebagai percobaan akademik |
| Item score              | Skor pengucapan percobaan itu (0–100)       | Capaian per percobaan                | Dihitung sistem dari hasil analisis suara | Status bukan `assessed`                           |
| Meets threshold         | Apakah mencapai ambang lulus                | Lulus atau belum pada percobaan itu  | Dibandingkan dengan ambang yang berlaku   | Status bukan `assessed`                           |
| Selected                | Percobaan yang dipakai untuk hasil item     | Mengetahui percobaan yang menentukan | Data item                                 | Baris tanpa kiriman atau Catch the Point          |
| Item final status       | Status akhir item                           | Hasil item                           | Data item                                 | Baris Catch the Point                             |
| Attempt feedback        | Umpan balik percobaan                       | Bahan kualitatif                     | Dibuat saat penilaian percobaan           | Tidak ada umpan balik                             |
| Assessed at             | Waktu percobaan dinilai                     | Kronologi                            | Data percobaan                            | Belum dinilai                                     |

_Item final status_ sama pada semua baris milik satu item. Artinya dijelaskan di [session-summary.md](session-summary.md#language-boost).

_Item score_ dapat berbeda dari skor mentah di sheet Speech Metrics, karena sistem menerapkan koreksi untuk salah ucap, bagian yang terlewat, dan ketidaksesuaian kata. Rumus koreksi ini masih sementara.

## Response status

| Nilai            | Arti                               | Aktivitas       |
| ---------------- | ---------------------------------- | --------------- |
| pending          | Menunggu diproses                  | Keduanya        |
| processing       | Sedang diproses                    | Language Boost  |
| assessed         | Selesai dinilai                    | Language Boost  |
| insufficient     | Bukti suara tidak cukup            | Language Boost  |
| accepted         | Diterima sebagai jawaban           | Catch the Point |
| superseded       | Digantikan kiriman yang lebih baru | Catch the Point |
| rejected         | Ditolak                            | Keduanya        |
| technical_failed | Gagal karena masalah teknis        | Keduanya        |

## Perhatikan saat membaca

- Hitung item berdasarkan pasangan _Session Ref_ dan _Position_, bukan berdasarkan jumlah baris.
- `technical_failed` menunjukkan gangguan sistem, bukan kemampuan mahasiswa.
