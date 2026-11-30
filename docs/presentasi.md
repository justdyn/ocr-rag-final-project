# Presentasi Tensho

## UTS · Delapan slide dalam delapan menit

Kumpulkan `rancangan-sistem.md` paling lambat H-1 pukul 23.59. Gunakan satu gambar pada slide 3. Setelah presentasi, siapkan tujuh menit untuk mempertahankan keputusan rancangan. Demo singkat boleh mendukung penjelasan. [Soal UTS, hlm. 1–2](../.docs/Kapita-Selekta-AI-Engineering-course/UTS_Kapita%20Selekta%20AI%20Engineering.pdf#page=1)

| Waktu | Slide | Naskah dan bahan layar |
| --- | --- | --- |
| 0:00–0:55 | 1. Persoalan | **Layar:** alur tinjauan manual SPJ. **Ucapkan:** “Staf Unit Layanan Keuangan FSTI ITK memeriksa bukti yang tersebar di folder, chat, dan spreadsheet. Foto kuitansi menambah pekerjaan membaca dan menyalin angka. Satu wawancara dan satu respons kuesioner menjadi dasar awal rancangan.” |
| 0:55–1:45 | 2. Mengapa AI generatif | **Layar:** pertanyaan bebas, cuplikan, jawaban dengan rujukan. **Ucapkan:** “Formulir dan database menampung nilai yang sudah dicatat. Model membantu menjawab pertanyaan lintas format dan lintas berkas dari cuplikan yang relevan. Aturan dan kode memvalidasi nilai serta menghitung total dan terbilang.” |
| 1:45–2:55 | 3. Rancangan sistem | **Layar:** satu diagram. **Ucapkan:** “Validasi unggahan mendahului ekstraksi teks PDF atau OCR. Teks diindeks per berkas. Saat petugas bertanya, pencarian dibatasi pada bukti percakapan. Untuk SPJ, petugas memeriksa draf dan usulan revisi sebelum menerapkan perubahan.” |
| 2:55–3:55 | 4. Kendali output | **Layar:** contoh rujukan atau usulan revisi yang telah diperiksa. **Ucapkan:** “Rujukan harus menunjuk sumber aktual. Jawaban menyatakan keterbatasan jika bukti kurang. Usulan revisi menampilkan nilai semula, nilai usulan, dan rujukan. Penerapan harus cocok dengan revisi draf terkini.” |
| 3:55–4:50 | 5. Tool | **Layar:** daftar operasi serta batas akses. **Ucapkan:** “Pencarian membaca berkas anggota percakapan. Ekstraksi membaca bukti unggahan. Perhitungan bekerja pada data draf. Petugas mengatur foto, mengelompokkan bukti, dan memilih Terapkan atau Tolak. Tunjukkan jejak panggilan model hanya untuk tool yang benar-benar dipanggil model.” |
| 4:50–5:55 | 6. Grounding | **Layar:** satu cuplikan yang boleh ditampilkan, dengan rujukan. **Ucapkan:** “Potongan 1.000 karakter dengan overlap 100 memberi konteks sekitar batas. BM25 menangkap istilah persis, dense menangkap makna, dan weighted RRF menggabungkan peringkat. Bila bukti kurang, sistem perlu menyatakan apa yang belum terjawab.” |
| 5:55–7:10 | 7. Bukti sejauh ini | **Layar:** satu jawaban dengan cuplikan pendukung dan uji regresi rupiah. **Ucapkan:** “Untuk keberhasilan, buka rujukan dan cocokkan jawaban dengan kalimat sumber. Untuk kegagalan, parser lama melewatkan baris `Honor narasumber Rp 1.000,50` karena belum menangani koma desimal. Tunjukkan bagaimana uji regresi memeriksa perbaikannya.” Gunakan hasil aktual dari gladi bersih. |
| 7:10–8:00 | 8. Risiko dan rencana | **Layar:** kualitas OCR, grounding, akses data, dan urutan tindak lanjut. **Ucapkan:** “Nominal dari OCR bisa salah dan rujukan bisa terlihat meyakinkan walau kurang relevan. Minggu 9 memperluas uji grounding, Minggu 10–13 menguji agent dan guardrails, Minggu 14–15 mengukur kinerja dan mengkaji risiko, lalu Minggu 16 mempertanggungjawabkan hasil.” |

[Diagram UTS](../.docs/uts/flowchart.png) · [Rancangan mahasiswa](../.docs/uts/rancangan-sistem.md) · [Keputusan Tensho](../.docs/knowledge/project-handoff-context.md) · [Uji regresi rupiah](../backend/tests/test_spj_fields.py#L131)

**Tanya jawab 7 menit.** Siapkan satu alternatif rancangan beserta alasan memilihnya atau menolaknya, satu input yang gagal beserta akar penyebab, dan satu contoh kontribusi AI yang bisa dijelaskan cara verifikasinya. Bahas pengaruh pilihan tersebut pada produk sendiri dan tunjuk bukti saat menjawab. [Soal UTS, hlm. 2–5](../.docs/Kapita-Selekta-AI-Engineering-course/UTS_Kapita%20Selekta%20AI%20Engineering.pdf#page=2)

## UAS · Demonstrasi langsung dan pertanggungjawaban

Kumpulkan `<NIM>-portofolio.zip` H-2 pukul 23.59. Dosen memilih dua kasus dari set uji mahasiswa saat ujian. Siapkan akses ke seluruh set uji, jawaban acuan, data yang diizinkan, dan laporan evaluasi. Buka aplikasi dan berkas bukti sebelum waktu dimulai. [Modul UAS, §16.1–16.3](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/06-modul-minggu-14-16-uas.md)

| Waktu | Langkah |
| --- | --- |
| 0:00–0:30 | Catat kedua ID pilihan dosen. Buka input kasus pertama dan sebutkan perilaku yang diharapkan menurut set uji. |
| 0:30–2:45 | Jalankan kasus pertama. Untuk chat, buka rujukan atau tunjukkan tanggapan saat bukti tidak cukup. Untuk SPJ, cocokkan nilai dengan bukti dan tunjukkan tindakan petugas yang berwenang sesuai kasus. |
| 2:45–5:00 | Jalankan kasus kedua dengan prosedur yang sama. Jika tool, retrieval, OCR, atau validasi bermasalah, tampilkan hasil aktual dan laporkan pengaruhnya terhadap kriteria kasus. |
| 5:00–6:00 | Cocokkan kedua hasil dengan jawaban acuan dan laporan. Nyatakan secara spesifik apakah masing-masing hasil sesuai, termasuk kegagalan yang sudah dicatat sebelumnya. |
| 6:00–8:00 | Paparkan evaluasi. Tunjukkan jumlah kasus, hasil per kategori dan baseline, serta biaya atau variasi hasil bila terukur. Buka tabel laporan dan satu bukti yang mendukung klaim. |
| 8:00–11:00 | Paparkan risiko. Jelaskan pengaruh OCR salah, sumber kurang relevan, dan data sensitif. Tunjukkan penjagaan yang sudah diuji, satu celah yang masih tersisa, serta alasan menerima atau membatasi risiko itu. |
| 11:00–20:00 | Jawab empat pertanyaan wajib UAS dengan menunjukkan satu keputusan dan alternatifnya, bukti atas satu klaim evaluasi, satu celah keamanan tersisa, serta satu bagian yang belum dikuasai sepenuhnya. |

Untuk setiap hasil yang akan ditampilkan, catat ID kasus, input, acuan, keluaran aktual, kriteria lulus, dan lokasi buktinya. Pakai hasil gladi bersih hanya untuk persiapan. Saat ujian, laporkan hasil eksekusi langsung dan perbedaan yang teramati. [Rubrik UAS, §16.5](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/06-modul-minggu-14-16-uas.md) · [Bank pertanyaan](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/lampiran/E-bank-pertanyaan-pertanggungjawaban.md)

