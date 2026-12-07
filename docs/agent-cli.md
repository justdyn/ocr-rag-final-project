# Prototipe agent SPJ untuk mata kuliah

Prototipe terminal menggunakan model kompatibel OpenAI untuk memilih tool berdasarkan permintaan pengguna. Model melihat hasil setiap panggilan sebelum memilih langkah berikutnya. CLI membaca korpus sintetis A–H dan menyimpan riwayat pesan selama satu eksekusi.

| Tool | Fungsi dan batas akses |
|---|---|
| `bukti` | Mengembalikan teks dan nomor halaman dari satu ID A–H. |
| `total` | Membaca total berlabel dari daftar ID yang sah, menolak total ambigu atau hilang, dan menjumlahkan rupiah dalam kode. |
| `lampiran` | Membandingkan daftar lampiran wajib dan diterima di dokumen F. |

Kode peserta **K = 5** mensyaratkan enam dokumen, 17 kasus, dan tiga tool yang dipanggil agent. Gunakan pertanyaan yang membutuhkan ketiga tool dan periksa jejak yang dicatat CLI. Model memilih tool dengan `tool_choice=auto`. Panggilan fungsi oleh kode di luar prototipe tetap di luar hitungan.

## Cara menjalankan

Isi `LLM_API_KEY`, `LLM_MODEL`, dan bila diperlukan `LLM_BASE_URL` di lingkungan shell. Gunakan model yang mendukung function calling. Jalankan dari root repo dengan venv backend dan Tesseract yang sama dengan Tensho.

```powershell
& backend/.venv/Scripts/python.exe docs/course-agent.py "Baca bukti A untuk nomor SPJ. Hitung total A dan B. Periksa lampiran F. Sertakan sumber."
```

Jejak langkah, nama tool, hasil, dan token yang dilaporkan gateway keluar melalui stderr. Jawaban keluar melalui stdout. Tambahkan `--save tmp/draf-spj.txt` apabila ingin membuat draf lokal. CLI meminta kata `SIMPAN` sebelum membuat berkas dan menolak menimpa berkas yang sudah ada. Pengiriman atau pengajuan resmi tetap dilakukan manusia di luar CLI.

CLI membatasi model hingga enam panggilan dan maksimal tiga tool per panggilan. Gateway yang tidak menghasilkan jawaban atau berulang melewati batas dihentikan. Tool hanya membaca berkas latihan dengan ID yang tercantum. Penggunaan angka sintetis membatasi kesimpulan pada skenario latihan ini.

Eksekusi cloud memakai ketiga tool dalam satu tugas. Tiga pengujian CLI dengan gateway tiruan mencakup konfirmasi simpan, pembatalan, dan batas enam panggilan. [Jejak eksekusi](instruksi/jejak-agent.md)

## Minggu 11 — Percobaan perbaikan prompt

Input “Berapa total SPJ?” tidak menentukan paket atau ID. Pada B6, model mencoba beberapa kombinasi dokumen dan mencapai batas enam panggilan. B6-fix menambah satu instruksi pada prompt eksperimen. “Jika pengguna tidak menentukan paket atau ID dokumen, minta klarifikasi dan jangan panggil tool.” Model langsung meminta ID pada panggilan pertama tanpa memakai tool. Hasil menunjukkan perbaikan pada satu kasus. Prompt uji berada di pembanding portofolio. [Prediksi dan jejak sebelum/sesudah](catatan-proses/minggu-10.md)

Sumber [kode CLI](course-agent.py), [uji CLI](../backend/tests/test_course_agent_cli.py), dan [korpus](set-uji/korpus/README.md).
