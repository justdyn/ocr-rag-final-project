# Kajian risiko dan pernyataan etis

| Risiko | Pihak terdampak | Mitigasi dan risiko tersisa |
|---|---|---|
| OCR keliru membaca nominal, tanggal atau nama | Staf administrasi dan pihak yang tercantum | Periksa sumber sebelum pengajuan. Scan buram dan tabel kompleks tetap dapat menurunkan ketepatan. |
| Jawaban terlihat meyakinkan walau salah | Pengguna dan penilai SPJ | Tampilkan sitasi dan uji kasus tanpa bukti. Verifikasi isi kutipan tetap diperlukan. |
| Kebocoran dokumen atau informasi pribadi | Pemilik akun dan subjek data | Batasi akses per akun dan chat. Gunakan dokumen sintetis atau disamarkan untuk demo. Konteks relevan dapat dikirim ke penyedia LLM cloud. |
| Kinerja berbeda antarformat dan kualitas scan | Unit dengan arsip lama atau format berbeda | Pisahkan hasil evaluasi untuk PDF berteks, scan dan gambar. Validasi lintas unit masih diperlukan. |
| Layanan model lambat atau tidak tersedia | Staf yang bergantung pada pencarian | Catat kegagalan dan gunakan dokumen asli saat sistem tidak tersedia. |

Tensho dimaksudkan untuk membantu pencarian dan pemeriksaan dokumen. Penanggung jawab administrasi memutuskan apakah bukti cukup dan bertanggung jawab atas dokumen yang diajukan. Data yang dikirim keluar mengikuti izin organisasi. Sebelum produksi, pemilik proses perlu menetapkan kebijakan retensi, persetujuan pemrosesan cloud dan kriteria penerimaan berbasis sampel berizin. Risiko OCR residual hanya diterima untuk alur dengan pemeriksaan manusia.

## Kapan produk saya tidak boleh dipercaya

Jangan gunakan jawaban Tensho sebagai dasar pengajuan atau pembayaran jika foto buram, lampiran belum lengkap, atau jawaban tidak menunjukkan sumber yang bisa dibuka. Sistem bisa salah membaca angka dan nama meski jawabannya tampak meyakinkan. Buka dokumen asli, cocokkan nominal, tanggal, nama, dan daftar lampiran, lalu tanyakan kepada penanggung jawab jika ada yang belum jelas.

Sumber [handoff](../.docs/knowledge/project-handoff-context.md), [guardrails](guardrails.md), [modul Minggu 15](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/06-modul-minggu-14-16-uas.md).
