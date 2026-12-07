# Petikan PRD Tensho

- Tanggal penyalinan: 3 Desember 2026.
- Disalin dari dokumen internal; versi kerja tidak dipublikasikan.

## Kebutuhan fungsional

Petikan §6 berikut mempertahankan nomor dan prioritas asal. Uraian diringkas dalam bahasa Indonesia.

| Nomor | Prioritas | Ketentuan |
| --- | --- | --- |
| FR-01 | Must | Pemilik yang terautentikasi dapat mengunggah berkas. Server memeriksa signature dan ingest menghasilkan `document_chunk` serta koleksi Chroma per berkas. |
| FR-02 | Must | Citra dan PDF pindai yang tidak memenuhi ambang text layer memakai Tesseract. Berkas gagal dengan kode `tesseract_not_found` bila binary tidak tersedia. |
| FR-03 | Must | Chat produk memakai hybrid retrieval. Urutan hasil mengikuti weighted RRF. |
| FR-04 | Must | `vector_only` tersedia melalui API kueri untuk evaluasi. |
| FR-05 | Must | Retrieval terbatas pada keanggotaan berkas dari lingkup percakapan. Library menampilkan berkas pemilik. |
| FR-06 | Must | Melampirkan berkas melalui Library atau composer mencatat keanggotaan dan dapat membuat knowledge implisit. |
| FR-07 | Must | Ingest menyimpan atribut dan asal bukti. Simpan rujukan chunk ketika diketahui. |
| FR-08 | Must | Ekstraksi awal memakai aturan serta OCR atau teks. |
| FR-09 | Must | Nominal ekspor dihitung dari kuantitas, harga satuan, dan jumlah baris dalam kode. |
| FR-10 | Must | Konfirmasi dan ekspor ditolak dengan HTTP 422 jika keyakinan ekstraksi di bawah ambang. |
| FR-11 | Must | Rancangan awal mengikat slot ke bidang data pada template statis Markdown atau HTML dengan pemetaan slot JSON. |
| FR-12 | Must | Pengguna mengonfirmasi draf sebelum mengunduh. Rumusan awal menyebut POST untuk ekspor. |
| FR-13 | Must | Dokumen resmi dihasilkan dari template yang diisi dan ditinjau. |
| FR-14 | Must | Chat dan generasi naratif atau revisi memerlukan konfigurasi LLM. Ekstraksi berbasis aturan dapat dijalankan tanpa LLM. |
| FR-15 | Must | Chat dan draf menyertakan sumber terstruktur. Frame `sources` chat memuat identitas percakapan. |
| FR-16 | Must | JWT disimpan dalam cookie httpOnly melalui BFF. |
| FR-18 | Should | Draf SPJ menggunakan lampiran percakapan dan ditinjau sebelum diunduh. |
| FR-23 | Must | Admin dapat mengubah konfigurasi layanan LLM. Nilai kunci disamarkan pada respons. |

## Kebutuhan nonfungsional

Petikan §7 menetapkan demonstrasi dengan satu operator dan penyimpanan lokal. Generasi melalui API memungkinkan operasi tanpa GPU. SQLite memakai WAL, batas waktu lock, dan retry terbatas. Indeks BM25 di-cache dalam memori proses. Unggahan paralel dibatasi hingga tiga. Batas ukuran berkas kode frontend adalah 500 baris. PRD mengecualikan Docker Compose sebagai keluaran wajib v1.
