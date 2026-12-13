# Spesifikasi Kebutuhan Perangkat Lunak Tensho

**Dokumen pendukung seminar proposal tugas akhir | 3 Desember 2026**

## 1. Pendahuluan

### 1.1 Tujuan dan ruang lingkup

Dokumen ini menetapkan kebutuhan Tensho untuk menelusuri bukti Surat Pertanggungjawaban (SPJ) dan menyiapkan paket SPJ yang memuat Surat Perintah Bayar (SPBY). Tensho mengolah PDF dan citra, mengambil potongan bukti yang relevan melalui hybrid retrieval, serta menyediakan percakapan bersitasi dan peninjauan draf sebelum pengunduhan. Sasaran penelitian adalah membandingkan mutu temu kembali hybrid dengan pencarian dense saja dan menilai ketepatan hasil ekstraksi dan isian. Protokol evaluasi dirujuk pada [Laporan evaluasi](../laporan-evaluasi.md).

### 1.2 Definisi dan singkatan

| Istilah | Definisi |
| --- | --- |
| ITK / FSTI | Institut Teknologi Kalimantan / Fakultas Sains dan Teknologi Informasi. |
| SPJ / SPBY | Surat Pertanggungjawaban / Surat Perintah Bayar. |
| PPK / BPP | Pejabat Pembuat Komitmen / Bendahara Pengeluaran Pembantu. |
| MAK / NIP | Kode mata anggaran pada template SPBY / Nomor Induk Pegawai. |
| OCR | Optical Character Recognition, pengenalan teks pada citra. |
| RAG / LLM | Retrieval-Augmented Generation / Large Language Model. RAG menyertakan bukti terambil sebagai konteks model. |
| BM25 / RRF | Best Matching 25, pemeringkatan leksikal / Reciprocal Rank Fusion, penggabungan peringkat. |
| BFF / JWT / SSE | Backend for Frontend / JSON Web Token / Server-Sent Events. |
| XLSX / DOCX | Format buku kerja dan dokumen pengolah kata yang digunakan pada paket ekspor. |
| Slot | Bidang pada template SPBY yang diisi dari draf dan hasil perhitungan sistem. |

### 1.3 Referensi dan gambaran dokumen

Keputusan kebutuhan dan perubahan rancangan dirujuk pada [Layanan paket SPJ](../../backend/app/services/spj_package.py), [Petikan PRD](references/prd.md#kebutuhan-fungsional), [Laporan evaluasi](../laporan-evaluasi.md), dan [Catatan KN-06](references/privasi-cloud.md). Bukti implementasi dan pengujian ditautkan ke berkas repositori pada Bagian 8. Ketika catatan rancangan berbeda, keputusan produk terakhir menjadi acuan.

Bagian 2 membahas konteks penggunaan. Bagian 3 dan 4 menetapkan kebutuhan. Bagian 5 dan 6 mendefinisikan antarmuka serta data. Bagian 7 memodelkan alur dan relasi. Bagian 8 menautkan kebutuhan ke bukti, Bagian 9 mencatat batasan, dan Lampiran A merangkum status.

## 2. Deskripsi Umum

**Perspektif produk.** Tensho ditujukan bagi Unit Layanan Keuangan FSTI ITK. Petugas menelusuri bukti dari beberapa berkas, memeriksa kembali angka, dan menyusun paket yang siap dicetak. Cakupan organisasi prototipe ialah satu unit. Peran domain PPK dan BPP muncul pada template. Konfirmasi dalam aplikasi dilakukan oleh petugas yang meninjau draf. [Rancangan FSTI](../rancangan-uts.md) · [Layanan paket SPJ](../../backend/app/services/spj_package.py)

| Aktor | Tanggung jawab |
| --- | --- |
| Petugas/Staf Keuangan | Masuk, unggah dan kelola bukti miliknya, lampirkan bukti pada percakapan, ajukan pertanyaan, tinjau dan revisi draf, tetapkan foto, konfirmasi, lalu unduh paket. |
| Admin | Kelola konfigurasi LLM melalui API yang dibatasi pada peran `admin`. |
| Sistem eksternal | API OpenAI-compatible menyediakan generasi. Layanan privat ONLYOFFICE Docs mengonversi dokumen Office untuk paket PDF. |

**Lingkungan operasi.** Lingkungan sasaran demonstrasi adalah PC lokal ITK tanpa GPU. Browser mengakses Remix 3 BFF, yang meneruskan permintaan ke FastAPI. SQLite, Chroma, Tesseract, dan embedding dapat berjalan lokal pada CPU. Docker Desktop dalam mode Linux containers merupakan salah satu cara terdokumentasi untuk menjalankan konverter ONLYOFFICE lokal. Operasi utama Tensho memakai dua proses. [Petikan PRD](references/prd.md#kebutuhan-nonfungsional) · [Panduan menjalankan Tensho](../../README.md)

**Asumsi dan ketergantungan.** Berkas sumber harus tersedia dan terbaca. Jalur OCR memerlukan binary sistem Tesseract melalui `pytesseract`. Chat dan usulan revisi memerlukan konfigurasi API OpenAI-compatible yang dapat dijangkau, sedangkan ekstraksi berbasis aturan dapat berjalan tanpa LLM. Pratinjau dan PDF final memerlukan konverter Office privat dan template kampus yang dikemas di backend. [extraction.py](../../backend/app/services/extraction.py) · [spj_revision.py](../../backend/app/services/spj_revision.py) · [spj_package.py](../../backend/app/services/spj_package.py)

## 3. Kebutuhan Fungsional

Angka pada `KF-xx` menggunakan nomor `FR-xx` yang sama dari PRD, dengan awalan Indonesia. Tanda `-` berarti sumber belum memberi ID tersendiri. Prioritas MoSCoW mengikuti PRD untuk baris bernomor dan mengikuti sifat wajib atau pembanding yang dinyatakan sumber untuk baris tambahan. **Selesai** berarti jalur implementasi didukung oleh kode. **Dalam pengerjaan** menandai cakupan yang baru terpenuhi sebagian. **Direncanakan** menandai kebutuhan yang belum terpenuhi atau pembanding yang masih pada tahap rencana.

| ID | Nama | Deskripsi | Aktor | Prioritas (MoSCoW) | Status | Sumber |
| --- | --- | --- | --- | --- | --- | --- |
| KF-01 | Unggah, chunking, dan indeks | Terima berkas pemilik yang lolos pemeriksaan server, termasuk magic bytes untuk format bersignatur. Simpan chunk dengan ukuran baku 1.000 karakter dan overlap 100. Simpan vektor dalam koleksi Chroma `file-{id}` dan bentuk indeks BM25 per lingkup saat diperlukan. | Petugas | Must | Selesai | [files.py](../../backend/app/services/files.py), [ingestion.py](../../backend/app/services/ingestion.py), [bm25_cache.py](../../backend/app/services/retrieval/bm25_cache.py) |
| KF-02 | Ekstraksi teks dan OCR | Gunakan text layer PDF yang memadai dan jalur Tesseract untuk citra serta PDF pindai yang memerlukan OCR. Catat metode ekstraksi pada berkas dan chunk. Laporkan `tesseract_not_found` bila binary tidak tersedia. | Petugas | Must | Selesai | [extraction.py](../../backend/app/services/extraction.py), [tesseract.py](../../backend/app/services/ocr/tesseract.py) |
| - | Praproses citra beresolusi rendah | Terapkan praproses khusus jika citra beresolusi rendah. Implementasi saat ini mencakup penyesuaian orientasi EXIF dan konversi RGB pada citra, serta rasterisasi pada jalur PDF OCR. Pemicu khusus berdasarkan resolusi belum ditemukan pada jalur OCR. | Petugas | Must | Direncanakan | [tesseract.py](../../backend/app/services/ocr/tesseract.py), [extraction.py](../../backend/app/services/extraction.py) |
| KF-03 | Hybrid retrieval | Gabungkan pemeringkatan BM25 dan dense retrieval dengan weighted RRF pada konstanta baku `c=60`. Gunakan urutan RRF sebagai urutan akhir. | Petugas | Must | Selesai | [query.py](../../backend/app/services/retrieval/query.py), [rrf.py](../../backend/app/services/retrieval/rrf.py), [config.py](../../backend/app/core/config.py) |
| KF-04 | Pembanding retrieval | Sediakan `vector_only` melalui API kueri untuk pembandingan evaluasi. Jalur chat produk memakai hybrid. | Peneliti | Must | Selesai | [query.py](../../backend/app/routers/query.py), [query.py](../../backend/app/services/retrieval/query.py) |
| KF-05 | Isolasi dan penelusuran Library | Tampilkan koleksi berkas milik pengguna melalui Library. Batasi retrieval chat pada anggota `knowledge_file` dari `knowledge_id` percakapan. | Petugas | Must | Selesai | [query.py](../../backend/app/services/retrieval/query.py), [files.py](../../backend/app/routers/files.py) |
| KF-06 | Lampirkan berkas | Tulis keanggotaan ketika petugas melampirkan bukti lewat chat atau Library. Sediakan knowledge internal bila percakapan memerlukannya. | Petugas | Must | Selesai | [knowledge.py](../../backend/app/routers/knowledge.py), [composer-knowledge-client.ts](../../app/utils/composer-knowledge-client.ts) |
| - | Hapus berkas | Hapus berkas milik petugas, chunk, keanggotaan, dan koleksi Chroma terkait secara eksplisit. Invalidasi cache BM25 dari lingkup terkait. | Petugas | Must | Selesai | [files.py](../../backend/app/services/files.py), [knowledge.py](../../backend/app/services/knowledge.py) |
| KF-07 | Rekam hasil ekstraksi | Simpan hasil ekstraksi dalam metadata berkas, termasuk nilai transaksi dan asal bukti. Rujukan chunk diisi jika tersedia. Sajikan hasil melalui API fields. | Petugas | Must | Selesai | [file.py](../../backend/app/models/file.py), [ingestion.py](../../backend/app/services/ingestion.py), [files.py](../../backend/app/routers/files.py) |
| KF-08 | Ekstraksi atribut transaksi | Gunakan teks/OCR dan aturan untuk membaca atribut nota dan baris transaksi. Petugas dapat memeriksa hasil dalam draf. | Petugas | Must | Selesai | [spj_fields.py](../../backend/app/services/spj_fields.py) |
| KF-09 | Hitung nominal | Hitung subtotal baris dari kuantitas dan harga satuan, lalu agregasikan baris terpilih melalui kode. Bentuk terbilang dari total hasil perhitungan. | Petugas | Must | Selesai | [spj.py](../../backend/app/routers/spj.py), [spj_fields.py](../../backend/app/services/spj_fields.py), [spj_package.py](../../backend/app/services/spj_package.py) |
| KF-10 | Cegah ekspor berkeyakinan rendah | Tolak konfirmasi dan ekspor dengan HTTP 422 jika keyakinan berada di bawah ambang konfigurasi. Draf tetap dapat ditinjau dan diperbaiki. | Petugas | Must | Selesai | [spj.py](../../backend/app/routers/spj.py) |
| KF-11 | Isi template SPBY | Isi template XLSX kampus dan DOCX dokumentasi dari isian draf. Bentuk worksheet per SPBY. | Petugas | Must | Selesai | [spj_package.py](../../backend/app/services/spj_package.py) |
| KF-12 | Tinjau dan konfirmasi | Izinkan petugas memeriksa isian dan bukti, menentukan peran serta urutan bukti, menetapkan foto, dan melihat PDF. Kaitkan konfirmasi dengan revisi dan pratinjau PDF yang benar. | Petugas | Must | Selesai | [spj.py](../../backend/app/routers/spj.py), [spj-review-panel.tsx](../../app/ui/spj-review-panel.tsx) |
| KF-13 | Ekspor paket SPJ | Setelah konfirmasi, sediakan PDF siap cetak serta ZIP berisi SPBY XLSX terisi, DOCX dokumentasi, dan bukti terpilih dalam bentuk asli. | Petugas | Must | Selesai | [spj.py](../../backend/app/routers/spj.py), [spj_package.py](../../backend/app/services/spj_package.py) |
| KF-14 | Ketersediaan layanan LLM | Tanggapi ketiadaan konfigurasi API pada chat dan usulan revisi dengan HTTP 503. Ekstraksi berbasis aturan tetap merupakan jalur tersendiri. | Petugas | Must | Selesai | [chat.py](../../backend/app/services/chat.py), [spj_revision.py](../../backend/app/services/spj_revision.py) |
| KF-15 | Chat SSE bersitasi | Alirkan jawaban melalui SSE dengan bukti terstruktur. Kirim identitas percakapan pada frame `sources`. Usulan revisi draf menyertakan rujukan bukti ketika perubahan berasal dari bukti. | Petugas | Must | Selesai | [chat.py](../../backend/app/routers/chat.py), [chat.py](../../backend/app/services/chat.py), [spj_revision.py](../../backend/app/services/spj_revision.py) |
| KF-16 | Login dan sesi | Autentikasi akun dan simpan JWT dalam cookie httpOnly melalui BFF. Terapkan sesi pada halaman yang memerlukan autentikasi. | Petugas, Admin | Must | Selesai | [auth.py](../../backend/app/routers/auth.py), [session.ts](../../app/middleware/session.ts) |
| KF-18 | Draf dan usulan revisi SPBY | Bentuk draf dari lampiran percakapan. Atas instruksi petugas, ambil bukti hybrid dan usulkan perubahan slot. Petugas dapat menerapkan usulan pada revisi yang sesuai, menolak, atau memberi instruksi baru. | Petugas | Should | Selesai | [spj.py](../../backend/app/routers/spj.py), [spj_revision.py](../../backend/app/services/spj_revision.py), [spj-revision-panel.tsx](../../app/ui/spj-revision-panel.tsx) |
| KF-23 | Konfigurasi API oleh admin | Sediakan pembacaan konfigurasi tersamarkan dan pembaruan pengaturan LLM melalui peran admin. | Admin | Must | Selesai | [admin.py](../../backend/app/routers/admin.py) |
| - | Pembanding OCR Azure DI | Evaluasi Azure AI Document Intelligence sebagai pembanding Tesseract untuk penelitian ekstraksi. | Peneliti | Could | Direncanakan | [Rencana pembandingan OCR](#rencana-pembandingan-ocr) |

### Rencana pembandingan OCR

SRS mengusulkan Azure AI Document Intelligence sebagai kandidat pembanding. Evaluasi pembanding ini masih direncanakan. Jalur OCR yang digunakan saat ini dapat diperiksa pada [implementasi Tesseract](../../backend/app/services/ocr/tesseract.py) dan [laporan evaluasi](../laporan-evaluasi.md).

## 4. Kebutuhan Non-Fungsional

Jejak penomoran yang tersedia memuat rujukan KN-06 terkait izin layanan cloud, dengan status validasi terbuka pada satu respons. Sumber yang ditemukan belum menetapkan pemetaan KN-03 atau KN-07. Tanda `-` dipakai untuk kebutuhan tanpa nomor terverifikasi. [Catatan KN-06](references/privasi-cloud.md)

| ID | Aspek | Kebutuhan dan kriteria pemeriksaan | Status | Sumber |
| --- | --- | --- | --- | --- |
| KN-06 | Privasi API | Batasi bukti dokumen yang dikirim ke API LLM pada cuplikan teks. Citra harus tetap di lingkungan lokal. Revisi draf menggunakan cuplikan teks dan konteks draf terstruktur. Jalur chat dapat mengirim citra nota yang disitasi melalui `image_url` base64. Ketentuan privasi menyeluruh belum terpenuhi dan izin cloud masih terbuka. | Direncanakan | [Catatan KN-06](references/privasi-cloud.md), [chat.py](../../backend/app/services/chat.py), [receipt_vision.py](../../backend/app/services/llm/receipt_vision.py), [spj_revision.py](../../backend/app/services/spj_revision.py) |
| - | Akses per peran | Batasi berkas dan draf sesuai pemilik. Batasi konfigurasi LLM pada admin dan samarkan API key pada respons. Simpan JWT browser melalui cookie httpOnly. | Selesai | [admin.py](../../backend/app/routers/admin.py), [files.py](../../backend/app/routers/files.py), [spj.py](../../backend/app/routers/spj.py) |
| - | Ketepatan nominal dan tanggal | Nominal final, terbilang, dan penanganan format tanggal harus ditetapkan secara deterministik melalui kode dengan isian yang ditinjau petugas. Persyaratan ketat melarang LLM menulis angka uang. Kode saat ini menghitung subtotal, total, dan terbilang, tetapi revisi LLM masih dapat mengusulkan harga satuan dan tanggal sebagai kandidat sebelum petugas menerapkan usulan. | Dalam pengerjaan | [spj_revision.py](../../backend/app/services/spj_revision.py), [spj_package.py](../../backend/app/services/spj_package.py), [spj.py](../../backend/app/routers/spj.py) |
| - | Kinerja | Gunakan kembali indeks BM25 dalam proses, batasi unggahan paralel composer sampai tiga, dan alirkan keluaran chat dengan SSE. Latensi di perangkat sasaran memerlukan pengukuran tersendiri. | Selesai | [bm25_cache.py](../../backend/app/services/retrieval/bm25_cache.py), [composer-attachments.ts](../../app/utils/composer-attachments.ts), [chat.py](../../backend/app/services/chat.py) |
| - | Keandalan | Gunakan SQLite WAL, `busy_timeout` yang dapat dikonfigurasi dengan nilai baku 8.000 ms, dan retry terbatas untuk lock. Lepaskan transaksi baca sebelum tahap embedding/Chroma yang mahal. | Selesai | [sqlite.py](../../backend/app/core/sqlite.py), [ingestion.py](../../backend/app/services/ingestion.py) |
| - | Kemudahan penggunaan | Sediakan alur tinjau, perbaiki, pratinjau, dan konfirmasi. Pertahankan identitas percakapan pada URL dan sediakan Library untuk menemukan serta melampirkan kembali bukti. | Selesai | [routes.ts](../../app/routes.ts), [spj-review-panel.tsx](../../app/ui/spj-review-panel.tsx) |
| - | Kemudahan pemeliharaan | Pisahkan Remix BFF dari FastAPI, tempatkan URL frontend di [routes.ts](../../app/routes.ts), dan batasi berkas frontend hingga 500 baris. Pemisahan lapisan terlihat pada kode. Pemeriksaan statis menemukan berkas frontend di atas batas tersebut, antara lain panel tinjauan SPJ. | Dalam pengerjaan | [Petikan PRD](references/prd.md#kebutuhan-nonfungsional), [routes.ts](../../app/routes.ts), [spj-review-panel.tsx](../../app/ui/spj-review-panel.tsx) |
| - | Portabilitas | Jalankan pada PC tanpa GPU dengan OCR dan embedding lokal berbasis CPU serta generasi melalui API. Sediakan konfigurasi layanan konversi Office lokal seperti panduan Docker Desktop. | Selesai | [Panduan menjalankan Tensho](../../README.md), [spj_package.py](../../backend/app/services/spj_package.py), [tesseract.py](../../backend/app/services/ocr/tesseract.py) |

## 5. Kebutuhan Antarmuka

### 5.1 Antarmuka pengguna

Petugas masuk melalui `/login`, memulai percakapan pada `/`, dan membuka percakapan tersimpan pada `/chat/:conversationId`. Library pada `/library` menyediakan pencarian berkas, unggah, pratinjau, unduh, dan hapus. Editor draf menyediakan tinjauan isian SPBY, penyusunan bukti, instruksi revisi, pratinjau PDF, konfirmasi, dan unduh paket. Operasi knowledge berjalan melalui API internal untuk lampiran percakapan. [routes.ts](../../app/routes.ts) · [router.ts](../../app/router.ts)

### 5.2 API backend dalam cakupan SRS

Path berikut mengikuti deklarasi FastAPI. Tanda kurung kurawal menunjukkan parameter path. Bentuk permintaan browser melalui BFF mengikuti [routes.ts](../../app/routes.ts).

| Metode | Path | Fungsi | Router |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | Registrasi akun. | [auth.py](../../backend/app/routers/auth.py) |
| POST | `/api/auth/login` | Validasi kredensial dan terbitkan token untuk BFF. | [auth.py](../../backend/app/routers/auth.py) |
| GET | `/api/auth/me` | Ambil identitas akun aktif. | [auth.py](../../backend/app/routers/auth.py) |
| POST | `/api/auth/logout` | Selesaikan permintaan logout. | [auth.py](../../backend/app/routers/auth.py) |
| POST | `/api/files` | Unggah berkas. | [files.py](../../backend/app/routers/files.py) |
| GET | `/api/files` | Daftar dan cari berkas pemilik. | [files.py](../../backend/app/routers/files.py) |
| GET | `/api/files/{file_id}` | Baca metadata berkas. | [files.py](../../backend/app/routers/files.py) |
| GET | `/api/files/{file_id}/status` | Baca status ingest. | [files.py](../../backend/app/routers/files.py) |
| GET | `/api/files/{file_id}/fields` | Ambil hasil ekstraksi terstruktur. | [files.py](../../backend/app/routers/files.py) |
| GET | `/api/files/{file_id}/content` | Baca konten berkas untuk pratinjau atau unduh. | [files.py](../../backend/app/routers/files.py) |
| POST | `/api/files/{file_id}/process` | Jalankan ulang pemrosesan berkas. | [files.py](../../backend/app/routers/files.py) |
| DELETE | `/api/files/{file_id}` | Hapus berkas dan data turunannya. | [files.py](../../backend/app/routers/files.py) |
| POST | `/api/knowledge` | Buat knowledge internal. | [knowledge.py](../../backend/app/routers/knowledge.py) |
| GET | `/api/knowledge/{knowledge_id}` | Baca rincian knowledge dan keanggotaan berkas. | [knowledge.py](../../backend/app/routers/knowledge.py) |
| POST | `/api/knowledge/{knowledge_id}/files` | Tambahkan keanggotaan berkas. | [knowledge.py](../../backend/app/routers/knowledge.py) |
| DELETE | `/api/knowledge/{knowledge_id}/files/{file_id}` | Lepaskan keanggotaan berkas. | [knowledge.py](../../backend/app/routers/knowledge.py) |
| GET | `/api/conversations` | Daftar riwayat percakapan pemilik. | [conversations.py](../../backend/app/routers/conversations.py) |
| GET, PATCH | `/api/conversations/{conversation_id}` | Baca ringkasan atau ubah judul. | [conversations.py](../../backend/app/routers/conversations.py) |
| GET | `/api/conversations/{conversation_id}/messages` | Baca pesan percakapan. | [conversations.py](../../backend/app/routers/conversations.py) |
| POST | `/api/query` | Jalankan retrieval menurut lingkup, termasuk pembanding evaluasi. | [query.py](../../backend/app/routers/query.py) |
| POST | `/api/chat/completions` | Jalankan chat, termasuk respons SSE. | [chat.py](../../backend/app/routers/chat.py) |
| POST | `/api/conversations/{conversation_id}/spj/draft` | Buat atau buka draf SPJ percakapan. | [spj.py](../../backend/app/routers/spj.py) |
| POST | `/api/knowledge/{knowledge_id}/spj/draft` | Jalur draf berbasis knowledge yang terdahulu. | [spj.py](../../backend/app/routers/spj.py) |
| GET, PATCH | `/api/spj/drafts/{draft_id}` | Baca atau simpan perubahan draf. | [spj.py](../../backend/app/routers/spj.py) |
| POST | `/api/spj/drafts/{draft_id}/suggest` | Ajukan instruksi revisi dan terima usulan. | [spj.py](../../backend/app/routers/spj.py) |
| POST | `/api/spj/drafts/{draft_id}/confirm` | Konfirmasi versi draf dan paketnya. | [spj.py](../../backend/app/routers/spj.py) |
| GET | `/api/spj/drafts/{draft_id}/export` | Pratinjau PDF atau unduh hasil ekspor sesuai format dan status. | [spj.py](../../backend/app/routers/spj.py) |
| GET, PUT | `/api/admin/llm-config` | Baca konfigurasi tersamarkan atau simpan konfigurasi LLM oleh admin. | [admin.py](../../backend/app/routers/admin.py) |

### 5.3 Antarmuka perangkat lunak

| Komponen | Pertukaran data |
| --- | --- |
| OpenAI-compatible melalui `httpx` | Menerima prompt chat atau revisi beserta konteks. Chat tertentu memiliki jalur transkripsi citra nota sebagaimana dicatat pada KN-06. |
| Tesseract melalui `pytesseract` | Menerima citra lokal dan mengembalikan teks serta data keyakinan OCR. |
| Chroma dan BM25 | Chroma menyimpan dense vectors per berkas. BM25 menggunakan teks chunk dari SQLite dan cache indeks per lingkup. |
| ONLYOFFICE Docs privat | Menerima dokumen Office melalui antarmuka konversi untuk menghasilkan PDF. Backend menyusun PDF gabungan dan ZIP. |

[tensho.py](../../backend/app/tensho.py) · [spj_package.py](../../backend/app/services/spj_package.py) · [receipt_vision.py](../../backend/app/services/llm/receipt_vision.py)

## 6. Kebutuhan Data

| Entitas | Atribut utama | Model atau sumber |
| --- | --- | --- |
| `user` | `id`, `name`, `email`, `role` | [user.py](../../backend/app/models/user.py) |
| `auth` | `id` sebagai PK/FK pengguna, `email`, `password` berupa hash, `active` | [auth.py](../../backend/app/models/auth.py) |
| `file` | `id`, `user_id`, `filename`, `path`, `hash`, `status`, `extraction_method`, `ocr_confidence`, `meta`, `data` | [file.py](../../backend/app/models/file.py) |
| `document_chunk` | `id`, `file_id`, `chunk_index`, `text`, `chroma_collection`, `chroma_id`, `extraction_method`, `meta` | [document_chunk.py](../../backend/app/models/document_chunk.py) |
| `knowledge` | `id`, `user_id`, `name`, `description`, `meta` | [knowledge.py](../../backend/app/models/knowledge.py) |
| `knowledge_file` | `id`, `knowledge_id`, `file_id`; pasangan knowledge dan file unik | [knowledge.py](../../backend/app/models/knowledge.py) |
| `conversation` | `id`, `user_id`, `knowledge_id` opsional, `title`, `llm_model` | [conversation.py](../../backend/app/models/conversation.py) |
| `message` | `id`, `conversation_id`, `role`, `content`, `sources`, `attachments` | [message.py](../../backend/app/models/message.py) |
| `spj_draft` | `id`, `user_id`, `knowledge_id`, `conversation_id` opsional dan unik, `fields` JSON, `confirmed` | [spj_draft.py](../../backend/app/models/spj_draft.py) |
| Slot SPBY dalam `spj_draft.fields` | `date`, `payee`, `purpose`, `recipient_nip`, `mak`, `lines`, dan `additional_spby` bila ada. Total dan terbilang dibentuk saat penyusunan keluaran. | [spj_draft.py](../../backend/app/models/spj_draft.py), [spj_package.py](../../backend/app/services/spj_package.py) |

**Data acuan.** Bahan rujukan internal mencakup hasil pindai SPJ dalam PDF, kuitansi, foto toko dan barang, lembar SPBY kosong dan terisi dalam XLSX, serta contoh dokumentasi dalam DOCX. Korpus uji publik terdiri dari delapan berkas PDF atau PNG, masing-masing satu halaman atau satu gambar. Pengenal template yang dapat diperiksa dari kode adalah nama berkas yang dibaca oleh layanan pembentuk paket. [Deskripsi korpus sintetis](../set-uji/korpus/README.md) · [spj_package.py](../../backend/app/services/spj_package.py)

## 7. Model Sistem

### 7.1 Diagram use case

Relasi UML dimodelkan dengan sintaks flowchart Mermaid. Perintah ulang merupakan pilihan petugas setelah menolak usulan atau draf hasil tinjauan. Cabang praproses khusus berdasarkan resolusi menunjukkan kebutuhan yang direncanakan.

~~~mermaid
flowchart LR
    Staff["Petugas / Staf Keuangan"]
    Admin["Admin"]
    subgraph Tensho["Tensho"]
        Login(["Masuk"])
        Upload(["Unggah berkas"])
        Prep(["Praproses citra"])
        Library(["Kelola berkas di Library"])
        Chat(["Chat bersitasi"])
        Suggest(["Usulkan isian slot"])
        Search(["Cari bukti (hybrid)"])
        Review(["Tinjau draf"])
        Retry(["Perintah ulang"])
        Confirm(["Konfirmasi paket"])
        Download(["Unduh paket SPJ"])
        Config(["Atur konfigurasi LLM"])
    end
    Staff --- Login
    Staff --- Upload
    Staff --- Library
    Staff --- Chat
    Staff --- Suggest
    Staff --- Review
    Staff --- Confirm
    Staff --- Download
    Admin --- Login
    Admin --- Config
    Suggest -.->|«include»| Search
    Prep -.->|«extend» jika resolusi rendah| Upload
    Retry -.->|«extend» jika draf atau usulan ditolak| Review
~~~

### 7.2 Diagram aktivitas

~~~mermaid
flowchart TD
    Start([Mulai]) --> Upload[Unggah bukti]
    Upload --> Valid{Format dan konten valid?}
    Valid -->|Tidak| Fix[Perbaiki berkas]
    Fix --> Upload
    Valid -->|Ya| Extract[Ekstrak text layer atau lakukan OCR]
    Extract --> Ready{Bukti siap?}
    Ready -->|Tidak| Fix
    Ready -->|Ya| Index[Simpan chunk dan vektor, siapkan data BM25]
    Index --> Attach[Lampirkan bukti ke percakapan]
    Attach --> Draft[Buat dan tinjau draf SPBY]
    Draft --> Accepted{Isian diterima?}
    Accepted -->|Tidak| Revise[Edit isian atau beri instruksi revisi]
    Revise --> Draft
    Accepted -->|Ya| Select[Pilih transaksi, foto dan urutan lampiran]
    Select --> Check{Syarat pratinjau terpenuhi?}
    Check -->|Tidak| Draft
    Check -->|Ya| Preview[Pratinjau PDF paket]
    Preview --> Confirm{Petugas mengonfirmasi?}
    Confirm -->|Belum| Draft
    Confirm -->|Ya| Freeze[Simpan PDF dan ZIP dari revisi yang dikonfirmasi]
    Freeze --> End([Unduh paket dengan SPBY XLSX di dalam ZIP])
~~~

### 7.3 Diagram sekuens usulan slot SPBY

~~~mermaid
sequenceDiagram
    actor P as Petugas
    participant B as Remix BFF
    participant F as FastAPI SPJ
    participant R as Hybrid retrieval
    participant L as API OpenAI-compatible
    P->>B: Kirim instruksi revisi draf
    B->>F: POST suggest
    F->>R: Cari potongan bukti dalam knowledge percakapan
    R-->>F: Bukti menurut weighted RRF
    F->>L: Kirim instruksi, konteks draf, dan cuplikan teks bukti
    L-->>F: Usulan nilai dan rujukan
    Note over F,L: Peran LLM berakhir pada usulan. Harga satuan atau tanggal dapat muncul sebagai kandidat.
    F-->>B: Perubahan tervalidasi, rujukan, dan revisi draf
    B-->>P: Tampilkan usulan untuk ditinjau
    alt Petugas menerapkan
        P->>B: Terapkan usulan
        B->>F: PATCH draft dengan revisi yang ditinjau
        F->>F: Periksa revisi, hitung subtotal dan total dengan kode
        F-->>B: Draf dengan nilai hitung ulang
        P->>B: Minta pratinjau PDF
        B->>F: GET export untuk pratinjau
        F->>F: Bentuk total dan terbilang dari transaksi terpilih
        F-->>B: PDF untuk ditinjau
        B-->>P: Tampilkan pratinjau
    else Petugas menolak
        P->>B: Buang usulan atau kirim instruksi baru
    end
~~~

### 7.4 ERD model inti

~~~mermaid
erDiagram
    USER ||--o| AUTH : memiliki
    USER ||--o{ FILE : memiliki
    USER ||--o{ KNOWLEDGE : memiliki
    USER ||--o{ CONVERSATION : memiliki
    USER ||--o{ SPJ_DRAFT : memiliki
    FILE ||--o{ DOCUMENT_CHUNK : menghasilkan
    FILE ||--o{ KNOWLEDGE_FILE : ditautkan
    KNOWLEDGE ||--o{ KNOWLEDGE_FILE : mencakup
    KNOWLEDGE o|--o{ CONVERSATION : melingkupi
    KNOWLEDGE ||--o{ SPJ_DRAFT : mendasari
    CONVERSATION ||--o{ MESSAGE : menyimpan
    CONVERSATION o|--o| SPJ_DRAFT : mendasari

    USER {
        string id PK
        string email
        string role
    }
    AUTH {
        string id PK, FK
        string password
        boolean active
    }
    FILE {
        string id PK
        string user_id FK
        string filename
        string status
        string extraction_method
        json data
    }
    DOCUMENT_CHUNK {
        string id PK
        string file_id FK
        int chunk_index
        text text
        string chroma_collection
    }
    KNOWLEDGE {
        string id PK
        string user_id FK
        string name
    }
    KNOWLEDGE_FILE {
        string id PK
        string knowledge_id FK
        string file_id FK
    }
    CONVERSATION {
        string id PK
        string user_id FK
        string knowledge_id FK
    }
    MESSAGE {
        string id PK
        string conversation_id FK
        text content
        json sources
    }
    SPJ_DRAFT {
        string id PK
        string user_id FK
        string knowledge_id FK
        string conversation_id FK
        json fields
        boolean confirmed
    }
~~~

## 8. Matriks Ketertelusuran

Kolom uji merujuk pada file uji yang relevan di repositori. Tanda `-` berarti uji khusus belum teridentifikasi. Rujukan ke uji mencatat keberadaan bukti dan cakupan yang dinyatakan, tanpa menyatakan hasil eksekusi baru.

| Kebutuhan | Dokumen | Bukti kode | Uji yang relevan |
| --- | --- | --- | --- |
| KF-01 | [Petikan PRD](references/prd.md#kebutuhan-fungsional) | [files.py](../../backend/app/services/files.py), [ingestion.py](../../backend/app/services/ingestion.py), [chunking.py](../../backend/app/services/chunking.py), [chroma_store.py](../../backend/app/services/chroma_store.py), [bm25_cache.py](../../backend/app/services/retrieval/bm25_cache.py) | [controller.test.ts](../../app/actions/files/controller.test.ts) (unggah BFF dan penerusan galat signature dari backend) |
| KF-02 | [Petikan PRD](references/prd.md#kebutuhan-fungsional) | [extraction.py](../../backend/app/services/extraction.py), [tesseract.py](../../backend/app/services/ocr/tesseract.py) | [test_tesseract_missing.py](../../backend/tests/test_tesseract_missing.py), [test_receipt_ocr.py](../../backend/tests/test_receipt_ocr.py) |
| Praproses citra beresolusi rendah | [Bagian 3](#3-kebutuhan-fungsional) | [tesseract.py](../../backend/app/services/ocr/tesseract.py) (pemeriksaan cakupan yang ada) | - |
| KF-03 | [Petikan PRD](references/prd.md#kebutuhan-fungsional) | [query.py](../../backend/app/services/retrieval/query.py), [rrf.py](../../backend/app/services/retrieval/rrf.py), [config.py](../../backend/app/core/config.py) | - |
| KF-04 | [Petikan PRD](references/prd.md#kebutuhan-fungsional) | [query.py](../../backend/app/routers/query.py), [query.py](../../backend/app/services/retrieval/query.py) | - |
| KF-05 | [Dokumentasi retrieval](../RAG.md) | [query.py](../../backend/app/services/retrieval/query.py), [files.py](../../backend/app/routers/files.py), [routes.ts](../../app/routes.ts) | [test_retrieval_kb_isolation.py](../../backend/tests/test_retrieval_kb_isolation.py), [test_files_list.py](../../backend/tests/test_files_list.py) |
| KF-06 | [Dokumentasi retrieval](../RAG.md) | [knowledge.py](../../backend/app/routers/knowledge.py), [composer-knowledge-client.ts](../../app/utils/composer-knowledge-client.ts) | [attach-isolation.test.ts](../../app/actions/library/attach-isolation.test.ts) |
| Hapus berkas | [Dokumentasi retrieval](../RAG.md) | [files.py](../../backend/app/services/files.py), [knowledge.py](../../backend/app/services/knowledge.py) | [controller.test.ts](../../app/actions/files/controller.test.ts) (BFF) |
| KF-07 | [Petikan PRD](references/prd.md#kebutuhan-fungsional) | [file.py](../../backend/app/models/file.py), [ingestion.py](../../backend/app/services/ingestion.py), [files.py](../../backend/app/routers/files.py) | [test_files_fields.py](../../backend/tests/test_files_fields.py) |
| KF-08 | [Petikan PRD](references/prd.md#kebutuhan-fungsional) | [spj_fields.py](../../backend/app/services/spj_fields.py) | [test_spj_fields.py](../../backend/tests/test_spj_fields.py) |
| KF-09 | [Petikan PRD](references/prd.md#kebutuhan-fungsional) | [spj.py](../../backend/app/routers/spj.py), [spj_fields.py](../../backend/app/services/spj_fields.py), [spj_package.py](../../backend/app/services/spj_package.py) | [test_spj_draft.py](../../backend/tests/test_spj_draft.py) |
| KF-10 | [Petikan PRD](references/prd.md#kebutuhan-fungsional) | [spj.py](../../backend/app/routers/spj.py) | [test_spj_draft.py](../../backend/tests/test_spj_draft.py) |
| KF-11 | [Layanan paket SPJ](../../backend/app/services/spj_package.py) | [spj_package.py](../../backend/app/services/spj_package.py) | [test_spj_draft.py](../../backend/tests/test_spj_draft.py) |
| KF-12 | [Layanan paket SPJ](../../backend/app/services/spj_package.py) | [spj.py](../../backend/app/routers/spj.py), [spj-review-panel.tsx](../../app/ui/spj-review-panel.tsx) | [test_spj_draft.py](../../backend/tests/test_spj_draft.py), [spj-review-panel.test.tsx](../../app/ui/spj-review-panel.test.tsx) |
| KF-13 | [Layanan paket SPJ](../../backend/app/services/spj_package.py) | [spj.py](../../backend/app/routers/spj.py), [spj_package.py](../../backend/app/services/spj_package.py) | [test_spj_draft.py](../../backend/tests/test_spj_draft.py) (konverter disimulasikan pada uji paket) |
| KF-14 | [Petikan PRD](references/prd.md#kebutuhan-fungsional) | [chat.py](../../backend/app/services/chat.py), [spj_revision.py](../../backend/app/services/spj_revision.py) | [controller.test.ts](../../app/actions/knowledge/chat-stream/controller.test.ts) (penerusan HTTP 503 pada BFF) |
| KF-15 | [Petikan PRD](references/prd.md#kebutuhan-fungsional) | [chat.py](../../backend/app/routers/chat.py), [chat.py](../../backend/app/services/chat.py), [spj_revision.py](../../backend/app/services/spj_revision.py) | [controller.test.ts](../../app/actions/knowledge/chat-stream/controller.test.ts), [chat-stream-client.test.ts](../../app/utils/chat-stream-client.test.ts), [test_spj_draft.py](../../backend/tests/test_spj_draft.py) |
| KF-16 | [Petikan PRD](references/prd.md#kebutuhan-fungsional) | [auth.py](../../backend/app/routers/auth.py), [session.ts](../../app/middleware/session.ts) | [controller.test.ts](../../app/actions/login/controller.test.ts) |
| KF-18 | [Layanan paket SPJ](../../backend/app/services/spj_package.py) | [spj.py](../../backend/app/routers/spj.py), [spj_revision.py](../../backend/app/services/spj_revision.py), [spj-revision-panel.tsx](../../app/ui/spj-revision-panel.tsx) | [test_spj_draft.py](../../backend/tests/test_spj_draft.py), [spj-review-panel.test.tsx](../../app/ui/spj-review-panel.test.tsx) |
| KF-23 | [Petikan PRD](references/prd.md#kebutuhan-fungsional) | [admin.py](../../backend/app/routers/admin.py) | [test_account_surfaces_phase_a.py](../../backend/tests/test_account_surfaces_phase_a.py) |
| Pembanding OCR Azure DI | [Rencana pembandingan OCR](#rencana-pembandingan-ocr) | - | - |
| KN-06 | [Catatan KN-06](references/privasi-cloud.md) | [chat.py](../../backend/app/services/chat.py), [receipt_vision.py](../../backend/app/services/llm/receipt_vision.py), [spj_revision.py](../../backend/app/services/spj_revision.py) | [test_receipt_vision.py](../../backend/tests/test_receipt_vision.py) (membuktikan jalur citra yang ada) |
| Akses per peran | [Petikan PRD](references/prd.md#kebutuhan-fungsional) | [admin.py](../../backend/app/routers/admin.py), [files.py](../../backend/app/routers/files.py), [spj.py](../../backend/app/routers/spj.py), [session.ts](../../app/middleware/session.ts) | [test_account_surfaces_phase_a.py](../../backend/tests/test_account_surfaces_phase_a.py), [test_spj_draft.py](../../backend/tests/test_spj_draft.py) |
| Ketepatan nominal dan tanggal | [Layanan paket SPJ](../../backend/app/services/spj_package.py) | [spj_revision.py](../../backend/app/services/spj_revision.py), [spj_package.py](../../backend/app/services/spj_package.py), [spj.py](../../backend/app/routers/spj.py) | [test_spj_draft.py](../../backend/tests/test_spj_draft.py) (aritmetika dan usulan) |
| Kinerja | [Petikan PRD](references/prd.md#kebutuhan-nonfungsional) | [bm25_cache.py](../../backend/app/services/retrieval/bm25_cache.py), [composer-attachments.ts](../../app/utils/composer-attachments.ts), [chat.py](../../backend/app/services/chat.py) | - |
| Keandalan | [Petikan PRD](references/prd.md#kebutuhan-nonfungsional) | [sqlite.py](../../backend/app/core/sqlite.py), [ingestion.py](../../backend/app/services/ingestion.py) | - |
| Kemudahan penggunaan | [Layanan paket SPJ](../../backend/app/services/spj_package.py), [Dokumentasi retrieval](../RAG.md) | [routes.ts](../../app/routes.ts), [spj-review-panel.tsx](../../app/ui/spj-review-panel.tsx) | [spj-review-panel.test.tsx](../../app/ui/spj-review-panel.test.tsx), [controller.test.ts](../../app/actions/library/controller.test.ts) |
| Kemudahan pemeliharaan | [Petikan PRD](references/prd.md#kebutuhan-nonfungsional) | [routes.ts](../../app/routes.ts), [tensho.py](../../backend/app/tensho.py), [spj-review-panel.tsx](../../app/ui/spj-review-panel.tsx) | - |
| Portabilitas | [Panduan menjalankan Tensho](../../README.md) | [spj_package.py](../../backend/app/services/spj_package.py), [tesseract.py](../../backend/app/services/ocr/tesseract.py) | - |

## 9. Batasan Sistem

| Batasan | Alasan |
| --- | --- |
| Prototipe berfokus pada SPJ di satu unit administrasi. | Cakupan sempro mengikuti pekerjaan Unit Layanan Keuangan FSTI ITK dan skenario demonstrasi lokal. |
| Retrieval mengikuti lampiran percakapan. | Keanggotaan eksplisit menjaga relevansi dan isolasi bukti. |
| Tesseract menjadi OCR dasar dan generasi bergantung pada API OpenAI-compatible. | OCR dapat berjalan lokal dan perangkat demonstrasi dapat beroperasi tanpa GPU. |
| `vector_only` disediakan untuk evaluasi dan weighted RRF menentukan urutan hybrid. | Kedua metode dapat dibandingkan dengan Recall@k pada korpus, kueri, dan nilai k yang sama. |
| BM25 memakai cache dalam satu proses dan dibangun kembali ketika diperlukan. | Indeks dapat digunakan ulang selama proses hidup, sesuai arsitektur prototipe. |
| Paket memakai template Office kampus dan konverter privat. | Struktur keluaran mengikuti contoh SPBY dan dokumentasi kampus. |
| Petugas mengonfirmasi paket setelah memeriksa draf. Penandatanganan berlangsung setelah pencetakan. | Verifikasi bukti dan pengesahan administratif tetap dalam alur petugas. |
| Docker Desktop dapat dipakai untuk konverter Office lokal. Docker Compose berada di luar cakupan v1. | Tensho berjalan dengan dua proses aplikasi dan satu layanan konversi yang dapat dikonfigurasi terpisah. |
| Kinerja lapangan dan mutu ekstraksi memerlukan pengujian pada data berlabel. | Koleksi contoh mendukung rancangan masukan dan format, sedangkan evaluasi penelitian memerlukan bukti ukur. |

[Petikan PRD](references/prd.md#kebutuhan-nonfungsional) · [Layanan paket SPJ](../../backend/app/services/spj_package.py) · [Laporan evaluasi](../laporan-evaluasi.md) · [Panduan menjalankan Tensho](../../README.md)

## Lampiran A. Status Implementasi Saat Ini

| Kebutuhan | Status | Jalur bukti utama |
| --- | --- | --- |
| KF-01, KF-02 | Selesai | [ingestion.py](../../backend/app/services/ingestion.py), [extraction.py](../../backend/app/services/extraction.py) |
| KF-03, KF-04 | Selesai | [query.py](../../backend/app/services/retrieval/query.py), [query.py](../../backend/app/routers/query.py) |
| KF-05, KF-06 | Selesai | [routes.ts](../../app/routes.ts), [knowledge.py](../../backend/app/routers/knowledge.py), [query.py](../../backend/app/services/retrieval/query.py) |
| Hapus berkas | Selesai | [files.py](../../backend/app/services/files.py) |
| KF-07, KF-08 | Selesai | [files.py](../../backend/app/routers/files.py), [spj_fields.py](../../backend/app/services/spj_fields.py) |
| KF-09, KF-10 | Selesai | [spj.py](../../backend/app/routers/spj.py), [spj_package.py](../../backend/app/services/spj_package.py) |
| KF-11, KF-12, KF-13 | Selesai | [spj_package.py](../../backend/app/services/spj_package.py), [spj.py](../../backend/app/routers/spj.py), [spj-review-panel.tsx](../../app/ui/spj-review-panel.tsx) |
| KF-14, KF-15 | Selesai | [chat.py](../../backend/app/services/chat.py), [spj_revision.py](../../backend/app/services/spj_revision.py) |
| KF-16 | Selesai | [auth.py](../../backend/app/routers/auth.py), [session.ts](../../app/middleware/session.ts) |
| KF-18 | Selesai | [spj_revision.py](../../backend/app/services/spj_revision.py), [spj-revision-panel.tsx](../../app/ui/spj-revision-panel.tsx) |
| KF-23 | Selesai | [admin.py](../../backend/app/routers/admin.py) |
| Manajemen pengguna oleh admin | Selesai | [API admin](../../backend/tests/test_admin_users.py), [Panel pengguna](../../app/ui/admin-users-panel.tsx) |
| Praproses citra beresolusi rendah | Direncanakan | [tesseract.py](../../backend/app/services/ocr/tesseract.py) (cakupan saat ini) |
| Pembanding OCR Azure DI | Direncanakan | [Rencana pembandingan OCR](#rencana-pembandingan-ocr) |
| KN-06 | Direncanakan | [Catatan KN-06](references/privasi-cloud.md), [receipt_vision.py](../../backend/app/services/llm/receipt_vision.py) |
| Akses per peran | Selesai | [admin.py](../../backend/app/routers/admin.py), [spj.py](../../backend/app/routers/spj.py) |
| Ketepatan nominal dan tanggal | Dalam pengerjaan | [spj_revision.py](../../backend/app/services/spj_revision.py), [spj_package.py](../../backend/app/services/spj_package.py) |
| Kinerja | Selesai | [bm25_cache.py](../../backend/app/services/retrieval/bm25_cache.py), [composer-attachments.ts](../../app/utils/composer-attachments.ts) |
| Keandalan | Selesai | [sqlite.py](../../backend/app/core/sqlite.py), [ingestion.py](../../backend/app/services/ingestion.py) |
| Kemudahan penggunaan | Selesai | [routes.ts](../../app/routes.ts), [spj-review-panel.tsx](../../app/ui/spj-review-panel.tsx) |
| Kemudahan pemeliharaan | Dalam pengerjaan | [routes.ts](../../app/routes.ts), [tensho.py](../../backend/app/tensho.py), [spj-review-panel.tsx](../../app/ui/spj-review-panel.tsx) |
| Portabilitas | Selesai | [README.md](../../README.md), [spj_package.py](../../backend/app/services/spj_package.py) |

### A.1 Rekonsiliasi sumber

| Perbedaan | Keputusan dalam SRS |
| --- | --- |
| [Petikan PRD](references/prd.md#kebutuhan-fungsional) FR-11 menyebut Markdown/HTML dengan slot-map. Implementasi memakai format Office. | Paket percakapan mengikuti template XLSX/DOCX, PDF, dan ZIP. Draf HTML berbasis knowledge dilacak sebagai jalur lama. |
| [Petikan PRD](references/prd.md#kebutuhan-fungsional) FR-12 menuliskan POST untuk ekspor. FastAPI memakai POST untuk konfirmasi dan GET untuk ekspor. | Tabel antarmuka mengikuti router aktual. |
| [Petikan PRD](references/prd.md#kebutuhan-nonfungsional) dan [cache BM25](../../backend/app/services/retrieval/bm25_cache.py) menjelaskan penyimpanan indeks dalam memori. | Indeks dibangun kembali setelah restart. |
| Implementasi menyertakan skor cosine pada hasil retrieval. | Urutan akhir mengikuti weighted RRF. Cosine tersedia sebagai skor diagnostik. |
| Panduan operasional dan keputusan produk menetapkan peran Docker serta model generasi. | Lingkungan memakai dua proses dengan generasi cloud, serta Docker opsional untuk konverter lokal. |
| Akses berkas di Library dan akses bukti dalam chat memiliki lingkup berbeda. | Penelusuran Library bersifat milik akun. Lingkup retrieval mengikuti keanggotaan berkas percakapan. |

### A.2 Batas verifikasi

Penilaian status didasarkan pada sumber dan implementasi yang dapat diperiksa. Status tersebut tidak menyatakan hasil pengukuran pada PC ITK atau hasil uji penerimaan petugas.
