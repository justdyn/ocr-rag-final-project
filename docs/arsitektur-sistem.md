# Arsitektur sistem Tensho

```mermaid
flowchart LR
    B[Browser] -->|HTTP dan cookie sesi| F[Remix 3 BFF]
    F -->|HTTP dan Bearer JWT| A[FastAPI]
    A --> D[(SQLite)]
    A --> C[(Chroma)]
    A --> T[Tesseract]
    A --> M[LLM cloud kompatibel OpenAI]
    A -->|SSE| F
    F -->|SSE via fetch| B
```

| Komponen | Tanggung jawab |
|---|---|
| Remix 3, Node 24 | Merender UI, menangani sesi, memetakan URL, meneruskan permintaan dan SSE. |
| FastAPI, Python 3.12.9 | Memvalidasi pengguna dan akses, mengelola dokumen dan percakapan, menjalankan OCR/RAG serta memanggil model melalui HTTPX. |
| SQLite | Menyimpan akun, percakapan, pesan, metadata file, relasi keanggotaan dan teks chunk. WAL, `busy_timeout` dan retry terbatas menangani kontensi. |
| Chroma dan BM25 | Menyediakan kandidat dense dan leksikal. SQLite tetap menyimpan teks untuk pembangunan indeks BM25. |
| Tesseract | Menjalankan OCR saat text layer tidak memadai atau input berupa gambar. |
| LLM cloud | Menyusun jawaban dari pesan dan konteks yang dikirim backend. |

## Identitas, data dan kegagalan

- Browser menerima JWT dalam cookie httpOnly dari BFF. FastAPI memvalidasi identitas dan memeriksa kepemilikan objek. [Roles](roles.md)
- Percakapan baru berawal dari `/`. Saat SSE mengirim `conversation_id`, browser mengganti URL ke `/chat/:conversationId`. Setelah reload, URL itu menentukan thread.
- Percakapan merujuk ke `knowledge_id` yang nullable. Relasi `knowledge_file` menentukan file kandidat retrieval, sementara sidebar mengambil riwayat seluruh percakapan milik akun.
- File yang dihapus harus dibersihkan dari chunk, keanggotaan, Chroma dan cache BM25. Transaksi baca SQLite tidak dipertahankan saat memanggil embedding atau Chroma.
- Memory opsional mengikuti `USER_MEMORY_ENABLED`, default mati. Saat aktif, backend dapat menyuntikkan memori pengguna sebagai pesan sistem terpisah. Memori tidak muncul sebagai sitasi dokumen.

Sumber [route Remix](../app/routes.ts), [router Remix](../app/router.ts), [handoff proyek](../.docs/knowledge/project-handoff-context.md), [PRD](../.docs/prd/prd.md).
