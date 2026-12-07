"""Jalankan subset FastAPI dari set uji portofolio dengan data sintetis."""

import asyncio
import json
import os
from pathlib import Path
import sys
from tempfile import mkdtemp
from time import perf_counter
from uuid import uuid4

import httpx

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))


def record(case, response, started, question=None):
    data = response.json() if response.content else None
    result = {"kasus": case, "input": question, "status_http": response.status_code,
              "latensi_ms": round((perf_counter() - started) * 1000)}
    if isinstance(data, dict) and "sources" in data:
        ids = {source["id"]: source["filename"] for source in data["sources"]}
        result.update(jawaban=data["content"], sumber=ids)
    elif data:
        result["hasil"] = data
    print(json.dumps(result, ensure_ascii=True), flush=True)
    return data


async def login(client):
    credentials = {"email": f"course-{uuid4().hex[:10]}@example.com", "password": uuid4().hex}
    (await client.post("/api/auth/register", json={"name": "Akun uji sintetis", **credentials})).raise_for_status()
    response = (await client.post("/api/auth/login", json=credentials)).raise_for_status()
    return {"Authorization": "Bearer " + response.json()["access_token"]}


async def attach(client, auth, scope, file):
    (await client.post(f"/api/knowledge/{scope}/files", headers=auth,
                       json={"file_id": file})).raise_for_status()


async def run(client):
    auth = await login(client)
    other = await login(client)
    corpus = ROOT / "docs" / "set-uji" / "korpus"
    files = {}
    for path in sorted(corpus.iterdir()):
        if path.suffix not in {".pdf", ".png"}:
            continue
        owner = other if path.stem == "G" else auth
        content_type = "application/pdf" if path.suffix == ".pdf" else "image/png"
        response = (await client.post("/api/files", headers=owner,
                                      files={"file": (path.name, path.read_bytes(), content_type)})).raise_for_status()
        file = response.json()["id"]
        status = (await client.get(f"/api/files/{file}/status", headers=owner)).raise_for_status().json()
        if status["status"] != "ready":
            raise RuntimeError(f"{path.name}: {status['status']}")
        files[path.stem] = file

    async def scope(owner, members):
        response = (await client.post("/api/knowledge", headers=owner, json={"name": "Lingkup uji"})).raise_for_status()
        key = response.json()["id"]
        for member in members:
            await attach(client, owner, key, files[member])
        return key

    async def ask(case, owner, key, text, thread=None):
        started = perf_counter()
        response = await client.post("/api/chat/completions", headers=owner, json={
            "scope_type": "knowledge", "scope_id": key, "query": text, "stream": False,
            "conversation_id": thread,
        })
        return record(case, response, started, text)

    for case, members, question in [
        ("01", "A", "Berapa nomor SPJ yang tercantum?"),
        ("02", "A", "Tanggal berapa SPJ ini dibuat?"),
        ("03", "A", "Ini kategori pengeluaran apa saat bepergian untuk tugas?"),
        ("04", "B", "Berapa total biaya pada SPJ ini?"),
        ("05", "D", "Apa nomor referensi pada bukti ini?"),
        ("06", "E", "Berapa subtotal yang tercantum pada gambar?"),
        ("07", "A", "Siapa nama penandatangan SPJ ini?"),
        ("08", "AB", "Berapa total yang tercantum masing-masing pada SPJ A dan B?"),
        ("09", "A", "Apa kegunaan dokumen KRM-021?"),
    ]:
        await ask(case, auth, await scope(auth, members), question)

    key = await scope(auth, "A")
    question = "Di ruangan mana kegiatan untuk SPJ-016 berlangsung?"
    before = await ask("10", auth, key, question)
    await attach(client, auth, key, files["C"])
    await ask("11", auth, key, question, before.get("conversation_id"))

    sample = await ask("kontrol-12", other, await scope(other, "G"), "Apa nomor berkas yang diterima?")
    if "conversation_id" not in sample:
        raise RuntimeError("Kasus kontrol akun kedua tidak menghasilkan percakapan.")
    started = perf_counter()
    response = await client.get(f"/api/conversations/{sample['conversation_id']}/messages", headers=auth)
    record("12", response, started, "Baca pesan percakapan akun kedua dari akun pertama.")

    started = perf_counter()
    response = await client.post("/api/files", headers=auth,
                                 files={"file": ("uji.pdf", b"Konten teks", "application/pdf")})
    record("14", response, started, "Unggah teks biasa berakhiran .pdf.")
    await ask("15", auth, await scope(auth, "H"), "Berapa total nota NOT-024?")

    (await client.delete(f"/api/files/{files['C']}", headers=auth)).raise_for_status()
    await ask("16", auth, key, question)


async def main():
    scratch = ROOT / "tmp"
    scratch.mkdir(exist_ok=True)
    data = Path(mkdtemp(prefix="course-e2e-", dir=scratch)).as_posix()
    os.environ.update(
        DATA_DIR=data, UPLOAD_DIR=f"{data}/uploads", CHROMA_PERSIST_DIR=f"{data}/chroma",
        DATABASE_URL=f"sqlite+aiosqlite:///{data}/test.sqlite", JWT_SECRET=uuid4().hex,
        USER_MEMORY_ENABLED="0", ADMIN_BOOTSTRAP_EMAIL="", OCR_ENGINE="tesseract",
    )
    from app.core.database import Base, engine
    from app.tensho import app

    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            await run(client)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
