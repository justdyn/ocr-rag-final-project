# Evaluasi OCR dan temu kembali

Uji awal (*pilot*) menggunakan label manual. Laporkan setiap metrik bersama jumlah sampelnya. Simpan nama berkas asli, teks dokumen, dan bukti relevansi di direktori privat.

## Urutan kerja pilot

Jalankan perintah berikut dari akar repositori. Model all-MiniLM-L6-v2 harus sudah tersedia dalam cache lokal. Skrip memakai model tersebut dalam mode luring.

1. Jika indeks belum selesai, lanjutkan ingest dengan perintah berikut. Ulangi sampai log melaporkan 33 dari 33 PDF. Setiap eksekusi memproses hingga delapan PDF yang belum siap. Skrip memakai satu pekerja PDF dan membatasi utas komputasi hingga separuh CPU logis. Log privat `tmp/eval-run/pilot/ingest-log.csv` mencatat jumlah halaman, metode ekstraksi, dan durasi per PDF.

   ```powershell
   backend/.venv/Scripts/python.exe backend/scripts/eval/eval_retrieval.py --ingest-pilot --limit 8
   ```

2. Ketik transkripsi gambar. Gunakan Ctrl+S untuk menyimpan dan Ctrl+Kanan atau Ctrl+Kiri untuk berpindah. Bila Tk atau Pillow tidak tersedia, penampil bawaan Windows membuka gambar dan terminal menerima transkripsi. Akhiri transkripsi terminal dengan satu titik pada baris tersendiri.

   ```powershell
   backend/.venv/Scripts/python.exe backend/scripts/eval/labeler.py --mode ocr
   ```

3. Ketik kueri dan pilih bukti relevan. Alat memeriksa potongan jawaban pada satu *chunk* PDF pilihan setelah merapatkan spasi. Konfirmasikan potongan yang juga muncul di PDF lain. Periksa seluruh JSONL sebelum evaluasi.

   ```powershell
   backend/.venv/Scripts/python.exe backend/scripts/eval/labeler.py --mode query
   backend/.venv/Scripts/python.exe backend/scripts/eval/labeler.py --validate-queries
   ```

4. Jalankan Fase B. Skrip memperbarui hanya laporan bagian yang mencapai minimal 10 label atau kueri terverifikasi.

   ```powershell
   backend/.venv/Scripts/python.exe backend/scripts/eval/run_pilot.py
   ```

## Pelabelan gambar OCR

1. Buka gambar dalam [daftar sampel privat](../../tmp/eval-run/pilot-images.csv). Populasi evaluasi mencakup 32 gambar nota berformat PNG, JPG, atau JPEG. Skrip memilih 12 gambar dengan benih 42, masing-masing empat dari tersil rendah, sedang, dan tinggi. Skrip memakai jumlah piksel sebagai pendekatan mutu citra.
2. Ketik ulang teks gambar apa adanya. Simpan teks dalam UTF-8 sebagai `<nama-gambar>.gt.txt` di sebelah gambar, sesuai kolom `reference_path`. Pertahankan huruf besar-kecil, angka, dan tanda baca.
3. Hindari menyalin hasil OCR karena tindakan itu dapat membuat CER tampak lebih rendah. Jika Anda terpaksa mengoreksi keluaran OCR untuk membuat acuan, catat cara tersebut di bagian metode laporan OCR tanpa menyalin teks dokumen.
4. Selesaikan minimal 10 label tidak kosong. Targetkan seluruh 12 gambar.

## Pelabelan kueri temu kembali

1. Buka [templat privat](../../.docs/data-samples/eval/kueri-pilot.jsonl) dan [daftar PDF privat](../../tmp/eval-run/pilot-corpus.csv).
2. Tulis pertanyaan yang akan diajukan petugas tanpa melihat potongan indeks (*chunk*).
3. Periksa PDF sumber. Isi `relevant[].file` dengan nilai kolom `file` dan `must_contain` dengan potongan jawaban pendek dari PDF. Tambahkan bukti lain jika diperlukan.
4. Setel `"verified": true` setelah memeriksa pertanyaan dan semua buktinya. Verifikasi minimal 10 kueri. Targetkan 12 kueri. Gunakan [templat publik](templat-kueri.jsonl) sebagai contoh struktur kosong.

## Mengulang persiapan

Jalankan dari direktori `backend/` dengan lingkungan virtual proyek.

```bash
.venv/Scripts/python.exe -m scripts.eval.eval_ocr --pick-pilot 12 --seed 42
.venv/Scripts/python.exe -m scripts.eval.eval_retrieval --list-corpus
.venv/Scripts/python.exe -m scripts.eval.eval_ocr --cache-pilot
```

Cache menyimpan keluaran OCR privat di `tmp/eval-run/ocr-cache/`. Skrip evaluasi menjalankan OCR ulang bila isi gambar, bahasa, versi Tesseract, atau praproses berubah. Alat pelabelan membuka kotak transkripsi kosong untuk setiap gambar.

## Rancangan pengukuran

- OCR membandingkan `eng`, `ind`, dan `eng+ind` pada gambar yang sama. CER dan WER memakai jarak Levenshtein per karakter dan kata. Rasio gabungan membagi total edit dengan total unit acuan.
- Temu kembali membandingkan `bm25_only`, `vector_only`, `rrf_c30`, dan `rrf_c60` pada k = 1, 3, 5, 7, 10. RRF memakai bobot bawaan aplikasi. Model penyematan pilot adalah all-MiniLM-L6-v2.
- Korpus pilot memuat seluruh 33 PDF. Laporkan jumlah PDF dan halaman. Sampel kueri tetap kecil sehingga hasil pilot tidak memberikan dasar untuk generalisasi.
- Laporkan Recall@k, MRR, dan nDCG@k. Runner menghitung MRR dari seluruh daftar kandidat untuk setiap pengaturan k. Interval kepercayaan 95% memakai persentil 2,5 dan 97,5 dari 1.000 resampel *bootstrap* dengan benih 42. Ambil ulang gambar untuk CER gabungan dan kueri untuk metrik temu kembali.
- Jalankan tiap bagian setelah mencapai minimal 10 labelnya. Uji sintetis dengan `scripts.eval.smoke_retrieval` memeriksa konfigurasi dan urutan fusi di `tmp/eval-run/smoke/`. Gunakan hanya data berlabel manual untuk laporan publik.
