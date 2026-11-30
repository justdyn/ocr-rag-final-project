# Laporan evaluasi

Pengujian lokal mencakup ekstraksi korpus dan regresi backend. [Set uji](set-uji/README.md) memuat acuan untuk evaluasi jawaban ujung ke ujung.

## Hasil aktual pemeriksaan lokal

- Fungsi ekstraksi backend membaca lima PDF melalui text layer dan tiga gambar melalui Tesseract. B.png menghasilkan `Rp125.000`, D.png menghasilkan `INV-08`, dan E.png menghasilkan catatan bahwa subtotal tidak tersedia.
- Pada B.png, OCR menggabungkan judul `SPJ B` menjadi `SPJB`. Nominal tetap terbaca dalam ekstraksi ini. Catat kasus ini sebagai contoh kesalahan OCR spasi, terpisah dari kesalahan ranking retrieval.
- Pytest menjalankan lima modul regresi backend terkait isolasi retrieval, field SPJ, field file, pemuatan percakapan, dan SSE judul. Hasilnya 15 lulus dalam 5,20 detik pada venv Python 3.12.10. Angka tersebut menghitung tes regresi, sedangkan skor 17 kasus portofolio memerlukan eksekusi tersendiri.
- `npm test` pada Node 24.22.0 menghasilkan 295 lulus, 0 gagal. Tes milik repo ini mencakup perilaku frontend, termasuk route percakapan dan penanganan sitasi.
- Parser SPJ menghasilkan JSON untuk sepuluh input sintetis. Semua sesuai dengan kunci dan nilai acuan setelah pembulatan rupiah diverifikasi. [Bukti keluaran parser](instruksi/hasil-parser-spj.json)
- Agent CLI menyelesaikan satu tugas dengan tiga tool melalui gateway cloud. Gateway mencatat 703 token masuk dan 180 token keluar. [Jejak agent](instruksi/jejak-agent.md)
- Suite backend lengkap menghasilkan 68 lulus dan 1 gagal. Kegagalan muncul pada asersi urutan dua hasil di `test_memory_api`. Saat dijalankan kembali bersama tiga pengujian CLI, keempat tes lulus.

## Perbandingan retrieval pada korpus SPJ

Delapan dokumen diunggah melalui FastAPI ke SQLite dan Chroma sementara. Enam query beracuan dijalankan lewat `POST /api/query` dengan `k=3` pada corpus dan scope yang sama. Recall dihitung pada tingkat dokumen dan dirata-ratakan antar query.

| Mode | Rata-rata recall@3 |
|---|---:|
| BM25 + dense dengan weighted RRF | 83,3% |
| `vector_only` | 66,7% |

Hybrid menemukan A.pdf pada dua query yang menyebut SPJ-014, sementara dense melewatkannya. Dense menemukan A.pdf pada parafrasa “Dokumen pengeluaran saat bepergian untuk tugas”, sementara hybrid mengembalikan C.pdf, D.png dan H.pdf. Frasa parafrasa memiliki sedikit istilah yang sama dengan “perjalanan dinas”. Kontribusi ranking leksikal diduga menggeser A.pdf keluar dari tiga besar. Ukuran sampel enam query membatasi kesimpulan. [Ranking dan latensi per query](set-uji/hasil-retrieval.json)

## Metode penilaian

- Catat versi produk, corpus, model, parameter, konfigurasi OCR, nilai k, tanggal, jumlah pengulangan dan data yang disamarkan.
- Bandingkan hybrid BM25+dense dengan `vector_only` memakai corpus, model, query dan k yang sama. Untuk klaim manfaat grounding, bandingkan juga dengan jawaban yang tidak diberi dokumen pada subset identik.
- Laporkan recall@k untuk kasus dengan dokumen relevan, proporsi klaim yang didukung sitasi, proporsi abstain tepat pada kasus tanpa bukti, serta kegagalan akses dalam kategori terpisah.
- Untuk tiap jawaban, beri nilai lulus bila fakta sesuai, sumber mendukung klaim dan scope dipatuhi. Simpan pembilang dan penyebut. Nilai manual sampel kalibrasi dan laporkan ketidaksepakatan bila memakai LLM-as-judge.
- Ulangi kasus yang melibatkan generasi dengan konfigurasi tetap. Catat sebaran hasil dan latensi antar percobaan, serta kasus yang berubah dari lulus ke gagal.

| Hasil yang harus dilaporkan | Status |
|---|---|
| Skor retrieval hybrid dan baseline | Diukur untuk enam query. Evaluasi jawaban bersitasi masih terbuka. |
| Kalibrasi penilai, variasi, contoh kegagalan | Menunggu penilaian |
| Biaya rata-rata per tugas, biaya kasus berat, proyeksi bulanan | Menunggu [catatan pemakaian](catatan-pemakaian.md) |

Sumber [modul evaluasi](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/06-modul-minggu-14-16-uas.md), [template resmi](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/lampiran/D-template-laporan-evaluasi.md), dan [uji isolasi retrieval di repo](../backend/tests/test_retrieval_kb_isolation.py).
