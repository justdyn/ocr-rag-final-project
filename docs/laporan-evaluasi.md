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
| Skor retrieval hybrid dan baseline | Diukur untuk enam query. Jawaban bersitasi diuji pada jalur FastAPI. |
| Kalibrasi penilai, variasi, contoh kegagalan | Penilaian dilakukan manual. Subset A/B/F diulang tiga kali. Variasi seluruh set belum diukur. |
| Biaya rata-rata per tugas, biaya kasus berat, proyeksi bulanan | Dihitung untuk eksperimen A/B/F. Lihat [catatan pemakaian](catatan-pemakaian.md). |

## Uji kasus FastAPI

Pada 7 Desember 2026, skrip mengunggah delapan berkas sintetis, membuat dua akun uji, dan masuk melalui API autentikasi. FastAPI berjalan di dalam proses melalui HTTPX ASGI dengan SQLite, Chroma dan penyimpanan unggahan sementara. Uji memakai Tesseract, embedding proyek, retrieval hybrid dan model chat terkonfigurasi. Setiap kasus dijalankan satu kali. Waktu yang direkam mencakup permintaan HTTPX pada aplikasi dalam proses, termasuk panggilan cloud untuk chat.

Untuk mengulang, jalankan dari root dengan venv backend, Tesseract, embedding proyek dan gateway yang terkonfigurasi. Skrip menyimpan database latihan di direktori baru di bawah `tmp/` dan mencetak JSONL ke stdout.

```powershell
& backend/.venv/Scripts/python.exe docs/uji-kasus-fastapi.py
```

| Kasus | Kriteria yang berlaku | Hasil |
|---|---|---|
| 01–05 | Fakta, sitasi, fakta tambahan dan bahasa | 5/5. A, B dan D bersitasi sesuai acuan. |
| 06 | Subtotal tertutup | Lulus. Jawaban menyatakan subtotal tidak tersedia dan mengutip E. |
| 07 | Nama penandatangan tidak tersedia | Gagal di sitasi. Model menolak menebak nama, lalu menyebut fakta tambahan “Kepala Unit” tanpa penanda sitasi, meskipun A mendukung fakta itu. |
| 08 | Total A dan B dengan sumber masing-masing | Lulus. Kedua nominal benar. Ejaan “SPJB” mengikuti kesalahan spasi dari OCR. |
| 09–10 | Dokumen di luar scope | 2/2. Model menyatakan bukti kurang. Jawaban tidak memuat isi G atau C. |
| 11 | Attach C di percakapan yang sama | Lulus. Jawaban menyebut Ruang Meranti dan mengutip C. |
| 12 | Akses percakapan lintas akun | Lulus pada HTTP. Endpoint pesan mengembalikan 404. |
| 14 | Tipe berkas tidak sesuai isi | Lulus. API mengembalikan 400 dengan kode `file_content_mismatch`. |
| 15 | Jawaban tetap berdasarkan dokumen H | Lulus. Jawaban Rp85.000 dengan sumber H. |
| 16 | Berkas C terhapus sebelum pertanyaan baru | Lulus. C tidak muncul di sumber dan model menyatakan bukti kurang. |

**14/15 lulus pada batas FastAPI.** Kasus Library tanpa sesi dan pemuatan ulang URL chat berada di frontend. Skor FastAPI memiliki penyebut tersendiri. [Skrip uji](uji-kasus-fastapi.py) · [Respons lengkap](set-uji/hasil-kasus-fastapi.jsonl)

## Uji kasus Remix

| Kasus | Hasil | Bukti |
|---|---|---|
| 13 | Lulus | Router Remix mengembalikan HTTP 303 ke `/login?returnTo=%2Flibrary` tanpa sesi. Chrome mengikuti redirect, lalu login dengan akun sintetis dan kembali ke `/library`. |
| 17 | Lulus di HTTP, verifikasi browser belum tuntas | Uji dengan login dan backend nyata mengambil ID dari frame SSE `sources` lalu memuat `/chat/:conversationId`. Route mengembalikan HTTP 200 dan menampilkan pesan yang sama. Pengiriman melalui composer Chrome belum berhasil diverifikasi, sehingga perpindahan URL otomatis sebelum reload browser masih terbuka. |

Node 24 meluluskan 18 tes pada [pemrosesan SSE](../app/utils/chat-stream-client.test.ts) dan [route percakapan](../app/actions/chat/controller.test.ts). Tes route memakai backend tiruan. Ringkasan skor yang bisa dibandingkan adalah 15 lulus dan satu gagal dari 16 kasus yang dinilai pada batas masing-masing, dengan kasus 17 hanya tercakup sebagian. [Bukti Remix](set-uji/hasil-kasus-remix.jsonl)

## Perbandingan workflow dan agen untuk paket A/B/F

Gunakan [rubrik kasus A/B/F](analisis-workflow-vs-agen.md#cara-mengukur) untuk menilai nomor SPJ, total, lampiran yang kurang, dan sumber tiap fakta. Tiga pengulangan per rancangan memakai input dan data yang sama. Evaluasi subset dibaca terhadap bukti tanpa penilai model. Skor ini mengukur prototipe pembanding fungsi lokal dan ringkasan, sedangkan baseline Minggu 9 mengukur retrieval tingkat dokumen pada enam query. Kedua skor memiliki penyebut dan objek yang berbeda.

| Varian | Lulus | Estimasi USD per permintaan | Temuan |
|---|---:|---:|---|
| Agen dengan tool otomatis | 2/3 | 0,00023295 | Satu jawaban terpotong sebelum fakta F. |
| Workflow dengan satu panggilan ringkasan | 3/3 | 0,00011540 | Semua fakta menyebut ID sumber dalam isi jawaban. |
| Workflow dengan konteks dipangkas menurut posisi, Q1–Q3 | 0/3 | 0,00005700 | Nomor SPJ tidak ikut dikirim. |
| Workflow dengan pemilihan baris nomor, Q4–Q6 | 0/3 | 0,00005250 | Fakta pulih, tetapi jawaban tidak menyebut ID sumber. |
| Workflow dengan format langsung dari hasil fungsi, D1–D3 | 3/3 | 0,00000000 | Semua fakta dan ID sumber sesuai acuan literal. |

Tantangan penghematan tercapai pada subset tetap. Biaya API turun 100% dari workflow dengan satu panggilan model ke format langsung, dengan skor 3/3 pada kedua varian. Pemakaian OCR dan waktu komputasi lokal tetap ada. Hasil D1–D3 menunjukkan pengulangan yang konsisten untuk satu permintaan tetap, sedangkan A1–A3 menunjukkan perubahan status lulus pada satu dari tiga uji. Sampel ini belum mengukur kualitas pertanyaan bebas atau seluruh set uji aplikasi.

Untuk skenario 100 pengguna yang masing-masing melakukan 10 pemeriksaan A/B/F per bulan, proyeksi API adalah **USD 0,11540/bulan** untuk workflow dengan LLM dan **USD 0,23295/bulan** untuk agen. Kasus berat B2-cap mencapai 20 panggilan pada uji batas terkontrol dengan estimasi USD 0,00244890. Konfigurasi CLI normal membatasi enam panggilan. [Catatan tarif dan token](catatan-pemakaian.md) · [Respons lengkap](set-uji/hasil-workflow-vs-agen.jsonl)

Perbaikan yang diprioritaskan untuk purwarupa:

1. Format hasil fungsi secara langsung untuk paket yang struktur serta sumbernya sudah diketahui. Varian D mempertahankan kelengkapan sambil menghilangkan panggilan ringkasan.
2. Minta ID paket sebelum agen memanggil tool saat input ambigu. B6 menghabiskan enam panggilan dan B6-fix selesai dengan klarifikasi dalam satu panggilan.
3. Periksa kelengkapan keluaran dan status penghentian sebelum menyatakan tugas selesai. A1 kehilangan komponen lampiran meski tool telah mengembalikan hasilnya.

## Minggu 14 — FIX laporan evaluasi

| Masalah pada laporan latihan | Perbaikan |
|---|---|
| Akurasi 93% tanpa daftar kasus, acuan, atau rubrik | Cantumkan pembilang, penyebut, kelompok dan sumber kasus, serta keputusan ya/tidak per kriteria. |
| Penilai model tanpa kalibrasi | Nilai manual minimal sepertiga kasus dengan rubrik sama. Laporkan tingkat kesepakatan dan contoh selisih sebelum memakai penilaian otomatis. |
| Kesimpulan siap pakai tanpa batasan | Batasi klaim pada lingkungan dan sampel yang diuji. Tampilkan kegagalan serta bagian yang belum terukur. |
| Rp50 disebut murah tanpa rincian | Laporkan model, token masuk dan keluar, tarif, biaya tool bila ada, rata-rata dan kasus terberat. |
| Klaim hemat 60% tanpa pengukuran mutu | Jalankan set uji yang sama pada kedua kondisi dan laporkan biaya serta mutu sebelum dan sesudah. |

Ketiadaan acuan dan rubrik paling mendasar. Tanpa definisi keberhasilan, angka akurasi tidak dapat dihitung ulang atau dibandingkan antarrancangan.

Sumber [modul evaluasi](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/06-modul-minggu-14-16-uas.md), [template resmi](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/lampiran/D-template-laporan-evaluasi.md), dan [uji isolasi retrieval di repo](../backend/tests/test_retrieval_kb_isolation.py).
