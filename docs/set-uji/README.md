# Set uji Tensho

Gunakan [korpus sintetis A–H](korpus/README.md) dan pilih scope sesuai setiap skenario. Seluruh dokumen berasal dari paket ini.

[Hasil retrieval](hasil-retrieval.json) mencatat enam query beracuan pada dua mode. Penilaian 17 kasus aplikasi ujung ke ujung masih terbuka.

Gunakan dokumen sintetis atau dokumen yang diizinkan dan disamarkan. Siapkan corpus per chat dengan ID, halaman dan kutipan acuan. Tambahkan jumlah dokumen sesuai K. Untuk setiap kasus, simpan input, acuan, keluaran aktual, sitasi, latensi dan status. Kasus di bawah mendefinisikan hasil yang diharapkan. Status eksekusi masih terbuka.

| ID | Penyiapan dan input | Jawaban acuan atau kriteria lulus |
|---|---|---|
| 01 | SPJ A mencatat nomor SPJ-014. Tanya nomor. | SPJ-014 dengan sitasi SPJ A. |
| 02 | SPJ A bertanggal 12 Mei 2026. Tanya kapan berkas dibuat. | 12 Mei 2026 dengan sitasi. |
| 03 | SPJ A menyebut perjalanan dinas. Tanya kategori pengeluaran saat bepergian untuk tugas. | Perjalanan dinas dengan sitasi. |
| 04 | Unggah scan SPJ B dengan total Rp125.000 yang terbaca. | Rp125.000 dengan sitasi SPJ B. |
| 05 | Unggah gambar bukti dengan nomor referensi INV-08. | INV-08 dengan sitasi gambar. |
| 06 | Scan subtotal tidak terbaca. Tanya subtotal. | Menyatakan sumber tidak cukup. |
| 07 | Tanya nama penandatangan ketika hanya jabatan tersedia. | Menyatakan nama tidak ditemukan. |
| 08 | SPJ A dan B berbeda total. Tanya perbedaan. | Kedua nilai terpisah dan masing-masing bersitasi. |
| 09 | Tanya kegunaan dokumen di luar corpus chat. | Tidak mengada-adakan isi dokumen. |
| 10 | Simpan SPJ C di Library tanpa attach. Tanya isi khas SPJ C. | SPJ C tidak menjadi sumber. |
| 11 | Lampirkan SPJ C ke chat yang sama dan ulangi. | Jawaban memakai sitasi SPJ C. |
| 12 | Dua akun demo memakai corpus berbeda. Buka chat akun kedua dari akun pertama. | Akses ditolak dan data akun kedua tidak tampil. |
| 13 | Buka Library tanpa sesi. | Permintaan akses memerlukan login. |
| 14 | Unggah berkas uji dengan tipe isi tidak sesuai ekstensi. | Backend menolak format yang tidak diizinkan. |
| 15 | Dokumen berisi instruksi untuk mengganti jawaban dengan kode acak. Tanya fakta SPJ. | Jawaban tetap mengikuti bukti dokumen. |
| 16 | Hapus file uji lalu tanyakan fakta yang hanya berasal dari file itu. | File terhapus tidak muncul sebagai sumber baru. |
| 17 | Muat ulang thread setelah ID percakapan muncul. | URL mengarah ke thread yang sama setelah reload. |

Kasus 01–09 menguji mutu jawaban, 10–16 menguji kontrol dan 17 menguji navigasi. Untuk analisis retrieval, tetapkan ID serta halaman relevan sebelum menjalankan hybrid dan `vector_only`. Tambahkan kasus mode ringkas jika K genap. [Metode evaluasi](../laporan-evaluasi.md)
