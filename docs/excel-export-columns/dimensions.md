# Sheet: Dimensions

**Muncul di:** laporan semua sesi, laporan Catch the Point, dan laporan Meet the Guest. Language Boost tidak memakai dimensi rubrik ini.

## Untuk apa

Menunjukkan hasil penilaian **per kriteria rubrik**, sehingga terlihat aspek mana yang membentuk skor akhir.

**Satu baris = satu dimensi pada satu sesi.** Rubrik saat ini memiliki enam dimensi, sehingga satu sesi yang dinilai lengkap dapat menghasilkan enam baris.

## Kolom

| Kolom di Excel                | Artinya                                                  | Untuk apa                                      | Diambil dari                    | Bisa kosong jika              |
| ----------------------------- | -------------------------------------------------------- | ---------------------------------------------- | ------------------------------- | ----------------------------- |
| Session Ref, Participant Ref  | Kode samaran                                             | Menghubungkan antar-sheet                      | Dibuat saat ekspor              | Tidak pernah                  |
| Activity                      | Aktivitas                                                | Konteks                                        | Data sesi                       | Tidak pernah                  |
| Unit slug, Scenario slug      | Kode materi                                              | Konteks tugas                                  | Materi sesi                     | Tidak pernah                  |
| Criterion key, Criterion name | Kode dan nama dimensi                                    | Identitas dimensi                              | Rubrik                          | Tidak pernah                  |
| Rating                        | Rating 1 sampai 6                                        | Tingkat capaian pada dimensi                   | Penilaian AI berdasarkan rubrik | Evidence status bukan `rated` |
| Historical weight             | Bobot dimensi (persen) pada rubrik yang berlaku saat itu | Seberapa besar pengaruhnya                     | Rubrik                          | Tidak pernah                  |
| Weighted score                | Rating ÷ 6 × bobot                                       | Sumbangan dimensi pada skor akhir              | Dihitung sistem saat penilaian  | Evidence status bukan `rated` |
| Evidence status               | Apakah dimensi dapat dinilai                             | Membedakan capaian rendah dari ketiadaan bukti | Penilaian                       | Tidak pernah                  |
| Dimension feedback            | Umpan balik untuk dimensi itu                            | Bahan kualitatif                               | Dihasilkan AI                   | Tidak ada umpan balik         |
| Rubric key, Rubric version    | Rubrik dan versinya                                      | Keterlacakan                                   | Penilaian                       | Tidak tercatat                |

| Evidence status | Arti                                                   |
| --------------- | ------------------------------------------------------ |
| rated           | Bukti cukup dan dimensi diberi rating                  |
| ne              | _Not enough evidence_: bukti tidak cukup untuk menilai |
| not_applicable  | Dimensi tidak berlaku untuk tugas tersebut             |

## Dimensi rubrik saat ini

| Dimensi                                | Bobot | Aspek yang dinilai                                                                |
| -------------------------------------- | ----- | --------------------------------------------------------------------------------- |
| Overall Oral Production and Coherence  | 15%   | Susunan, relevansi, pengembangan, dan keterkaitan gagasan                         |
| Fluency and Spontaneity                | 20%   | Kelancaran, kemudahan merumuskan, spontanitas, pemulihan dari keraguan            |
| Pronunciation and Intelligibility      | 15%   | Kejelasan bunyi, tekanan kata, irama, dan intonasi terkait keterpahaman pendengar |
| Grammatical Range and Accuracy         | 15%   | Penguasaan struktur kalimat dan dampak kesalahan pada pemahaman                   |
| Vocabulary Range and Appropriateness   | 15%   | Keluasan, ketepatan, dan kesesuaian pilihan kata                                  |
| Interactional and Pragmatic Competence | 20%   | Ketanggapan, giliran bicara, klarifikasi, ragam bahasa, pencapaian maksud         |

Bobot yang berlaku untuk suatu sesi adalah yang tertulis di kolom _Historical weight_. Bobot ini masih menunggu validasi akademik.

## Perhatikan saat membaca

- `ne` **bukan** nilai 0 dan bukan nilai rendah.
- Contoh: rating 4 pada dimensi berbobot 15% menghasilkan _Weighted score_ 4 ÷ 6 × 15 = 10.
- Rating adalah hasil penilaian AI yang belum dikalibrasi dengan penilai manusia.
