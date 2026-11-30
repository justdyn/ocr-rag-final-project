# Bukti eksekusi agent SPJ

Permintaan ke gateway cloud meminta nomor SPJ dari A, total gabungan A dan B, serta kelengkapan lampiran F. Eksekusi memakai korpus sintetis.

| Langkah | Token masuk | Token keluar | Hasil teramati |
|---|---:|---:|---|
| 1 | 251 | 59 | Model meminta `bukti`, `total`, dan `lampiran`. |
| 2 | 452 | 121 | Model menerima ketiga hasil dan menjawab dalam bahasa Indonesia. |

Tool `bukti` mengembalikan SPJ-014 dari A. Tool `total` menjumlahkan Rp175.000 dari A dan Rp125.000 dari B menjadi Rp300.000. Tool `lampiran` menemukan daftar hadir belum tersedia menurut F. Jawaban mencantumkan ketiga hasil beserta dokumen A, B dan F sebagai sumber.

Gateway melaporkan **703 token masuk dan 180 token keluar**. Tarif dan biaya tagihan belum terverifikasi. [Prototipe CLI](../agent-cli.md)
