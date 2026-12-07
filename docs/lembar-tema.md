# Lembar tema proyek — Tensho

| Identitas | Isian |
|---|---|
| Nama dan NIM | Diisi peserta sebelum pengumpulan |
| Program studi | Sistem Informasi |
| Kode peserta | K = 5, mengikuti peta portofolio |

Lingkup minimum untuk K = 5 adalah 6 dokumen rujukan, 17 kasus uji, dan 3 tool yang benar-benar dipanggil agen. Keluaran berbahasa Indonesia. [Aturan Lampiran B](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/lampiran/B-lembar-tema-proyek.md)

## 1. Persoalan

Staf administrasi kampus harus menelusuri bukti SPJ yang tersebar di PDF berteks, hasil scan, dan foto. Pencarian visual per berkas sulit ketika istilah pertanyaan berbeda dari istilah pada dokumen atau informasi dibutuhkan dari beberapa lampiran. Tensho membantu menemukan bukti yang relevan dan membuka sumbernya untuk pemeriksaan.

## 2. Mengapa AI generatif

Basis data menyimpan berkas dan metadata. OCR membantu memperoleh teks, dan pencarian leksikal membantu menemukan kode. Model dapat menyusun jawaban untuk pertanyaan berbahasa bebas dan menghubungkan bukti yang menggunakan istilah berbeda. Akses berkas, pengecekan format, dan penjumlahan rupiah memakai aturan kode.

## 3. Ukuran keberhasilan

Jawaban cocok dengan dokumen acuan, memberi sitasi yang dapat diperiksa, dan mengakui ketika bukti kurang. Skor diukur pada set uji dengan acuan serta scope yang dicatat. Petugas administrasi memeriksa isi dan sumber. Jawaban salah dapat menyebabkan nominal keliru atau lampiran terlewat, sehingga petugas tetap memutuskan apakah berkas layak diajukan.

## 4. Dokumen rujukan

[Inventaris A–H](set-uji/korpus/README.md) berisi bahan sintetis yang dibuat untuk latihan Tensho dan mendukung lebih dari enam acuan pada [set uji](set-uji/README.md). Setiap berkas hanya satu halaman atau satu gambar. Kelayakan minimum enam rujukan dengan sedikitnya tiga halaman setara per dokumen masih terbuka. Untuk lampiran resmi, catat judul, asal, tahun, jumlah halaman, dan bukti izin tiap rujukan yang memenuhi syarat.

## 5. Uji lima kriteria penolakan

| Kriteria | Penilaian |
|---|---|
| AI dipakai untuk bagian yang memerlukan pemahaman bahasa | Lolos secara desain. Rumus dan validasi dikerjakan kode. |
| Output dapat diperiksa benar atau salah | Lolos. Fakta, nominal, dan sitasi diperiksa terhadap acuan. |
| Sumber pengetahuan tersedia dan sah | Data latihan sintetis tersedia. Kelayakan rujukan resmi masih terbuka pada panjang minimum. |
| Produk dapat diuji tanpa data pribadi nyata | Lolos untuk latihan dengan data sintetis. |
| Lingkup realistis untuk satu peserta | Prototipe fokus pada unggah, pencarian bersitasi, dan pemeriksaan paket SPJ terbatas. |

## 6. Batas proyek

Tensho membantu memeriksa bukti. Penanggung jawab administrasi memutuskan keabsahan bukti, persetujuan pembayaran, dan pengajuan resmi.

## 7. Rencana lapisan

| Blok | Lingkup | Risiko terbesar |
|---|---|---|
| B — Kendali | Format keluaran, validasi, dan prototipe pemanggilan tool | Nilai terlihat valid walau tidak didukung bukti |
| C — Grounding | Ekstraksi, retrieval hybrid, scope chat, dan sitasi | OCR keliru atau dokumen relevan tidak terambil |
| D — Agentic | Pemeriksaan multilangkah dengan tool terbatas | Tool diulang atau fakta belum tuntas saat agen berhenti |
| E — Evaluasi | Set uji, biaya, kajian risiko, dan pertanggungjawaban | Klaim terlalu luas untuk korpus dan skenario yang diuji |

Lihat [versi instruksi](instruksi/CATATAN.md) dan [rancangan sistem](rancangan-sistem.md).
