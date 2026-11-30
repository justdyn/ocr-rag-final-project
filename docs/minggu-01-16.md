# Peta luaran minggu 1–16

Gunakan [kalender modul](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/00-daftar-modul.md) untuk luaran mingguan dan [spesifikasi proyek](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/01-spesifikasi-proyek.md) untuk batas minimum. Tenggat umum tugas mingguan H+2 pukul 23.59. UTS dan UAS punya ketentuan tersendiri. Pilih minimum sesuai kode peserta K: dokumen `5 + (K mod 4)`, kasus `12 + (K mod 6)`, dan tool yang benar-benar dipanggil agent `2 + (K mod 2)`. Keluaran berbahasa Indonesia, dengan mode ringkas tambahan untuk K genap. Set uji di paket ini memuat 17 skenario untuk mencakup maksimum minimum kasus.

Untuk kode peserta **K = 5**, minimum adalah **6 dokumen, 17 kasus uji, dan 3 tool**. K ganjil menggunakan keluaran bahasa Indonesia. Korpus sintetis berisi 8 dokumen. Eksekusi kasus dan panggilan tool dibuktikan dari hasil yang tercatat.

| Minggu | Luaran | Dokumen dan bukti yang diperlukan |
|---|---|---|
| 1 | Peta minat dan kandidat masalah | [Catatan proses](catatan-proses/README.md) memuat kandidat. Lengkapi minat dan alasan pribadi. |
| 2 | Laporan pengamatan model | Catat percobaan, perubahan parameter, variasi hasil dan verifikasi fakta. [Blok A](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/02-modul-minggu-01-03.md) |
| 3 | Panggilan model pertama dan Kuis 1 | [Jejak agent](instruksi/jejak-agent.md) merekam panggilan cloud selama penyusunan portofolio. Lampirkan bukti panggilan pertama semester dan bukti kuis jika tersedia. |
| 4 | Lembar tema dan prompt v1 | Gunakan [rancangan akhir](rancangan-sistem.md), [prompt](instruksi/CATATAN.md) dan [lembar tema resmi](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/lampiran/B-lembar-tema-proyek.md). |
| 5 | Purwarupa structured output | [Rekaman parser SPJ](instruksi/hasil-parser-spj.json) memuat 10 input dan keluaran aktual. Percobaan skema berbasis prompt perlu dicatat tersendiri. [Blok B](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/03-modul-minggu-04-06.md) |
| 6 | Purwarupa tool calling dan Kuis 2 | Buktikan model memanggil minimal satu tool eksternal dan memakai hasilnya. Simpan nama tool, argumen, hasil dan jejak. Ikuti kuis sesuai jadwal. [Blok B](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/03-modul-minggu-04-06.md) |
| 7 | Rancangan RAG | [RAG](RAG.md) memuat alur dan keputusan chunking. Lampirkan inventaris corpus serta contoh jawaban dengan sumber dan tanpa bukti. |
| 8 | Dokumen desain dan presentasi UTS | [Rancangan UTS](rancangan-uts.md) dan [bahan presentasi](presentasi.md) tersedia. Tambahkan peer review aktual. |
| 9 | Produk berbasis dokumen | Rekam bukti unggah, attach, jawaban bersitasi, penolakan saat bukti kurang dan satu kasus retrieval meleset beserta sebabnya. [RAG](RAG.md) |
| 10 | Analisis workflow vs agent | [Rancangan akhir](rancangan-sistem.md) menjelaskan pembagian keputusan antara kode dan model. |
| 11 | Agent multilangkah | [Prototipe CLI](agent-cli.md), [jejak tiga tool](instruksi/jejak-agent.md), dan uji batas langkah tersedia. |
| 12 | Kritik arsitektur dan peer review | Tinjau keuntungan, kegagalan, dan trade-off desain. Simpan masukan rekan dan responsnya di [catatan proses](catatan-proses/README.md). |
| 13 | Produk dengan guardrails | [Guardrails](guardrails.md) menjelaskan kontrol. Buktikan persetujuan manusia sebelum tindakan tak dapat dibatalkan pada agent. |
| 14 | Set uji dan laporan evaluasi | [Set uji](set-uji/README.md) dan [laporan evaluasi](laporan-evaluasi.md). Isi hasil, baseline, kalibrasi, variasi dan biaya aktual. |
| 15 | Kajian risiko dan pernyataan etis | [Kajian risiko](kajian-risiko.md) memuat data, bias, mitigasi dan pengecekan manusia. |
| 16 | UAS dan portofolio | [Indeks portofolio](README.md) memuat isi ZIP dan susunan demo. Lengkapi [refleksi](refleksi.md) dan lampiran aktual. |

Rujukan [RPS](../.docs/Kapita-Selekta-AI-Engineering-course/RPS-Kapita-Selekta-AI-Engineering.pdf) dan [rubrik](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/lampiran/H-rencana-instrumen-dan-rubrik.md).
