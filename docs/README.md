# Portofolio Kapita Selekta AI Engineering: Tensho

Tensho membantu staf administrasi kampus menelusuri PDF dan gambar SPJ serta memeriksa sumber jawaban. Pengguna tetap memeriksa dokumen asli sebelum mengambil keputusan administrasi atau keuangan.

## Menjalankan produk

Gunakan Node 24, Python 3.12.9 dan Tesseract. Siapkan konfigurasi lokal sesuai [README proyek](../README.md). Jalankan frontend Remix dengan `npm run dev` dari root dan FastAPI dari `backend/` dengan venv proyek. Siapkan basis data melalui Alembic sesuai petunjuk repo. Masuk melalui `/login`, unggah dokumen yang diizinkan, lampirkan ke chat yang akan digunakan, ajukan pertanyaan, lalu buka sitasi.

## Dokumen utama

- [RAG](RAG.md) menjelaskan ekstraksi, indeks, retrieval dan sitasi.
- [Arsitektur sistem](arsitektur-sistem.md) menjelaskan komponen dan aliran data.
- [Roles](roles.md) menjelaskan aktor dan batas akses.
- [Rancangan akhir](rancangan-sistem.md) menjelaskan pilihan desain dan batas implementasi.
- [Peta minggu 1–16](minggu-01-16.md) menunjukkan luaran dan bukti yang diperlukan.
- [Lembar tema proyek](lembar-tema.md) memuat lingkup, ukuran keberhasilan dan kelayakan rujukan.
- [Analisis workflow vs agen](analisis-workflow-vs-agen.md) membandingkan dua rancangan pemeriksaan SPJ.
- [Bahan presentasi UTS dan UAS](presentasi.md) memuat susunan slide dan alur demo.
- [Korpus sintetis SPJ](set-uji/korpus/README.md) menyediakan delapan PDF dan gambar untuk set uji.
- [Prototipe agent CLI](agent-cli.md) menjalankan tool pencarian bukti, total rupiah, dan pemeriksaan lampiran.
- [Rancangan UTS](rancangan-uts.md), [evaluasi](laporan-evaluasi.md), [guardrails](guardrails.md), dan [kajian risiko](kajian-risiko.md) mendukung presentasi.

## Pengemasan UAS

Susun `<NIM>-portofolio.zip` berisi dokumen ini dan file kerja aplikasi yang diperlukan, tanpa kredensial, basis data pribadi, atau unggahan sensitif. Lampirkan [versi prompt](instruksi/CATATAN.md), [set uji](set-uji/README.md), [catatan pemakaian](catatan-pemakaian.md), [catatan proses](catatan-proses/README.md), dan [refleksi](refleksi.md). Lampirkan juga bukti aktual yang ditandai pada peta mingguan.

Modul UAS menetapkan pengumpulan H-2 pukul 23.59, demo langsung 6 menit, evaluasi dan risiko 5 menit, serta tanya jawab 9 menit. Dosen memilih dua kasus dari set uji. Siapkan kasus berhasil dan gagal, lengkap dengan hasil tercatat. [Ketentuan UAS](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/06-modul-minggu-14-16-uas.md)
