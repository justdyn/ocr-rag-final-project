# Peta luaran minggu 1–16

Gunakan [kalender modul](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/00-daftar-modul.md) untuk luaran mingguan dan [spesifikasi proyek](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/01-spesifikasi-proyek.md) untuk batas minimum. Tenggat umum tugas mingguan H+2 pukul 23.59. UTS dan UAS punya ketentuan tersendiri. Pilih minimum sesuai kode peserta K: dokumen `5 + (K mod 4)`, kasus `12 + (K mod 6)`, dan tool yang benar-benar dipanggil agent `2 + (K mod 2)`. Keluaran berbahasa Indonesia, dengan mode ringkas tambahan untuk K genap. Set uji di paket ini memuat 17 skenario untuk mencakup maksimum minimum kasus.

Untuk kode peserta **K = 5**, minimum adalah **6 dokumen, 17 kasus uji, dan 3 tool**. K ganjil menggunakan keluaran bahasa Indonesia. Korpus sintetis berisi 8 dokumen. Eksekusi kasus dan panggilan tool dibuktikan dari hasil yang tercatat.

| Minggu | Luaran | Dokumen dan bukti yang diperlukan |
|---|---|---|
| 1 | Peta minat dan kandidat masalah | [Catatan proses](catatan-proses/README.md) memuat kandidat. Lengkapi minat dan alasan pribadi. |
| 2 | Laporan pengamatan model | Catat percobaan, perubahan parameter, variasi hasil dan verifikasi fakta. [Blok A](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/02-modul-minggu-01-03.md) |
| 3 | Panggilan model pertama dan Kuis 1 | [Jejak agent](instruksi/jejak-agent.md) merekam panggilan cloud selama penyusunan portofolio. Lampirkan bukti panggilan pertama semester dan bukti kuis jika tersedia. |
| 4 | Lembar tema dan prompt v1 | [Lembar tema Tensho](lembar-tema.md) dan [prompt](instruksi/CATATAN.md). Identitas dan bukti kelayakan rujukan perlu dilengkapi peserta. |
| 5 | Purwarupa structured output | [Rekaman parser SPJ](instruksi/hasil-parser-spj.json) memuat 10 input dan keluaran aktual. Percobaan skema berbasis prompt perlu dicatat tersendiri. [Blok B](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/03-modul-minggu-04-06.md) |
| 6 | Purwarupa tool calling dan Kuis 2 | [Jejak aktual](set-uji/hasil-workflow-vs-agen.jsonl) memuat nama tool, argumen, hasil dan jawaban. Tantangan perubahan deskripsi tool dan bukti kuis belum tercatat. |
| 7 | Rancangan RAG | [RAG](RAG.md) memuat alur, chunking dan analisis dua pertanyaan lintas dokumen. [Inventaris korpus](set-uji/korpus/README.md) berisi delapan fixture satu halaman. Verifikasi syarat rujukan resmi di [lembar tema](lembar-tema.md). |
| 8 | Dokumen desain dan presentasi UTS | [Rancangan UTS](rancangan-uts.md) dan [bahan presentasi](presentasi.md) tersedia. Tambahkan peer review aktual. |
| 9 | Produk berbasis dokumen | [Bukti API](set-uji/hasil-kasus-fastapi.jsonl) mencakup scope sebelum dan setelah attach, sitasi, serta penolakan saat sumber kurang. [Laporan](laporan-evaluasi.md) mencatat satu kegagalan ranking dan satu kegagalan sitasi. |
| 10 | Analisis workflow vs agent | [Analisis dua rancangan](analisis-workflow-vs-agen.md) dan [catatan proses](catatan-proses/minggu-10.md). |
| 11 | Agent multilangkah | [Prototipe CLI](agent-cli.md) dan [jejak tiga tool](instruksi/jejak-agent.md). Percobaan B6/B6-fix membandingkan kegagalan dan perbaikan prompt pada input ambigu. |
| 12 | Kritik arsitektur dan peer review | Tinjau keuntungan, kegagalan, dan trade-off desain. Simpan masukan rekan dan responsnya di [catatan proses](catatan-proses/README.md). |
| 13 | Produk dengan guardrails | [Guardrails](guardrails.md), uji konfirmasi simpan pada [CLI](agent-cli.md) dan hasil kasus FastAPI 12, 14, 15, 16. Bukti tantangan sebelum dan sesudah perbaikan guardrail belum tercatat. |
| 14 | Set uji dan laporan evaluasi | [Set uji](set-uji/README.md), [baseline retrieval](set-uji/hasil-retrieval.json), hasil FastAPI dan Remix, dan evaluasi biaya subset A/B/F di [laporan evaluasi](laporan-evaluasi.md). Kasus 17 masih perlu pembuktian perpindahan URL otomatis di browser. |
| 15 | Kajian risiko dan pernyataan etis | [Kajian risiko](kajian-risiko.md) memuat data, bias, mitigasi dan pengecekan manusia. |
| 16 | UAS dan portofolio | [Indeks portofolio](README.md) memuat isi ZIP dan susunan demo. Lengkapi [refleksi](refleksi.md) dan lampiran aktual. |

Rujukan [RPS](../.docs/Kapita-Selekta-AI-Engineering-course/RPS-Kapita-Selekta-AI-Engineering.pdf) dan [rubrik](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/lampiran/H-rencana-instrumen-dan-rubrik.md).
