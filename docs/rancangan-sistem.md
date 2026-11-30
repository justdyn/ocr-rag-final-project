# Rancangan akhir Tensho

## Persoalan dan ukuran keberhasilan

Staf administrasi perlu mencari informasi pada kumpulan SPJ yang mencakup PDF berteks, scan, dan gambar. Tensho memberi jawaban dengan sumber yang bisa diperiksa. Keberhasilan dinilai dari apakah dokumen relevan ditemukan, klaim didukung kutipan, dan dokumen di luar scope tetap tidak muncul. Handoff mencatat validasi dengan pemangku kepentingan serta dokumen SPJ nyata masih menjadi gap.

## Keputusan desain

| Pilihan | Alasan dan konsekuensi |
|---|---|
| Remix BFF dan FastAPI | Cookie dan alur browser terpusat di BFF. Pipeline dokumen tetap dekat pustaka Python. Dua proses perlu dikonfigurasi. |
| Text layer sebelum OCR | Menghindari OCR pada teks yang sudah tersedia. Scan berkualitas buruk tetap perlu ditinjau. |
| BM25 dan dense fusion | Melayani query dengan kode literal dan parafrasa. Manfaatnya perlu dibuktikan terhadap baseline dense. |
| Scope eksplisit per chat | Pengguna memilih dokumen rujukan. Dokumen miliknya yang belum dilampirkan tidak otomatis ikut. |
| Perhitungan nominal di kode atau SQL | Perhitungan dapat diverifikasi. Angka hasil OCR tetap perlu dibandingkan dengan sumber. |
| Workflow RAG | Aplikasi menentukan urutan retrieval dan generasi, sehingga scope dan langkah mudah ditelusuri. |

Untuk tugas tool calling dan agent, [prototipe CLI](agent-cli.md) menyediakan tiga tool. Model memilih pencarian bukti, penjumlahan nominal, atau pemeriksaan kelengkapan lampiran. Corpus CLI dibatasi pada dokumen latihan. Panggilan service dalam workflow chat produk tidak dihitung sebagai tool call yang dipilih model.

Sumber [arsitektur](arsitektur-sistem.md), [RAG](RAG.md), [handoff](../.docs/knowledge/project-handoff-context.md), [spesifikasi proyek kuliah](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/01-spesifikasi-proyek.md).
