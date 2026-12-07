# Retrieval-Augmented Generation (RAG)

Tensho mengambil potongan dokumen yang relevan sebelum model menyusun jawaban. Alur ini membantu pengguna melacak klaim ke dokumen SPJ yang mereka lampirkan.

```mermaid
flowchart LR
    U[PDF atau gambar] --> E[Ekstraksi teks atau OCR]
    E --> C[Chunk dengan metadata]
    C --> B[BM25 dari teks chunk]
    C --> V[Embedding di Chroma]
    Q[Pertanyaan dan scope chat] --> B
    Q --> V
    B --> R[Weighted RRF]
    V --> R
    R --> P[Konteks sumber untuk LLM]
    P --> S[Jawaban dan sitasi melalui SSE]
```

## Ingest dan indeks

1. Backend memeriksa magic bytes unggahan dan mengambil text layer jika tersedia. Gambar dan scan yang membutuhkan OCR memakai Tesseract.
2. Teks dibagi memakai ukuran 1000 dan overlap 100. Metadata `extraction_method` mencatat `text_layer` atau `ocr:tesseract`.
3. SQLite menyimpan metadata dan teks chunk. Embedding disimpan per file dalam koleksi Chroma `file-{id}`. BM25 memperoleh kandidat dari teks chunk yang berada dalam scope chat.

## Retrieval dan jawaban

Scope berasal dari `knowledge_id` percakapan dan keanggotaan `knowledge_file`. Berkas di Library ikut retrieval setelah dilampirkan ke chat tersebut. BM25 menangkap kecocokan istilah seperti nomor SPJ. Dense retrieval menangkap parafrasa yang memakai kata berbeda. Weighted RRF menghitung `Σ wᵢ / (60 + rankᵢ)` dari daftar yang memuat kandidat, dengan rank mulai dari 1. Skor fusion menentukan urutan akhir. `rerank_score` cosine tersedia sebagai diagnostik. `vector_only` dapat dipakai sebagai baseline eksperimen.

Backend memberi model konteks berlabel sumber dan mengalirkan jawaban melalui BFF. Frame `sources` membawa sumber dan `conversation_id`. Pengguna dapat membuka sitasi untuk memeriksa dokumen. Jika bukti tidak cukup, hasil yang diharapkan adalah menyatakan keterbatasan dan meminta sumber tambahan. Uji perilaku ini dengan kasus tanpa jawaban.

## Batasan dan evaluasi

OCR dapat melewatkan angka atau salah membaca tabel. Peringkat yang tinggi menunjukkan relevansi kandidat, sedangkan kecocokan klaim harus diperiksa terhadap dokumen. Perbandingan hybrid dengan `vector_only` memakai pertanyaan, corpus dan nilai k yang sama. Ukur recall@k, ketepatan sitasi dan penolakan saat sumber tidak cukup. Lihat [laporan evaluasi](laporan-evaluasi.md).

## Minggu 7 — Pertanyaan lintas dokumen

| Pertanyaan | Bukti yang diperlukan | Mengapa tiga chunk bisa kurang |
|---|---|---|
| Berapa selisih pengeluaran SPJ-014 dan SPJ-015? | A halaman 1 mencatat Rp175.000. B halaman 1 mencatat Rp125.000. Kode menghitung selisih Rp50.000. | Nomor SPJ-014 bisa membuat beberapa potongan A masuk tiga besar. Jika B tidak terambil, salah satu operand hilang. |
| Nomor SPJ pada bukti perjalanan dinas itu apa, dan apa lampiran yang masih kurang pada checklist? | A halaman 1 memberi SPJ-014. F halaman 1 menunjukkan daftar hadir masih kurang. | Istilah perjalanan dinas dan checklist menjelaskan dua kebutuhan berbeda. Ranking dari satu query dapat mendahulukan salah satu kebutuhan. |

Pilihan pertama adalah menaikkan k untuk memberi ruang bagi sumber kedua. Biayanya konteks dan latensi generasi yang lebih besar, serta lebih banyak potongan yang perlu disaring. Pilihan kedua adalah melakukan retrieval terpisah per subpertanyaan dalam scope yang sama, lalu menggabungkan potongan relevan. Biayanya panggilan embedding atau retrieval tambahan serta aturan deduplikasi. Untuk kasus yang menyebut dua ID, cakupan tiap ID bisa diperiksa sebelum jawaban disusun. Bila salah satu sumber belum ditemukan, sebutkan operand atau fakta yang masih kurang. Dua pertanyaan ini adalah rancangan evaluasi dari [korpus latihan](set-uji/korpus/README.md).

Sumber [ekstraksi](../backend/app/services/extraction.py), [retrieval](../backend/app/services/retrieval/query.py), [RRF](../backend/app/services/retrieval/rrf.py), [handoff](../.docs/knowledge/project-handoff-context.md), [modul Minggu 7–9](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/04-modul-minggu-07-09-uts.md).
