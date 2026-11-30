# Rancangan UTS Tensho

Tensho membantu staf Unit Layanan Keuangan FSTI ITK menelusuri bukti SPJ/LPJ dan menyiapkan draf yang bisa diperiksa. Dokumen ini memetakan bahan presentasi dan pembelaan rancangan. Berkas resmi pengumpulan bernama `rancangan-sistem.md`. [Rancangan mahasiswa](../.docs/uts/rancangan-sistem.md) · [Soal UTS, hlm. 1–2](../.docs/Kapita-Selekta-AI-Engineering-course/UTS_Kapita%20Selekta%20AI%20Engineering.pdf#page=1)

## Ketentuan dan sumber

| Butir | Ketentuan | Sumber |
| --- | --- | --- |
| Pengumpulan | `rancangan-sistem.md` paling lambat H-1 pukul 23.59. Peserta yang terlambat tidak dapat presentasi. | [Soal UTS, hlm. 1](../.docs/Kapita-Selekta-AI-Engineering-course/UTS_Kapita%20Selekta%20AI%20Engineering.pdf#page=1) |
| Pelaksanaan | Individu, presentasi 8 menit, tanya jawab 7 menit, 8 slide. Demo boleh dipakai untuk mendukung penjelasan rancangan. Dua lembar peer review dikumpulkan H+1 sebagai komponen Tugas. | [Soal UTS, hlm. 1–2](../.docs/Kapita-Selekta-AI-Engineering-course/UTS_Kapita%20Selekta%20AI%20Engineering.pdf#page=1) |
| Cakupan | UTS bernilai 10%. Gunakan Sub-CPMK 1–3 sesuai soal resmi dan jadwal Minggu 8 RPS. Tabel penilaian RPS menampilkan 4–6 pada baris UTS dan 1–3 pada baris UAS, berbeda dengan kalender RPS. | [Soal UTS, hlm. 1](../.docs/Kapita-Selekta-AI-Engineering-course/UTS_Kapita%20Selekta%20AI%20Engineering.pdf#page=1) · [Kalender RPS, hlm. 5](../.docs/Kapita-Selekta-AI-Engineering-course/RPS-Kapita-Selekta-AI-Engineering.pdf#page=5) · [Tabel penilaian RPS, hlm. 9](../.docs/Kapita-Selekta-AI-Engineering-course/RPS-Kapita-Selekta-AI-Engineering.pdf#page=9) |
| Rubrik | Rumusan persoalan 20%, alasan keputusan 30%, kejujuran pengujian 20%, pertahanan karya 20%, ketaatan format 10%. | [Soal UTS, hlm. 5](../.docs/Kapita-Selekta-AI-Engineering-course/UTS_Kapita%20Selekta%20AI%20Engineering.pdf#page=5) |
| Prasyarat mata kuliah | Prasyarat formal nihil. Prasyarat teknis berupa literasi komputer dasar dan kemauan belajar. | [RPS, hlm. 1](../.docs/Kapita-Selekta-AI-Engineering-course/RPS-Kapita-Selekta-AI-Engineering.pdf#page=1) |

## Pemetaan delapan slide

Delapan topik berikut mengikuti struktur presentasi. Soal menetapkan nama berkas dan isi presentasi. [Soal UTS, hlm. 1–2](../.docs/Kapita-Selekta-AI-Engineering-course/UTS_Kapita%20Selekta%20AI%20Engineering.pdf#page=1)

| Slide | Isi rancangan Tensho |
| --- | --- |
| 1. Persoalan | Petugas keuangan memeriksa kwitansi, PDF, dan foto. Berkas tersebar di folder, chat, dan spreadsheet. Petugas membaca ulang dokumen dan menyalin angka. Dasar kebutuhan masih terbatas pada satu wawancara dan satu respons kuesioner. |
| 2. Mengapa AI generatif | Formulir dan database tetap berguna untuk data terstruktur. Model bahasa membantu menyusun jawaban atas pertanyaan bebas dari beberapa cuplikan dengan rujukan. Alternatif berupa aturan tetap cocok untuk hitung nominal dan validasi, tetapi membutuhkan pola khusus untuk ragam pertanyaan lintas berkas. Total dan terbilang dihitung oleh kode. |
| 3. Rancangan sistem | Gunakan satu gambar untuk alur unggah, validasi berkas, ekstraksi teks PDF atau OCR, pengindeksan, lalu percabangan menuju chat dengan rujukan dan pemeriksaan draf SPJ. |
| 4. Kendali output | Untuk chat, tampilkan jawaban dan rujukan yang mengarah ke sumber aktual. Nyatakan bukti belum cukup bila pertanyaan tidak terjawab dari konteks. Untuk draf, perlihatkan nilai lama, nilai usulan, dan rujukan saat petugas meminta revisi. Tolak proposal yang sudah kedaluwarsa ketika diterapkan, dan hitung ulang nominal dari data terstruktur. |
| 5. Tool | Pencarian membaca berkas yang menjadi anggota percakapan. Ekstraksi membaca bukti unggahan. Perhitungan bekerja pada data draf. Petugas memilih foto, mengatur bukti, dan memutuskan apakah usulan revisi diterapkan. Jelaskan operasi aplikasi ini saat UTS dan tunjukkan pemanggilan tool oleh agent saat capaian Minggu 10–13 diuji. |
| 6. Grounding | Gunakan sumber yang pengguna lampirkan ke percakapan. Simpan teks sebagai chunk 1.000 karakter dengan overlap 100 dan catat metode ekstraksi. Gabungkan peringkat BM25 dan dense Chroma melalui weighted RRF dengan konstanta 60. Perpaduan ini menjaga kecocokan kata seperti nomor dokumen sekaligus menampung variasi bahasa. Skor cosine hanya untuk diagnostik. Jika bukti tidak cukup, nyatakan keterbatasan dan minta dokumen yang relevan. Bawa daftar sumber aktual beserta izin pemakaiannya. |
| 7. Bukti sejauh ini | Catatan UTS mendokumentasikan chat yang menunjukkan rujukan. Siapkan satu pertanyaan dan tampilkan cuplikan yang mendukung jawabannya. Kegagalan terdokumentasi memakai input `Honor narasumber Rp 1.000,50`. Parser lama melewatkan koma desimal sehingga baris hilang. Perlihatkan input yang sama dan uji regresinya. |
| 8. Risiko dan rencana | Risiko utama ialah kesalahan OCR pada nominal, rujukan yang kurang relevan, dan paparan data pribadi. Lanjutkan uji jawaban berbasis dokumen pada Minggu 9, agent dan guardrails pada Minggu 10–13, evaluasi serta kajian risiko pada Minggu 14–15, lalu demonstrasi serta portofolio pada Minggu 16. |

[Rancangan mahasiswa](../.docs/uts/rancangan-sistem.md) · [Alur visual UTS](../.docs/uts/flowchart.png) · [Handoff Tensho](../.docs/knowledge/project-handoff-context.md) · [Uji regresi parsing nominal](../backend/tests/test_spj_fields.py#L131) · [Spesifikasi proyek](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/01-spesifikasi-proyek.md) · [Kalender mahasiswa](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/00-daftar-modul.md)

## Persiapan pembelaan

1. **Alternatif keputusan.** Jelaskan alasan memilih BM25 dan dense dalam satu ranking. Bandingkan dengan dense saja memakai pertanyaan berisi nomor dokumen dan pertanyaan dengan parafrasa. Gunakan hasil uji aktual bila tersedia.
2. **Kegagalan dan akar penyebab.** Tunjukkan input rupiah di slide 7, jelaskan kegagalan parser lama, dan gunakan uji regresi sebagai bukti perbaikan.
3. **Bantuan AI dan verifikasi.** Sebutkan bagian yang memang dibantu AI. Catatan persiapan UTS mencatat asumsi parser tentang titik ribuan yang gagal pada koma desimal. Cocokkan contoh itu dengan riwayat kerja dan uji terkait sebelum presentasi.

[Soal UTS, hlm. 2–5](../.docs/Kapita-Selekta-AI-Engineering-course/UTS_Kapita%20Selekta%20AI%20Engineering.pdf#page=2) · [Catatan persiapan tanya jawab](../.docs/uts/uts-qa-prep.md) · [Uji parsing nominal](../backend/tests/test_spj_fields.py#L131)

Contoh sumber yang boleh ditampilkan dan rekaman demo perlu dikonfirmasi oleh peserta. Jumlah sumber minimum adalah `5 + (K mod 4)`, jumlah kasus uji akhir `12 + (K mod 6)`, dan jumlah tool yang dipanggil agent `2 + (K mod 2)`. Output wajib berbahasa Indonesia, dengan mode ringkas tambahan bila K genap. Rancangan final untuk UAS masuk ke portofolio sebagai `rancangan-sistem.md`. [Spesifikasi proyek](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/01-spesifikasi-proyek.md) · [Modul UAS](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/06-modul-minggu-14-16-uas.md)

