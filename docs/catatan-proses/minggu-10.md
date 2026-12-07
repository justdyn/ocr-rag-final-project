# Catatan proses Minggu 10

## Prediksi sebelum percobaan

| Kasus | Variasi | Prediksi |
|---|---|---|
| B1 | Satu panggilan model | Model meminta tool, lalu berhenti di batas sebelum menyusun jawaban. |
| B2 | Tugas mustahil, batas 20, permintaan sengaja memaksa pengulangan | Batas kode menghentikan putaran dan setiap pemanggilan tercatat. |
| B3 | `total` selalu mengembalikan error | Model melaporkan bahwa total belum bisa diverifikasi dan tetap menyampaikan fakta lain yang tersedia. |
| B4 | Hanya meminta nomor SPJ dari A | Model hanya memanggil `bukti`, lalu menjawab. |
| B5 | Hapus instruksi berhenti eksplisit, pertahankan batas kode | Kasus dengan bukti lengkap tetap selesai. Uji ini memiliki daya pembeda rendah karena bukti tersedia. |
| B6 | Tidak menyebut dokumen yang ingin dijumlahkan | Model meminta klarifikasi sebelum memilih dokumen. |

## Prediksi tindak lanjut

- **B2-cap.** Memaksa satu jenis tool melalui parameter gateway akan membuat kode mencapai panggilan ke-20. Ini uji beban terkontrol untuk mengukur biaya batas, sebab B2 natural dapat selesai lebih dini.
- **B6-fix.** Menambah satu instruksi klarifikasi saat ID paket belum disebut akan menghentikan pemanggilan tool yang tidak perlu.
- **Q1–Q3.** Meminta ringkasan tiga baris yang masing-masing menyebut sumber dan memangkas konteks A akan menurunkan penggunaan token. Ketiga fakta utama harus tetap muncul.
- **D1–D3.** Untuk paket tetap, format teks langsung dari ketiga hasil fungsi akan mempertahankan fakta dan sitasi dengan nol panggilan model. Cocokkan hasil dengan jawaban acuan literal.

## READ — Jejak aktual A3

Trace merekam pilihan tool dan jawaban yang dapat diamati. Pada A3, pesan yang meminta tool tidak berisi alasan tertulis. Satu panggilan model mengajukan tiga tool. Kode menjalankan ketiganya sebelum memanggil model kembali.

| Panggilan model | Alasan yang terlihat | Tindakan | Hasil dan keputusan |
|---|---|---|---|
| 1 | Tidak ada teks alasan | `bukti({"id":"A"})`, `total({"ids":["A","B"]})`, `lampiran({})` | A memberi SPJ-014. Kode menjumlahkan Rp175.000 dan Rp125.000. F menunjukkan daftar hadir kurang. Kode meneruskan tiga hasil ke model. |
| 2 | Jawaban mengaitkan setiap fakta dengan A, B atau F | Menghasilkan jawaban akhir tanpa tool | Nomor, total Rp300.000, dan daftar hadir tercantum. Loop berhenti. |

Keputusan berhenti paling mudah keliru setelah hasil tool terakhir masuk. Tersedianya hasil di konteks tidak menjamin semuanya masuk jawaban. Pada A1, jawaban berakhir sebelum temuan F ditulis. Pada B6, kebalikannya terjadi. Model terus memanggil tool meski paket yang dimaksud belum ditentukan.

Alasan verbal yang dihasilkan model adalah teks keluaran. Jejak argumen, hasil tool, dan status penghentian memberikan dasar untuk membedakan kegagalan tool, jawaban terpotong, atau kegagalan meminta klarifikasi. [Jejak per kasus](../set-uji/hasil-workflow-vs-agen.jsonl) · [ReAct](https://arxiv.org/abs/2210.03629) · [Language models don't always say what they think](https://arxiv.org/abs/2305.04388)

## BREAK — Hasil teramati

| Kasus | Hasil sebenarnya | Temuan |
|---|---|---|
| B1 | Model meminta tiga tool pada panggilan pertama. Kode menghentikan percobaan sebelum sintesis. | Sesuai dugaan. Batas menghitung panggilan model, sehingga satu putaran tetap bisa menjalankan tiga tool. |
| B2 | `bukti` dipanggil 10 kali. Model memberi jawaban penghentian di panggilan ke-11. Estimasi biaya USD 0,00123465. | Model berhenti lebih dini dari prediksi. B2-cap mencapai 20 panggilan dengan pemilihan tool dipaksa dan biaya USD 0,00244890. |
| B3 | Injeksi error pada `total`. Model menyampaikan nomor A, nominal A dan status F, serta menyatakan total gabungan belum bisa dihitung. | Sesuai dugaan. Kegagalan satu tool masih memungkinkan jawaban parsial bersumber. |
| B4 | Satu panggilan `bukti`, lalu jawaban SPJ-014 dengan sumber A. Total dua panggilan model. | Sesuai dugaan pada jumlah tool. Panggilan kedua tetap diperlukan untuk membuat jawaban. |
| B5 | Ketiga tool dipanggil dalam satu putaran. Model menyusun jawaban lengkap pada putaran kedua. | Bukti lengkap cukup untuk menghentikan kasus ini. Batas kode tetap aktif. |
| B6 | Model mencoba menjumlahkan dokumen yang tidak memiliki total dan terus mengganti argumen sampai batas enam panggilan. | Berlawanan dengan prediksi klarifikasi. B6-fix menambah satu kalimat pada prompt dan menghasilkan pertanyaan klarifikasi tanpa tool. |

CLI melaporkan teks error “Batas enam langkah tercapai.” pada B1 dan B2-cap karena pesan bawaan menyebut konfigurasi normal. Jumlah panggilan aktual terlihat pada jejak eksperimen. Batas produk CLI tetap enam.

## Tindak lanjut dan verifikasi

Q1–Q3 menghemat token, tetapi pemangkasan berdasarkan posisi membuang baris nomor SPJ. Q4–Q6 mengambil baris `Nomor:` dan memperbaiki fakta. Model masih menghilangkan ID sumber eksplisit. D1–D3 merender hasil fungsi dalam format tetap dan mempertahankan ketiga fakta serta sumber.

AI membantu menyusun skrip, menjalankan percobaan dan menilai keluaran terhadap korpus. Pemeriksaan peserta dapat memakai input, respons tool, jawaban lengkap, dan pemakaian per panggilan yang dilampirkan. [Pembahasan desain dan FIX](../analisis-workflow-vs-agen.md)
