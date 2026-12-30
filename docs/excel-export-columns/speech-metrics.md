# Sheet: Speech Metrics

**Muncul di:** laporan semua sesi dan ketiga laporan satu sesi.

## Untuk apa

Menampilkan hasil pengukuran akustik atas ucapan mahasiswa. Rekaman suara tidak disertakan.

**Satu baris = satu pengukuran atas satu potongan (_segment_) ucapan.** Satu jawaban panjang dapat terbagi menjadi beberapa potongan.

## Kolom

| Kolom di Excel               | Artinya                                                                                                                  | Untuk apa                                | Diambil dari           | Bisa kosong jika                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- | ---------------------- | -------------------------------------------------------------- |
| Session Ref, Participant Ref | Kode samaran                                                                                                             | Menghubungkan antar-sheet                | Dibuat saat ekspor     | Tidak pernah                                                   |
| Activity                     | Aktivitas                                                                                                                | Konteks                                  | Data sesi              | Tidak pernah                                                   |
| Source type                  | `conversation` (Meet the Guest), `activity_answer` (jawaban Catch the Point), `vocab_attempt` (percobaan Language Boost) | Asal ucapan                              | Data pengukuran        | Tidak pernah                                                   |
| Position                     | Nomor soal atau item                                                                                                     | Menghubungkan dengan Responses           | Daftar item sesi       | Meet the Guest                                                 |
| Submission number            | Kiriman ke berapa                                                                                                        | Membedakan pengulangan                   | Data kiriman           | Meet the Guest                                                 |
| Segment number               | Urutan potongan ucapan                                                                                                   | Urutan dalam satu ucapan atau percakapan | Data pengukuran        | Tidak pernah                                                   |
| Accuracy                     | Ketepatan bunyi yang diucapkan                                                                                           | Aspek ketepatan                          | Layanan analisis suara | Tidak diukur atau gagal                                        |
| Fluency                      | Kelancaran, termasuk jeda                                                                                                | Aspek kelancaran                         | Layanan analisis suara | Tidak diukur atau gagal                                        |
| Completeness                 | Kelengkapan teks acuan yang diucapkan                                                                                    | Aspek kelengkapan                        | Layanan analisis suara | Tidak ada teks acuan atau gagal                                |
| Prosody                      | Tekanan, intonasi, dan irama                                                                                             | Aspek prosodi                            | Layanan analisis suara | Tidak diaktifkan (misalnya item satu atau dua kata) atau gagal |
| Provider pronunciation score | Skor gabungan bawaan layanan                                                                                             | Pembanding                               | Layanan analisis suara | Tidak tersedia                                                 |
| Measurement status           | `valid`, `insufficient` (suara tidak cukup), `technical_failed` (gagal teknis)                                           | Menentukan apakah baris layak dipakai    | Data pengukuran        | Tidak pernah                                                   |
| Locale                       | Varian bahasa acuan, misalnya `en-US` atau `en-GB`                                                                       | Acuan pengukuran                         | Pengaturan penilaian   | Tidak pernah                                                   |
| Assessed at                  | Waktu pengukuran                                                                                                         | Kronologi                                | Data pengukuran        | Tidak pernah                                                   |

Skor pada sheet ini berskala 0–100.

## Perhatikan saat membaca

- Skor ini adalah **keluaran mentah layanan analisis suara**. Skor ini bukan rating rubrik CEFR, dan tidak boleh dikonversi langsung menjadi level CEFR.
- _Provider pronunciation score_ berbeda dengan _Item score_ dan _Final score_.
- Gunakan hanya baris `valid` untuk analisis.
- _Locale_ yang berbeda berarti acuan pengucapan yang berbeda; pertimbangkan sebelum membandingkan.
- Jangan merata-ratakan baris tanpa memperhatikan jumlah potongan: satu jawaban panjang dengan banyak potongan akan berpengaruh lebih besar.
