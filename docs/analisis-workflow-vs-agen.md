# Minggu 10 — Workflow vs agen untuk pemeriksaan SPJ

Petugas perlu memastikan nomor SPJ, menjumlahkan dua bukti pengeluaran, dan mengetahui lampiran yang masih kurang sebelum memeriksa berkas. Korpus latihan menetapkan tiga jawaban acuan. A halaman 1 mencatat SPJ-014 dan Rp175.000. B halaman 1 mencatat Rp125.000, sehingga totalnya Rp300.000. F halaman 1 menunjukkan bahwa daftar hadir masih kurang. [Korpus sintetis](set-uji/korpus/README.md)

## Dua rancangan

**Workflow tetap.** Kode menjalankan fungsi baca A, total A dan B, dan periksa F. Model menerima hasil ketiga fungsi dalam satu panggilan untuk menyusun jawaban bersitasi. Pada rancangan operasional, jika suatu fungsi gagal, kode menandai pemeriksaan itu dan menampilkan hasil lain yang sudah diverifikasi. Prototipe pembanding hanya menguji jalur tetap pada kasus dengan bukti lengkap.

```text
[Permintaan verifikasi A/B/F] --> [Baca A] --> [Jumlahkan A dan B]
                                                         |
                                                         v
[Ringkasan bersumber] <-- [Satu panggilan model] <-- [Periksa F]
```

**Agen berbatas.** Model memilih tool berdasarkan permintaan dan hasil sebelumnya. Tool baca, hitung, dan periksa lampiran dipanggil melalui kode yang sama dengan workflow. Prototipe mengizinkan enam panggilan model dan maksimal tiga tool per panggilan. Agen menyelesaikan tugas ketika model menghasilkan jawaban akhir. Saat batas tercapai, program mengembalikan error. Petugas memeriksa hasil dan mengambil keputusan administratif. [Prototipe CLI](agent-cli.md)

```text
[Permintaan] --> [Model menilai tugas]
                      |
                      +--> [Jawaban akhir] --> [Petugas memeriksa sumber]
                      |
                      +--> [Kode validasi argumen, jalankan tool]
                                  |
                                  +--> [Hasil atau error kembali ke model]
                      |
                      +--> [Batas habis] --> [Hentikan percobaan]
```

| Aspek | Workflow tetap | Agen berbatas |
|---|---|---|
| Prediktabilitas | Urutan dan jumlah fungsi diketahui dari kode. Ringkasan dapat bervariasi. | Model bisa mengelompokkan, mengulang, atau melewati tool. Batas kode membatasi durasi putaran, sedangkan timeout membatasi panggilan individual. |
| Biaya | Satu panggilan model dan jumlah operasi lokal diketahui dari kontrak. | Setiap putaran membawa riwayat dan hasil tool. Jumlah putaran serta panjang riwayat memengaruhi biaya dan latensi. |
| Kemudahan pengujian | Uji hasil tiap fungsi, isi ringkasan, dan cabang error secara terpisah. | Ulangi tugas yang sama. Nilai hasil akhir terhadap acuan dan periksa trace untuk mendiagnosis tool yang salah atau penghentian dini. |
| Penanganan kegagalan | Kode dapat menentukan kapan mengembalikan hasil parsial atau meminta bukti tambahan. | Model bisa mencoba cara lain setelah error, tetapi bisa mengulang tool, berhenti terlalu dini, atau menebak. |
| Kualitas hasil | Urutan tetap mencakup seluruh pemeriksaan paket A/B/F. Perubahan jenis paket perlu aturan atau input baru. | Model dapat membaca bukti tambahan jika hasil awal mengubah pemeriksaan. Ia juga dapat menafsirkan permintaan ambigu tanpa klarifikasi. |

Pilihan untuk pemeriksaan paket A/B/F adalah **workflow tetap**. Ketiga langkah dapat ditetapkan sebelum eksekusi. Kekurangan yang diterima adalah keterbatasan pada paket yang prosedurnya diketahui. Agen CLI tetap menjadi purwarupa untuk permintaan eksploratif di mana temuan pertama menentukan pemeriksaan lanjutan. Perbandingan ini menguji paket tetap, sehingga nilai eksplorasi agen masih berupa hipotesis.

Pada Tensho, validasi unggahan dan akses, ekstraksi/OCR, retrieval dalam scope percakapan, penggabungan ranking, perhitungan rupiah, serta persetujuan manusia untuk penerapan perubahan berada di workflow. Kode menetapkan urutan dan aturan yang harus konsisten. Chat RAG memanggil model untuk menyusun jawaban dari sumber terpilih. [Rancangan akhir](rancangan-sistem.md)

## FIX — Rancangan tabel temuan survei

| Keputusan yang keliru | Akibat | Perbaikan |
|---|---|---|
| Seluruh konversi menjadi agen | Model dapat melewatkan kolom atau mengulang langkah pada tugas yang urutannya sudah jelas. | Baca laporan, ekstrak temuan, validasi skema, lalu render tabel dalam workflow tetap. |
| Tool kirim dan hapus tersedia serta berjalan otomatis | Tabel bisa terkirim sebelum ditinjau atau draf hilang. | Keluarkan kedua tool dari konversi. Jika diperlukan kemudian, lakukan melalui tindakan terpisah yang dikonfirmasi petugas. |
| Tidak ada batas langkah | Error atau output buruk dapat memicu putaran berulang. | Batasi jumlah percobaan dan durasi. Kembalikan error yang dapat ditindaklanjuti saat batas tercapai. |
| Status selesai bergantung pada pernyataan model | Tabel yang belum lengkap dapat dianggap selesai. | Kode memeriksa struktur, kolom wajib, dan hubungan temuan dengan sumber sebelum menyerahkan hasil untuk review. |

## Cara mengukur

Nilai hasil terhadap empat kriteria per jawaban. Nomor SPJ tepat dan merujuk ke A, total tepat dan merujuk ke A dan B, lampiran yang kurang tepat dan merujuk ke F, serta jawaban tidak menambah fakta tanpa dukungan. Nilai lulus hanya bila keempat kriteria terpenuhi. Catat panggilan model, eksekusi tool, token masuk dan keluar, latensi total serta jawaban untuk setiap percobaan. Jejak model dipakai untuk diagnosis. Acuan dokumen dipakai untuk menilai hasil.

Sumber metode [Modul Minggu 10 §10.1–10.4](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/05-modul-minggu-10-13.md), [Building effective agents](https://www.anthropic.com/research/building-effective-agents), dan [Demystifying evals for AI agents](https://www.anthropic.com/research/demystifying-evals-for-ai-agents).

## BUILD — Hasil dan biaya 100 permintaan

Pada 7 Desember 2026, kedua rancangan dijalankan tiga kali untuk permintaan A/B/F yang identik. Model yang sama memakai temperature 0 dan batas 160 token keluaran per panggilan. Kedua rancangan memakai ekstraksi serta fungsi lokal yang sama. Harga di bawah dihitung dari token aktual dan tarif API yang tercatat. Hasil biaya untuk 100 permintaan adalah proyeksi dari rata-rata tiga percobaan.

| Rancangan | Lulus | Panggilan model per tugas | Token masuk/keluar, akumulasi tiga uji | Median latensi | USD untuk 100 permintaan |
|---|---:|---:|---:|---:|---:|
| Workflow tetap, W1–W3 | 3/3 | 1 | 684 / 406 | 2,391 detik | 0,011540 |
| Agen, A1–A3 | 2/3 | 2 | 2.187 / 618 | 4,686 detik | 0,023295 |

A1 berhenti sebelum menyebut lampiran yang kurang. A2 menyebut ketiga fakta dan sumbernya, tetapi kalimat penutup opsional terpotong. A3 selesai dengan ketiga fakta. W1–W3 menyebut ID dokumen bersama fakta dalam isi jawaban, meski daftar sumber di penutup hanya menyebut hasil fungsi. Penilaian dilakukan terhadap empat kriteria fakta dan sumber di atas.

Agen diproyeksikan menghabiskan **2,02 kali** biaya workflow. Selisihnya sekitar USD 0,011755 per 100 permintaan. Selisih itu membeli kemampuan memilih tool setelah melihat hasil sebelumnya. Pada paket A/B/F, agen memilih ketiga tool sekaligus di setiap uji, sehingga tidak ada keputusan lanjutan yang memperbaiki kualitas. Sampel hanya satu jenis tugas dengan tiga pengulangan setiap rancangan.

B2 menghabiskan 8.591 token masuk dan 182 token keluar dalam 11 panggilan, sekitar USD 0,00123465. Karena model berhenti sendiri sebelum 20, percobaan B2-cap memakai `tool_choice` untuk memaksa tool `bukti`. Kode menghentikan percobaan setelah tepat 20 panggilan. Token aktualnya 23.990 masuk dan 100 keluar dengan 16.128 token input cache. Estimasi biaya sekitar **USD 0,00244890** untuk skenario terkontrol itu. [Catatan pemakaian](catatan-pemakaian.md) · [Hasil mentah](set-uji/hasil-workflow-vs-agen.jsonl) · [Prediksi dan hasil BREAK](catatan-proses/minggu-10.md)

Jalankan dari root melalui venv backend dengan Tesseract tersedia. Atur `LLM_BASE_URL`, `LLM_MODEL` dan `LLM_API_KEY` lewat lingkungan, seperti pada [panduan CLI](agent-cli.md). Skrip mencetak satu objek JSON per percobaan tanpa merekam header atau kredensial. Gunakan ID percobaan untuk membatasi panggilan.

```powershell
& backend/.venv/Scripts/python.exe docs/uji-workflow-vs-agen.py W1 A1
& backend/.venv/Scripts/python.exe docs/uji-workflow-vs-agen.py D1 D2 D3
```
