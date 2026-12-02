<p align="center">
  <img src="public/tensho.png" alt="Tensho" width="400" />
</p>



---

Aplikasi **OCR-RAG** (Remix 3 BFF + FastAPI) untuk membantu staf administrasi kampus menelusuri PDF dan gambar SPJ serta memeriksa sumber jawaban melalui sitasi. Pipeline menggabungkan ekstraksi teks PDF / fallback OCR Tesseract, hybrid retrieval BM25 + dense embedding (`all-MiniLM-L6-v2`) dengan fusi weighted RRF (`c=60`), chat SSE bersitasi, dan owner Library (`/library`).

> Bukan generic Remix starter. Backend berada di `backend/`. Tidak ada jalur Ollama dan tidak membutuhkan Docker Compose pada v1. Pengguna tetap perlu memeriksa dokumen asli sebelum mengambil keputusan administrasi atau keuangan.

## Teknologi dan Framework

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/remix-run/remix/main/.github/assets/remix-wordmark-racing-darkmode.svg" />
    <img src="https://raw.githubusercontent.com/remix-run/remix/main/.github/assets/remix-wordmark-racing-lightmode.svg" alt="Remix 3" height="40" />
  </picture>&nbsp;&nbsp;&nbsp;
  <img src="https://fastapi.tiangolo.com/img/logo-margin/logo-teal.png" alt="FastAPI" height="40" />&nbsp;&nbsp;&nbsp;
  <img src="https://www.sqlite.org/images/sqlite370_banner.svg" alt="SQLite" height="40" />&nbsp;&nbsp;&nbsp;
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/chroma-core/chroma/main/docs/assets/chroma-wordmark-white.png" />
    <img src="https://raw.githubusercontent.com/chroma-core/chroma/main/docs/assets/chroma-wordmark-color.png" alt="ChromaDB" height="40" />
  </picture>&nbsp;&nbsp;&nbsp;
  <img src="https://upload.wikimedia.org/wikipedia/commons/7/78/Tesseract_OCR_logo_%28Google%29.png" alt="Tesseract OCR" height="40" />&nbsp;&nbsp;&nbsp;
  <img src="https://avatars.githubusercontent.com/u/14957082?s=200&v=4" alt="OpenAI-compatible Cloud LLM" height="40" />
</p>

- **Remix 3 (Node 24)** — BFF, render UI, sesi cookie httpOnly, pemetaan URL (`app/routes.ts`), dan proxy SSE via `fetch`.
- **FastAPI (Python 3.12.9)** — autentikasi JWT, validasi kepemilikan, manajemen berkas dan percakapan, pipeline OCR/RAG, serta panggilan LLM via HTTPX.
- **SQLite** — penyimpanan akun, percakapan, pesan, metadata berkas, relasi keanggotaan `knowledge_file`, dan teks chunk BM25 (WAL + `busy_timeout`).
- **ChromaDB** — penyimpanan vektor dense per berkas (`file-{id}`) untuk pencarian semantik.
- **Tesseract OCR** — ekstraksi teks fallback untuk PDF hasil pindai dan gambar.
- **LLM Cloud kompatibel OpenAI** — generasi jawaban dari pesan dan cuplikan konteks yang dikirim backend.

## Prasyarat Runtime

- **Node 24** (`.nvmrc`, direkomendasikan via `fnm`: `eval "$(fnm env)" && fnm use`)
- **Python 3.12.9** (`.python-version`, direkomendasikan via `pyenv`: `pyenv local 3.12.9`) dengan virtualenv proyek di `backend/.venv`
- **Tesseract OCR** terpasang sebagai binary sistem di `PATH`

## Konfigurasi Lokal dan Migrasi Basis Data

1. Salin `backend/.env.example` menjadi `backend/.env`, lalu isi minimal variabel berikut:
   - `LLM_API_KEY` — API key penyedia LLM kompatibel OpenAI (tanpa ini `/api/chat/completions` gagal cepat dengan `503`)
   - `JWT_SECRET` — secret penandatanganan token JWT
   - Opsional: `LLM_MODEL` (default `gpt-4o-mini`), `LLM_BASE_URL` (default `https://api.openai.com/v1`), `DATABASE_URL` (default `sqlite+aiosqlite:///./data/tensho.db`), dan `USER_MEMORY_ENABLED` (default mati)
2. Pasang dependensi dan jalankan migrasi Alembic dari direktori `backend/` memakai venv proyek:

```sh
cd backend
# Windows
.venv/Scripts/python.exe -m pip install -r requirements.txt
.venv/Scripts/python.exe -m alembic upgrade head

# Linux / macOS
.venv/bin/pip install -r requirements.txt
.venv/bin/alembic upgrade head
```

## Menjalankan Aplikasi dan Pengujian

Jalankan dua proses secara bersamaan (backend di port `8000`, frontend di port `44100`):

```sh
# 1. Backend FastAPI (dari backend/)
# Windows
.venv/Scripts/python.exe -m uvicorn app.tensho:app --reload
# Linux / macOS
.venv/bin/uvicorn app.tensho:app --reload

# Pengujian backend
.venv/Scripts/python.exe -m pytest
```

```sh
# 2. Frontend Remix 3 BFF (dari root repo)
npm i
npm run dev       # http://localhost:44100 (terhubung ke http://127.0.0.1:8000)

# Pengujian dan pemeriksaan tipe frontend
npm test
npm run typecheck
npm run start     # mode produksi tanpa langkah build terpisah
```

### Pratinjau PDF SPJ

Pratinjau dan ekspor PDF mengonversi template XLSX dan DOCX menggunakan ONLYOFFICE Docs 10+. Untuk menjalankan konverter lokal, nyalakan Docker Desktop dalam mode Linux containers dan jalankan ini dari PowerShell:

```powershell
$tenshoOfficeSecret = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
docker run -d --restart unless-stopped --name tensho-onlyoffice -p 127.0.0.1:8085:80 -e "JWT_SECRET=$tenshoOfficeSecret" onlyoffice/documentserver:10.0.0
```

Tambahkan `SPJ_ONLYOFFICE_URL=http://127.0.0.1:8085` ke `backend/.env` dan isi `SPJ_ONLYOFFICE_JWT_SECRET` dengan nilai `$tenshoOfficeSecret` dari sesi PowerShell yang sama. Tunggu sampai `curl.exe -fsS http://127.0.0.1:8085/healthcheck` mengembalikan `true`, lalu restart FastAPI agar konfigurasi terbaca.

### Alur Pemakaian Singkat

1. Buka `http://localhost:44100/login` dan masuk dengan akun lokal.
2. Unggah dokumen PDF atau gambar yang diizinkan (atau telusuri berkas akun di `/library`).
3. Lampirkan berkas ke percakapan yang aktif (scope RAG hanya mencakup anggota percakapan tersebut).
4. Ajukan pertanyaan, lalu buka sitasi untuk mencocokkan jawaban dengan cuplikan sumber asli.

## Struktur Direktori

- `app/actions/<route>/controller.tsx` — controller rute Remix 3
- `app/ui/` — komponen UI bersama (`chat-shell-*`, library)
- `app/routes.ts` — kontrak URL aplikasi
- `backend/app/` — aplikasi FastAPI, layanan OCR/RAG, model, dan router
- `docs/` — portofolio dan dokumentasi proyek Kapita Selekta AI Engineering
- `public/` — aset statis termasuk logo produk dan framework

## Dokumentasi Proyek dan Portofolio (`docs/`)

Indeks utama portofolio tersedia di [docs/README.md](docs/README.md). Dokumen inti:

- [Arsitektur sistem](docs/arsitektur-sistem.md) — komponen, aliran data, dan batas kegagalan
- [Pipeline RAG](docs/RAG.md) — ekstraksi, chunking 1000/100, indeks, hybrid retrieval, dan sitasi
- [Rancangan akhir](docs/rancangan-sistem.md) — keputusan desain dan trade-off
- [Roles](docs/roles.md) — aktor dan batas akses
- [Prototipe agent CLI](docs/agent-cli.md) — tool pencarian bukti, total rupiah, dan pemeriksaan lampiran (`docs/course-agent.py`)
- [Set uji & korpus sintetis SPJ](docs/set-uji/README.md) — delapan berkas A–H dan skenario uji
- [Laporan evaluasi](docs/laporan-evaluasi.md), [Guardrails](docs/guardrails.md), dan [Kajian risiko](docs/kajian-risiko.md)
- [Peta minggu 1–16](docs/minggu-01-16.md) dan [Bahan presentasi UTS & UAS](docs/presentasi.md)

**Referensi spesifikasi internal:** `.docs/prd/prd.md` (as-built vs v1 SPJ), `.docs/prd/references/as-built-for-prd.md`, `.docs/prd/references/frontend-architecture.md`, `.docs/prd/references/backend-architecture.md`, `.docs/prd/references/feature-inventory.md`, `.docs/prd/prds/`, `.docs/styleguide/styleguide.md`, dan `.docs/plan/`.
