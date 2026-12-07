# Catatan pemakaian model

Isi sejak percobaan Minggu 3 menggunakan metrik pemakaian aktual dari penyedia. Simpan bukti yang sudah disamarkan. Pisahkan endpoint chat dan embedding jika tarif berbeda.

| Tanggal dan ID kasus | Model | Token masuk/keluar | Tarif dan mata uang | Biaya | Bukti |
|---|---|---|---|---|---|
| Agent SPJ, panggilan 1 | Model dari konfigurasi backend | 251 / 59 | Belum diverifikasi | Belum dihitung | [Jejak eksekusi](instruksi/jejak-agent.md) |
| Agent SPJ, panggilan 2 | Model dari konfigurasi backend | 452 / 121 | Belum diverifikasi | Belum dihitung | [Jejak eksekusi](instruksi/jejak-agent.md) |

## Eksperimen workflow dan agen

Gateway mengembalikan model `gpt-4o-mini-2024-07-18` pada 7 Desember 2026. Estimasi biaya memakai tarif Standard USD per juta token menurut penyedia. Input biasa USD 0,15, input cache USD 0,075, dan output USD 0,60. Kolom input cache merupakan bagian dari jumlah input. Estimasi ini hanya menghitung biaya API model. Ekstraksi lokal dan OCR menambah waktu serta penggunaan komputer. Tagihan aktual tidak diakses. [Tarif model OpenAI](https://developers.openai.com/api/docs/models/gpt-4o-mini)

| Kasus | Panggilan model | Token masuk | Input cache | Token keluar | Estimasi USD |
|---|---:|---:|---:|---:|---:|
| W1 | 1 | 228 | 0 | 154 | 0,00012660 |
| A1 | 2 | 729 | 0 | 219 | 0,00024075 |
| W2 | 1 | 228 | 0 | 98 | 0,00009300 |
| A2 | 2 | 729 | 0 | 219 | 0,00024075 |
| W3 | 1 | 228 | 0 | 154 | 0,00012660 |
| A3 | 2 | 729 | 0 | 180 | 0,00021735 |
| B1 | 1 | 264 | 0 | 59 | 0,00007500 |
| B2 | 11 | 8.591 | 2.176 | 182 | 0,00123465 |
| B3 | 2 | 716 | 0 | 183 | 0,00021720 |
| B4 | 2 | 599 | 0 | 36 | 0,00011145 |
| B5 | 2 | 689 | 0 | 136 | 0,00018495 |
| B6 | 6 | 3.069 | 0 | 288 | 0,00063315 |
| Q1 | 1 | 220 | 0 | 40 | 0,00005700 |
| Q2 | 1 | 220 | 0 | 40 | 0,00005700 |
| Q3 | 1 | 220 | 0 | 40 | 0,00005700 |
| B2-cap | 20 | 23.990 | 16.128 | 100 | 0,00244890 |
| B6-fix | 1 | 263 | 0 | 20 | 0,00005145 |
| Q4 | 1 | 210 | 0 | 35 | 0,00005250 |
| Q5 | 1 | 210 | 0 | 35 | 0,00005250 |
| Q6 | 1 | 210 | 0 | 35 | 0,00005250 |
| D1–D3, masing-masing | 0 | 0 | 0 | 0 | 0,00000000 |

Untuk B2, model berjalan dengan pilihan tool otomatis dan berhenti sendiri setelah 11 panggilan. B2-cap memaksa pemilihan tool di tingkat gateway untuk mengukur skenario mencapai batas 20. Biaya USD 0,00244890 adalah estimasi untuk lintasan terkontrol tersebut. Tanpa diskon cache, token yang sama akan bernilai USD 0,00365850. Panjang hasil tool, cache dan konfigurasi output dapat mengubah biaya. [Bukti pemakaian per panggilan](set-uji/hasil-workflow-vs-agen.jsonl)

Untuk tarif per satu juta token, hitung biaya masuk dan keluar secara terpisah lalu jumlahkan. Catat biaya panggilan tool atau OCR jika ada. Laporkan biaya per panggilan, rata-rata per tugas, dan biaya kasus terberat yang diukur. Untuk proyeksi per 100 pengguna, kalikan biaya rata-rata per tugas dengan asumsi jumlah tugas per pengguna dan 100. Nyatakan periode proyeksi dan asumsinya. [Modul biaya](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/06-modul-minggu-14-16-uas.md)
