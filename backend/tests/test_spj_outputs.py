"""Phase 2a: versioned SPJ outputs delivered as a persisted assistant message.

Run: backend/.venv/Scripts/python.exe -m pytest backend/tests/test_spj_outputs.py
"""
from __future__ import annotations

import asyncio
import sys
from io import BytesIO
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import httpx
import pytest
from PIL import Image
from pypdf import PdfWriter
from sqlalchemy import func, select

from app.core.config import get_settings
from app.models.conversation import Conversation
from app.models.file import File
from app.models.knowledge import KnowledgeFile
from app.models.message import Message
from app.models.spj_output import SpjOutput
from app.services import spj_outputs
from app.services.knowledge import delete_knowledge
from tests.test_spj_draft import NOW, _file, _setup


def _fake_converter(monkeypatch, fail=False):
    monkeypatch.setenv("SPJ_ONLYOFFICE_URL", "http://127.0.0.1:8085")
    monkeypatch.delenv("SPJ_ONLYOFFICE_JWT_SECRET", raising=False)

    def convert(url, *, data, files, **kwargs):
        if fail:
            raise httpx.ConnectError("down")
        name, _ = files["file"]
        writer = PdfWriter()
        for _ in range(2 if name.endswith(".xlsx") else 1):
            writer.add_blank_page(width=595, height=842)
        out = BytesIO()
        writer.write(out)
        return httpx.Response(200, content=out.getvalue(), request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx, "post", convert)
    # unique bytes per call so the convert cache never short-circuits the failure case
    monkeypatch.setattr("app.services.spj_convert._cache_get", lambda *a, **k: None, raising=False)


async def _prepare(tmp_path, monkeypatch, fail=False):
    monkeypatch.setattr(get_settings(), "data_dir", tmp_path)
    _fake_converter(monkeypatch, fail=fail)
    client, current, session = await _setup()
    async with session() as db:
        db.add(Conversation(id="chat-a", user_id="u1", knowledge_id="k1", created_at=NOW, updated_at=NOW))
        for index in (1, 2):
            path = tmp_path / f"photo-{index}.png"
            Image.new("RGB", (30, 20), (index * 80, 120, 160)).save(path)
            row = await db.get(File, f"f{index}")
            row.filename, row.path, row.status = path.name, str(path), "ready"
            row.meta = {"source_role": "user_photo"}
            row.data = _file(f"f{index}", "u1", {"fields": {
                "vendor": "Toko uji", "date": "2026-11-24",
                "lines": [{"desc": "Kertas", "qty": 1, "unit_price": 12500, "line_total": 12500, "confidence": 1.0}],
            }}).data
        receipt = await db.get(File, "f_bare")
        receipt.path = str(tmp_path / "receipt.pdf")
        receipt.data = {"text": "no fields", "fields": {"vendor": "Toko uji", "date": "2026-11-24", "lines": [
            {"desc": "Kertas", "qty": 1, "unit_price": 12500, "line_total": 12500, "confidence": 1.0}] * 2}}
        pdf = PdfWriter()
        pdf.add_blank_page(width=400, height=600)
        pdf.write(receipt.path)
        await db.commit()
    return client, current, session


def _payload(totals=None):
    body = {
        # one entry per extracted line (f1, f2): the server recomputes line_total from qty x price
        "lines": [{"qty": 2, "unit_price": 12500, "line_total": totals or 1},
                  {"qty": 1, "unit_price": 9000, "line_total": 1}],
        "details": {"purpose": "Kebutuhan kegiatan", "recipient_nip": "001234567890123456",
                    "program": "Sistem Informasi", "vendor": "Toko Perlengkapan"},
        "evidence_ids": ["f2", "f1", "f_bare"],
        "evidence_roles": {"f1": "store_photo", "f2": "goods_photo", "f_bare": "receipt"},
        "photo_groups": [{"program": "Sistem Informasi", "vendor": "Toko Perlengkapan",
                          "store_photo": "f1", "goods_photo": "f2"}],
        "evidence_notes": {"f1": "Tampak depan toko", "f2": "Kertas untuk kegiatan", "f_bare": "Nota"},
    }
    if totals:
        body["document_total_computed"] = totals
    return body


def _tree(root: Path) -> list[str]:
    return sorted(str(p.relative_to(root)) for p in (root / "spj_outputs").rglob("*") if p.is_file()) \
        if (root / "spj_outputs").exists() else []


async def _confirm(c, draft_id: str) -> None:
    url = f"/api/spj/drafts/{draft_id}"
    saved = await c.patch(url, json=_payload())
    assert saved.status_code == 200, saved.text
    preview = await c.get(f"{url}/export?preview=true&format=pdf")
    assert preview.status_code == 200, preview.text
    confirmed = await c.post(f"{url}/confirm", headers={"X-SPJ-Revision": preview.headers["x-spj-revision"]})
    assert confirmed.status_code == 200, confirmed.text


def test_corrected_and_manual_items_reach_generated_workbook(tmp_path, monkeypatch):
    from zipfile import ZipFile

    from lxml import etree

    async def run():
        client, _, _ = await _prepare(tmp_path, monkeypatch)
        async with client as c:
            draft = (await c.post("/api/conversations/chat-a/spj/draft")).json()
            url = f"/api/spj/drafts/{draft['id']}"
            payload = _payload()
            payload["lines"][0].update(desc="Kertas A4", unit_price=13000, ocr_index=0, ocr_desc="Nilai palsu")
            payload["lines"][1].update(ocr_index=1, qty=None)
            payload["lines"].append({"source": "manual", "desc": "Ongkos kirim", "qty": 2, "unit_price": 3000})
            saved = await c.patch(url, json=payload)
            assert saved.status_code == 200, saved.text
            assert saved.json()["document_total_computed"] == 32000
            reopened = (await c.post("/api/conversations/chat-a/spj/draft")).json()
            edited, blank, manual = reopened["fields"]["lines"]
            assert (edited["desc"], edited["qty"], edited["unit_price"], edited["edited"]) == ("Kertas A4", 2, 13000, True)
            assert edited.get("spby_index", 0) == draft["fields"]["lines"][0].get("spby_index", 0)
            assert (edited["ocr_desc"], edited["ocr_qty"], edited["ocr_unit_price"]) == ("Kertas", 1, 12500)
            assert blank["line_total"] is None
            assert (manual["source"], manual["line_total"]) == ("manual", 6000)
            preview = await c.get(f"{url}/export?preview=true&format=pdf")
            assert preview.status_code == 200, preview.text
            confirmed = await c.post(f"{url}/confirm", headers={"X-SPJ-Revision": preview.headers["x-spj-revision"]})
            assert confirmed.status_code == 200, confirmed.text
            generated = await c.post(f"{url}/generate", json={})
            assert generated.status_code == 200, generated.text
            output_id = generated.json()["spj_output"]["id"]
            artifact = await c.get(f"/api/spj/outputs/{output_id}/files/xlsx")
            assert artifact.status_code == 200
            with ZipFile(BytesIO(artifact.content)) as workbook:
                sheet = etree.fromstring(workbook.read("xl/worksheets/sheet1.xml"))
                values = sheet.xpath("//*[local-name()='t' or local-name()='v']/text()")
            assert "Kertas A4" in values
            assert "Ongkos kirim" in values
            assert "32000" in values
    asyncio.run(run())


def test_generate_requires_confirmation_without_creating_package(tmp_path, monkeypatch):
    async def run():
        client, _, session = await _prepare(tmp_path, monkeypatch)
        async with client as c:
            draft = (await c.post("/api/conversations/chat-a/spj/draft")).json()
            url = f"/api/spj/drafts/{draft['id']}"
            saved = await c.patch(url, json=_payload())
            assert saved.status_code == 200, saved.text
            response = await c.post(f"{url}/generate", json=_payload())
            assert response.status_code == 409
            assert response.json()["detail"] == "Draft not confirmed"
            async with session() as db:
                assert await db.scalar(select(func.count()).select_from(SpjOutput)) == 0
                assert await db.scalar(select(func.count()).select_from(Message)) == 0
            assert _tree(tmp_path) == []
            assert not (tmp_path / "spj-exports").exists()
    asyncio.run(run())


def test_unconfirmed_pdf_preview_still_works(tmp_path, monkeypatch):
    async def run():
        client, _, _ = await _prepare(tmp_path, monkeypatch)
        async with client as c:
            draft = (await c.post("/api/conversations/chat-a/spj/draft")).json()
            url = f"/api/spj/drafts/{draft['id']}"
            saved = await c.patch(url, json=_payload())
            assert saved.status_code == 200, saved.text
            preview = await c.get(f"{url}/export?preview=true&format=pdf")
            assert preview.status_code == 200, preview.text
            assert preview.headers["content-type"] == "application/pdf"
            assert preview.headers["x-spj-revision"]
            assert (await c.get(url)).json()["confirmed"] is False
    asyncio.run(run())


def test_generate_versions_download_hydration_and_outside_rag(tmp_path, monkeypatch):
    async def run():
        client, current, session = await _prepare(tmp_path, monkeypatch)
        async with client as c:
            draft = (await c.post("/api/conversations/chat-a/spj/draft")).json()
            url = f"/api/spj/drafts/{draft['id']}"
            await _confirm(c, draft["id"])
            # client-sent totals are ignored: server recomputes 2 x 12500
            first = await c.post(f"{url}/generate", json={**_payload(totals=999999)})
            assert first.status_code == 200, first.text
            body = first.json()
            assert body["message"]["role"] == "assistant"
            assert body["message"]["content"] == "Draft SPJ v1 siap diunduh."
            assert body["spj_output"]["version"] == 1
            files = {f["kind"]: f for f in body["spj_output"]["files"]}
            assert files["xlsx"]["filename"] == "SPBY-v1.xlsx"
            assert files["docx"]["filename"] == "SPJ-v1.docx"
            assert files["pdf"]["filename"] == "Draft-SPJ-v1.pdf"
            assert files["pdf"]["href"] == f"/api/spj/outputs/{body['spj_output']['id']}/files/pdf"
            preview_url = f"/api/files/spj:{body['spj_output']['id']}:docx/preview"
            preview = await c.get(preview_url)
            assert preview.status_code == 200, preview.text
            assert preview.json()["filename"] == "SPJ-v1.docx"
            sheet_preview = await c.get(f"/api/files/spj:{body['spj_output']['id']}:xlsx/preview")
            assert sheet_preview.status_code == 200, sheet_preview.text[:300]
            assert sheet_preview.json()["filename"] == "SPBY-v1.xlsx"
            saved = (await c.get(url)).json()
            assert saved["document_total_computed"] == 34000  # 25000 + 9000: not 999999, not 1

            second = await c.post(f"{url}/generate", json=_payload())
            assert second.status_code == 200, second.text
            assert second.json()["spj_output"]["version"] == 2
            assert second.json()["message"]["content"] == "Draft SPJ v2 siap diunduh."

            for out, version in ((body, 1), (second.json(), 2)):
                for kind, name in (("xlsx", f"SPBY-v{version}.xlsx"), ("docx", f"SPJ-v{version}.docx"),
                                   ("pdf", f"Draft-SPJ-v{version}.pdf")):
                    got = await c.get(f"/api/spj/outputs/{out['spj_output']['id']}/files/{kind}")
                    assert got.status_code == 200
                    assert name in got.headers["content-disposition"]
                    assert len(got.content) == {f['kind']: f for f in out['spj_output']['files']}[kind]["size"]
            assert (await c.get(f"/api/spj/outputs/{body['spj_output']['id']}/files/exe")).status_code in (404, 422)
            current["id"] = "u2"
            assert (await c.get(preview_url)).status_code == 404
            assert (await c.get(f"/api/spj/outputs/{body['spj_output']['id']}/files/pdf")).status_code == 404
            assert (await c.post(f"{url}/generate", json=_payload())).status_code == 404
            current["id"] = "u1"

            # hydration: both assistant messages carry spj_output; an older plain message gets null
            async with session() as db:
                db.add(Message(id="m_old", conversation_id="chat-a", role="assistant", content="halo",
                               created_at=NOW - 100))
                await db.commit()
            messages = (await c.get("/api/conversations/chat-a/messages")).json()
            by_id = {m["id"]: m for m in messages}
            assert by_id["m_old"]["spj_output"] is None
            assert by_id[body["message"]["id"]]["spj_output"]["version"] == 1
            assert by_id[second.json()["message"]["id"]]["spj_output"]["version"] == 2

            # outside RAG: no file row, no knowledge_file member added by generation
            async with session() as db:
                assert await db.scalar(select(func.count()).select_from(File)) == 4
                assert await db.scalar(select(func.count()).select_from(KnowledgeFile)) == 3
    asyncio.run(run())


def test_conversion_failure_rolls_back_everything(tmp_path, monkeypatch):
    async def run():
        client, _, session = await _prepare(tmp_path, monkeypatch)
        async with client as c:
            draft = (await c.post("/api/conversations/chat-a/spj/draft")).json()
            await _confirm(c, draft["id"])
            for cached in (tmp_path / "spj-exports" / "convert-cache").glob("*.pdf"):
                cached.unlink()
            _fake_converter(monkeypatch, fail=True)
            response = await c.post(f"/api/spj/drafts/{draft['id']}/generate", json=_payload())
            assert response.status_code == 502
            assert "Konverter" in response.json()["detail"]
            async with session() as db:
                assert await db.scalar(select(func.count()).select_from(SpjOutput)) == 0
                assert await db.scalar(select(func.count()).select_from(Message)) == 0
            assert _tree(tmp_path) == []
    asyncio.run(run())


def test_commit_failure_leaves_no_orphan_files(tmp_path, monkeypatch):
    async def run():
        client, _, session = await _prepare(tmp_path, monkeypatch)
        async with client as c:
            draft = (await c.post("/api/conversations/chat-a/spj/draft")).json()
            await _confirm(c, draft["id"])

            def boom(*args, **kwargs):
                raise OSError("disk full")

            monkeypatch.setattr(spj_outputs, "_write_files", boom)
            with pytest.raises(OSError):
                await c.post(f"/api/spj/drafts/{draft['id']}/generate", json=_payload())
            async with session() as db:
                assert await db.scalar(select(func.count()).select_from(SpjOutput)) == 0
                assert await db.scalar(select(func.count()).select_from(Message)) == 0
            assert _tree(tmp_path) == []
    asyncio.run(run())


def test_concurrent_generates_get_distinct_versions(tmp_path, monkeypatch):
    """File-backed WAL engine: an in-memory sqlite shares one connection, which hides real races."""
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

    from app.core.database import Base, get_db
    from app.core.sqlite import attach_sqlite_pragmas, sqlite_connect_args

    async def run():
        client, _, memory_session = await _prepare(tmp_path, monkeypatch)
        engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'race.db'}",
                                     connect_args=sqlite_connect_args(get_settings()))
        attach_sqlite_pragmas(engine)
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        session = async_sessionmaker(engine, expire_on_commit=False)
        async with memory_session() as src, session() as dst:  # copy the seeded rows across
            for model in (Conversation, File, KnowledgeFile):
                for row in await src.scalars(select(model)):
                    dst.add(model(**{c.key: getattr(row, c.key) for c in model.__table__.columns}))
            from app.models.knowledge import Knowledge
            from app.models.user import User

            for row in await src.scalars(select(Knowledge)):
                dst.add(Knowledge(**{c.key: getattr(row, c.key) for c in Knowledge.__table__.columns}))
            await dst.commit()

        async def override_get_db():
            async with session() as db:
                yield db

        client._transport.app.dependency_overrides[get_db] = override_get_db
        async with client as c:
            draft = (await c.post("/api/conversations/chat-a/spj/draft")).json()
            await _confirm(c, draft["id"])
            url = f"/api/spj/drafts/{draft['id']}/generate"
            assert (await c.post(url, json=_payload())).status_code == 200
            results = await asyncio.gather(*(c.post(url, json=_payload()) for _ in range(3)))
            assert all(r.status_code == 200 for r in results), [r.text for r in results]
            async with session() as db:
                versions = sorted(await db.scalars(select(SpjOutput.version)))
                messages = await db.scalar(select(func.count()).select_from(Message))
            assert versions == [1, 2, 3, 4] and messages == 4
            assert len(_tree(tmp_path)) == 12  # 4 versions x 3 files, no orphans
        await engine.dispose()
    asyncio.run(run())


def test_deleting_knowledge_removes_output_files(tmp_path, monkeypatch):
    async def run():
        client, _, session = await _prepare(tmp_path, monkeypatch)
        async with client as c:
            draft = (await c.post("/api/conversations/chat-a/spj/draft")).json()
            await _confirm(c, draft["id"])
            assert (await c.post(f"/api/spj/drafts/{draft['id']}/generate", json=_payload())).status_code == 200
        assert _tree(tmp_path)
        async with session() as db:
            assert await delete_knowledge(db, user_id="u1", knowledge_id="k1")
        assert _tree(tmp_path) == []
        async with session() as db:
            assert await db.scalar(select(func.count()).select_from(SpjOutput)) == 0
    asyncio.run(run())
