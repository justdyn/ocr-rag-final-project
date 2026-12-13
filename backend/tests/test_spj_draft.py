"""SPJ draft POST/GET (Phase B2): persist fields snapshot, recompute total.

Run: backend/.venv/Scripts/python.exe -m pytest backend/tests/test_spj_draft.py
"""
from __future__ import annotations

import asyncio
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import httpx
import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

import app.models  # noqa: F401 — registers all tables on Base.metadata
from app.core.config import get_settings
from app.core.database import Base, get_db
from app.dependencies.auth import get_current_user
from app.tensho import create_app
from app.models.file import File
from app.models.knowledge import Knowledge, KnowledgeFile
from app.models.user import User

NOW = int(time.time())


def _file(fid: str, user_id: str, data) -> File:
    return File(
        id=fid,
        user_id=user_id,
        filename=f"{fid}.pdf",
        path=f"/tmp/{fid}.pdf",
        hash=fid,
        status="ready",
        extraction_method="ocr:tesseract",
        ocr_confidence=None,
        meta={},
        data=data,
        created_at=NOW,
        updated_at=NOW,
    )


async def _setup():
    engine = create_async_engine("sqlite+aiosqlite://")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    Session = async_sessionmaker(engine, expire_on_commit=False)

    async with Session() as db:
        db.add(Knowledge(id="k1", user_id="u1", name="SPJ", created_at=NOW, updated_at=NOW))
        db.add(Knowledge(id="k2", user_id="u1", name="Empty", created_at=NOW, updated_at=NOW))
        db.add(Knowledge(id="k_oth", user_id="u2", name="Other", created_at=NOW, updated_at=NOW))
        db.add(_file("f1", "u1", {"fields": {"vendor": None, "date": None, "lines": [
            {"line_total": 10000}, {"line_total": 5000},
        ]}}))
        db.add(_file("f2", "u1", {"fields": {"vendor": "PT X", "date": "2026-01-05", "lines": [
            {"line_total": 10000},
        ]}}))
        db.add(_file("f_bare", "u1", {"text": "no fields"}))
        db.add(_file("f_oth", "u2", {"fields": {"lines": [{"line_total": 1}]}}))
        # order matters: f1 first, then f2, then a fields-less member that must be skipped
        db.add(KnowledgeFile(id="kf1", knowledge_id="k1", file_id="f1", created_at=NOW))
        db.add(KnowledgeFile(id="kf2", knowledge_id="k1", file_id="f2", created_at=NOW + 1))
        db.add(KnowledgeFile(id="kf3", knowledge_id="k1", file_id="f_bare", created_at=NOW + 2))
        await db.commit()

    current = {"id": "u1"}
    app = create_app()

    async def override_get_db():
        async with Session() as session:
            yield session

    async def override_user():
        return User(
            id=current["id"],
            name="Test",
            email=f"{current['id']}@test.local",
            role="user",
            created_at=1,
            updated_at=1,
        )

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = override_user

    client = httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    )
    return client, current, Session


def test_post_draft_uses_spby_header_when_members_have_no_lines():
    async def run():
        client, _, Session = await _setup()
        async with Session() as db:
            db.add(_file("f_header", "u1", {
                "fields": {"lines": []},
                "text": "Kepada\nSiti\nUntuk Pembayaran\nHonor instruktur\nKegiatan\n"
                        "melakukan pembayaran sejumlah",
            }))
            db.add(_file("f_amount", "u1", {"text": "310000"}))
            db.add(KnowledgeFile(id="kf_header", knowledge_id="k2", file_id="f_header", created_at=NOW))
            db.add(KnowledgeFile(id="kf_amount", knowledge_id="k2", file_id="f_amount", created_at=NOW + 1))
            await db.commit()

        async with client as c:
            res = await c.post("/api/knowledge/k2/spj/draft")
            assert res.status_code == 200, res.text
            body = res.json()
            assert body["fields"]["lines"] == [{
                "desc": "Honor instruktur",
                "qty": 1,
                "unit_price": 310000,
                "line_total": 310000,
                "chunk_id": None,
                "confidence": 0.6,
            }]
            assert body["fields"]["below_threshold"] is False
            assert body["document_total_computed"] == 310000
            draft_url = f"/api/spj/drafts/{body['id']}"
            assert (await c.post(f"{draft_url}/confirm")).status_code == 200
            assert (await c.get(f"{draft_url}/export")).status_code == 200

    asyncio.run(run())


def test_post_draft_concatenates_member_lines():
    async def run():
        client, _, _ = await _setup()
        async with client as c:
            res = await c.post("/api/knowledge/k1/spj/draft")
            assert res.status_code == 200, res.text
            body = res.json()
            assert body["knowledge_id"] == "k1"
            assert body["confirmed"] is False
            assert body["fields"]["vendor"] == "PT X"  # first non-null wins
            assert body["fields"]["date"] == "2026-01-05"
            assert body["fields"]["lines"] == [
                {"line_total": 10000}, {"line_total": 5000}, {"line_total": 10000},
            ]
            assert body["document_total_computed"] == 25000

    asyncio.run(run())


def test_post_draft_empty_membership_total_is_zero():
    """Choice: empty/no-parseable membership → fields with empty lines, total 0 (int, never null)."""
    async def run():
        client, _, _ = await _setup()
        async with client as c:
            res = await c.post("/api/knowledge/k2/spj/draft")
            assert res.status_code == 200, res.text
            body = res.json()
            assert body["fields"]["lines"] == []
            assert body["document_total_computed"] == 0

    asyncio.run(run())


def test_get_draft_recomputes_total_ignoring_stored():
    async def run():
        client, _, Session = await _setup()
        async with client as c:
            res = await c.post("/api/knowledge/k1/spj/draft")
            draft_id = res.json()["id"]

            # tamper: stale total inside stored JSON must be ignored on read
            async with Session() as db:
                from app.models.spj_draft import SpjDraft

                draft = await db.get(SpjDraft, draft_id)
                draft.fields["document_total"] = 999
                await db.commit()

            res = await c.get(f"/api/spj/drafts/{draft_id}")
            assert res.status_code == 200, res.text
            body = res.json()
            assert body["id"] == draft_id
            assert body["knowledge_id"] == "k1"
            assert body["confirmed"] is False
            assert body["document_total_computed"] == 25000

    asyncio.run(run())


def test_confirm_sets_confirmed_and_recomputes_total():
    async def run():
        client, _, _ = await _setup()
        async with client as c:
            res = await c.post("/api/knowledge/k1/spj/draft")
            draft_id = res.json()["id"]

            res = await c.post(f"/api/spj/drafts/{draft_id}/confirm")
            assert res.status_code == 200, res.text
            body = res.json()
            assert body["id"] == draft_id
            assert body["knowledge_id"] == "k1"
            assert body["confirmed"] is True
            assert body["document_total_computed"] == 25000
            assert body["fields"]["lines"][-1] == {"line_total": 10000}

            # idempotent
            res = await c.post(f"/api/spj/drafts/{draft_id}/confirm")
            assert res.status_code == 200, res.text
            assert res.json()["confirmed"] is True

    asyncio.run(run())


def test_export_gated_on_confirm_returns_html():
    async def run():
        client, current, _ = await _setup()
        async with client as c:
            res = await c.post("/api/knowledge/k1/spj/draft")
            draft_id = res.json()["id"]

            # unconfirmed → 409
            res = await c.get(f"/api/spj/drafts/{draft_id}/export")
            assert res.status_code == 409, res.text
            assert res.json()["detail"] == "Draft not confirmed"

            res = await c.post(f"/api/spj/drafts/{draft_id}/confirm")
            assert res.status_code == 200, res.text

            res = await c.get(f"/api/spj/drafts/{draft_id}/export")
            assert res.status_code == 200, res.text
            assert res.headers["content-type"].startswith("text/html")
            assert res.headers["content-disposition"] == f'attachment; filename="spj-{draft_id}.html"'
            assert "Rp 25000" in res.text
            assert "SURAT PERINTAH BAYAR" in res.text
            assert "Bendahara Pengeluaran Pembantu/ BPP" in res.text
            assert "Penerima uang/Uang Muka Kerja" in res.text
            assert "A.n. Kuasa Pengguna Anggaran" in res.text

            # cross-user → 404
            current["id"] = "u2"
            res = await c.post(f"/api/spj/drafts/{draft_id}/confirm")
            assert res.status_code == 404
            res = await c.get(f"/api/spj/drafts/{draft_id}/export")
            assert res.status_code == 404
            assert res.json()["detail"] == "Draft not found"

    asyncio.run(run())


def test_spj_owner_scoped_404():
    async def run():
        client, current, _ = await _setup()
        async with client as c:
            res = await c.post("/api/knowledge/missing/spj/draft")
            assert res.status_code == 404
            assert res.json()["detail"] == "Knowledge not found"

            current["id"] = "u2"
            res = await c.post("/api/knowledge/k1/spj/draft")
            assert res.status_code == 404  # other user's knowledge, never 403

            # back to u1 for a valid draft, then read it as u2
            current["id"] = "u1"
            res = await c.post("/api/knowledge/k1/spj/draft")
            assert res.status_code == 200, res.text
            draft_id = res.json()["id"]

            current["id"] = "u2"
            res = await c.get(f"/api/spj/drafts/{draft_id}")
            assert res.status_code == 404
            assert res.json()["detail"] == "Draft not found"

            res = await c.get("/api/spj/drafts/missing")
            assert res.status_code == 404
            assert res.json()["detail"] == "Draft not found"

    asyncio.run(run())


def _file_with_confidence(fid: str, user_id: str, lines: list[dict], confidence: float, below_threshold: bool) -> File:
    """Helper to create a file with specific confidence/below_threshold in fields."""
    return File(
        id=fid,
        user_id=user_id,
        filename=f"{fid}.pdf",
        path=f"/tmp/{fid}.pdf",
        hash=fid,
        status="ready",
        extraction_method="text_layer",
        ocr_confidence=None,
        meta={},
        data={
            "fields": {
                "vendor": None,
                "date": None,
                "currency": "IDR",
                "lines": lines,
                "confidence": confidence,
                "below_threshold": below_threshold,
            }
        },
        created_at=NOW,
        updated_at=NOW,
    )


async def _setup_confidence_test():
    """Setup with two KBs: one with high-confidence files, one with low-confidence files."""
    engine = create_async_engine("sqlite+aiosqlite://")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    Session = async_sessionmaker(engine, expire_on_commit=False)

    async with Session() as db:
        # KB with high-confidence lines (confidence 0.8, threshold 0.5)
        db.add(Knowledge(id="k_high", user_id="u1", name="High Conf", created_at=NOW, updated_at=NOW))
        # KB with low-confidence lines (confidence 0.3, threshold 0.5)
        db.add(Knowledge(id="k_low", user_id="u1", name="Low Conf", created_at=NOW, updated_at=NOW))

        # High confidence file: lines with qty x price -> confidence 0.8 each
        db.add(_file_with_confidence(
            "f_high1", "u1",
            [{"desc": "Item A", "qty": 2, "unit_price": 5000, "line_total": 10000, "confidence": 0.8}],
            confidence=0.8, below_threshold=False
        ))
        # Low confidence file: lines with low confidence (0.3 < 0.5 threshold)
        db.add(_file_with_confidence(
            "f_low1", "u1",
            [{"desc": "Item B", "qty": 1, "unit_price": 3000, "line_total": 3000, "confidence": 0.3}],
            confidence=0.3, below_threshold=True
        ))

        db.add(KnowledgeFile(id="kf_high", knowledge_id="k_high", file_id="f_high1", created_at=NOW))
        db.add(KnowledgeFile(id="kf_low", knowledge_id="k_low", file_id="f_low1", created_at=NOW))
        await db.commit()

    current = {"id": "u1"}
    app = create_app()

    async def override_get_db():
        async with Session() as session:
            yield session

    async def override_user():
        return User(
            id=current["id"],
            name="Test",
            email=f"{current['id']}@test.local",
            role="user",
            created_at=1,
            updated_at=1,
        )

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = override_user

    client = httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    )
    return client, current, Session


def test_confirm_low_confidence_draft_returns_422():
    """Below-threshold draft: confirm returns 422 Confidence below threshold."""
    async def run():
        client, _, _ = await _setup_confidence_test()
        async with client as c:
            # Create draft from low-confidence KB
            res = await c.post("/api/knowledge/k_low/spj/draft")
            assert res.status_code == 200, res.text
            body = res.json()
            draft_id = body["id"]
            assert body["fields"]["below_threshold"] is True
            assert body["confirmed"] is False

            # Confirm should fail with 422
            res = await c.post(f"/api/spj/drafts/{draft_id}/confirm")
            assert res.status_code == 422, res.text
            assert res.json()["detail"] == "Confidence below threshold"

            # Draft should remain unconfirmed
            res = await c.get(f"/api/spj/drafts/{draft_id}")
            assert res.status_code == 200
            assert res.json()["confirmed"] is False

    asyncio.run(run())


def test_export_low_confidence_draft_returns_422():
    """Below-threshold draft: export returns 422 even if somehow confirmed."""
    async def run():
        client, _, Session = await _setup_confidence_test()
        async with client as c:
            res = await c.post("/api/knowledge/k_low/spj/draft")
            assert res.status_code == 200, res.text
            draft_id = res.json()["id"]
            assert res.json()["fields"]["below_threshold"] is True

            # Export unconfirmed low-confidence draft -> 422 (threshold checked first)
            res = await c.get(f"/api/spj/drafts/{draft_id}/export")
            assert res.status_code == 422, res.text
            assert res.json()["detail"] == "Confidence below threshold"

            # Manually confirm in DB (simulate bypass), then export should still be 422
            async with Session() as db:
                from app.models.spj_draft import SpjDraft
                draft = await db.get(SpjDraft, draft_id)
                draft.confirmed = True
                await db.commit()

            res = await c.get(f"/api/spj/drafts/{draft_id}/export")
            assert res.status_code == 422, res.text
            assert res.json()["detail"] == "Confidence below threshold"

    asyncio.run(run())


def test_confirm_high_confidence_draft_succeeds():
    """Above-threshold draft: confirm returns 200, confirmed=true."""
    async def run():
        client, _, _ = await _setup_confidence_test()
        async with client as c:
            res = await c.post("/api/knowledge/k_high/spj/draft")
            assert res.status_code == 200, res.text
            body = res.json()
            draft_id = body["id"]
            assert body["fields"]["below_threshold"] is False
            assert body["confirmed"] is False

            # Confirm should succeed
            res = await c.post(f"/api/spj/drafts/{draft_id}/confirm")
            assert res.status_code == 200, res.text
            body = res.json()
            assert body["id"] == draft_id
            assert body["confirmed"] is True
            assert body["document_total_computed"] == 10000

            # Idempotent
            res = await c.post(f"/api/spj/drafts/{draft_id}/confirm")
            assert res.status_code == 200
            assert res.json()["confirmed"] is True

    asyncio.run(run())


def test_export_high_confidence_draft_after_confirm_returns_html():
    """Above-threshold confirmed draft: export returns 200 HTML attachment."""
    async def run():
        client, _, _ = await _setup_confidence_test()
        async with client as c:
            res = await c.post("/api/knowledge/k_high/spj/draft")
            assert res.status_code == 200, res.text
            draft_id = res.json()["id"]
            assert res.json()["fields"]["below_threshold"] is False

            # Unconfirmed export still 409
            res = await c.get(f"/api/spj/drafts/{draft_id}/export")
            assert res.status_code == 409
            assert res.json()["detail"] == "Draft not confirmed"

            # Confirm then export
            res = await c.post(f"/api/spj/drafts/{draft_id}/confirm")
            assert res.status_code == 200

            res = await c.get(f"/api/spj/drafts/{draft_id}/export")
            assert res.status_code == 200, res.text
            assert res.headers["content-type"].startswith("text/html")
            assert res.headers["content-disposition"] == f'attachment; filename="spj-{draft_id}.html"'
            assert "10,000" in res.text or "10000" in res.text

    asyncio.run(run())


def test_empty_lines_draft_below_threshold():
    """Empty lines => confidence 0 => below_threshold => cannot confirm/export."""
    async def run():
        engine = create_async_engine("sqlite+aiosqlite://")
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        Session = async_sessionmaker(engine, expire_on_commit=False)

        async with Session() as db:
            db.add(Knowledge(id="k_empty", user_id="u1", name="Empty Lines", created_at=NOW, updated_at=NOW))
            # File with empty lines array
            db.add(_file_with_confidence(
                "f_empty", "u1",
                [],
                confidence=0.0, below_threshold=True
            ))
            db.add(KnowledgeFile(id="kf_empty", knowledge_id="k_empty", file_id="f_empty", created_at=NOW))
            await db.commit()

        current = {"id": "u1"}
        app = create_app()

        async def override_get_db():
            async with Session() as session:
                yield session

        async def override_user():
            return User(
                id=current["id"],
                name="Test",
                email=f"{current['id']}@test.local",
                role="user",
                created_at=1,
                updated_at=1,
            )

        app.dependency_overrides[get_db] = override_get_db
        app.dependency_overrides[get_current_user] = override_user

        client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        )

        async with client as c:
            res = await c.post("/api/knowledge/k_empty/spj/draft")
            assert res.status_code == 200, res.text
            body = res.json()
            draft_id = body["id"]
            assert body["fields"]["lines"] == []
            assert body["fields"]["confidence"] == 0
            assert body["fields"]["below_threshold"] is True

            # Confirm should fail
            res = await c.post(f"/api/spj/drafts/{draft_id}/confirm")
            assert res.status_code == 422
            assert res.json()["detail"] == "Confidence below threshold"

            # Export should fail
            res = await c.get(f"/api/spj/drafts/{draft_id}/export")
            assert res.status_code == 422
            assert res.json()["detail"] == "Confidence below threshold"

    asyncio.run(run())


def test_patch_draft_updates_lines_and_recomputes_total():
    """PATCH replaces lines, recomputes line_total from qty*unit_price, returns updated total."""
    async def run():
        client, _, _ = await _setup()
        async with client as c:
            res = await c.post("/api/knowledge/k1/spj/draft")
            assert res.status_code == 200, res.text
            draft_id = res.json()["id"]

            # Original total = 25000 (10000 + 5000 + 10000)
            # Patch: change first line qty from 1 to 2, unit_price stays 10000 -> line_total 20000
            # Second line qty 1, unit_price 5000 -> 5000
            # Third line qty 1, unit_price 10000 -> 10000
            # New total = 20000 + 5000 + 10000 = 35000
            patch_body = {
                "lines": [
                    {"desc": "Line 1", "qty": 2, "unit_price": 10000},
                    {"desc": "Line 2", "qty": 1, "unit_price": 5000},
                    {"desc": "Line 3", "qty": 1, "unit_price": 10000},
                ]
            }
            res = await c.patch(f"/api/spj/drafts/{draft_id}", json=patch_body)
            assert res.status_code == 200, res.text
            body = res.json()
            assert body["id"] == draft_id
            assert body["knowledge_id"] == "k1"
            assert body["confirmed"] is False
            # document_total_computed must match sum of recomputed line_total
            assert body["document_total_computed"] == 35000
            lines = body["fields"]["lines"]
            assert len(lines) == 3
            assert lines[0]["line_total"] == 20000
            assert lines[1]["line_total"] == 5000
            assert lines[2]["line_total"] == 10000
            # Confirm still works after patch
            res = await c.post(f"/api/spj/drafts/{draft_id}/confirm")
            assert res.status_code == 200
            assert res.json()["confirmed"] is True

    asyncio.run(run())


def test_patch_draft_confirmed_returns_409():
    """PATCH on confirmed draft returns 409 Draft already confirmed."""
    async def run():
        client, _, _ = await _setup()
        async with client as c:
            res = await c.post("/api/knowledge/k1/spj/draft")
            assert res.status_code == 200, res.text
            draft_id = res.json()["id"]

            # Confirm first
            res = await c.post(f"/api/spj/drafts/{draft_id}/confirm")
            assert res.status_code == 200
            assert res.json()["confirmed"] is True

            # Now PATCH should fail with 409
            res = await c.patch(f"/api/spj/drafts/{draft_id}", json={"lines": []})
            assert res.status_code == 409, res.text
            assert res.json()["detail"] == "Draft already confirmed"

    asyncio.run(run())


def test_patch_draft_cross_user_returns_404():
    """PATCH by non-owner returns 404 (never 403)."""
    async def run():
        client, current, _ = await _setup()
        async with client as c:
            res = await c.post("/api/knowledge/k1/spj/draft")
            assert res.status_code == 200, res.text
            draft_id = res.json()["id"]

            # Switch to other user
            current["id"] = "u2"
            res = await c.patch(f"/api/spj/drafts/{draft_id}", json={"lines": []})
            assert res.status_code == 404
            assert res.json()["detail"] == "Draft not found"

    asyncio.run(run())


def test_patch_draft_missing_returns_404():
    """PATCH non-existent draft returns 404."""
    async def run():
        client, _, _ = await _setup()
        async with client as c:
            res = await c.patch("/api/spj/drafts/missing", json={"lines": []})
            assert res.status_code == 404
            assert res.json()["detail"] == "Draft not found"

    asyncio.run(run())


def test_patch_draft_below_threshold_still_editable():
    """Below-threshold draft can still be edited; confirm gate unchanged."""
    async def run():
        client, _, _ = await _setup_confidence_test()
        async with client as c:
            res = await c.post("/api/knowledge/k_low/spj/draft")
            assert res.status_code == 200, res.text
            draft_id = res.json()["id"]
            assert res.json()["fields"]["below_threshold"] is True

            # PATCH should succeed even when below_threshold
            res = await c.patch(f"/api/spj/drafts/{draft_id}", json={
                "lines": [{"desc": "Edited", "qty": 5, "unit_price": 1000}]
            })
            assert res.status_code == 200, res.text
            body = res.json()
            assert body["document_total_computed"] == 5000
            assert body["fields"]["below_threshold"] is True  # unchanged

            # Confirm should still fail with 422
            res = await c.post(f"/api/spj/drafts/{draft_id}/confirm")
            assert res.status_code == 422
            assert res.json()["detail"] == "Confidence below threshold"

    asyncio.run(run())


def test_patch_draft_coerces_numbers_safely():
    """PATCH coerces qty/unit_price to int; invalid values default safely."""
    async def run():
        client, _, _ = await _setup()
        async with client as c:
            res = await c.post("/api/knowledge/k1/spj/draft")
            assert res.status_code == 200, res.text
            draft_id = res.json()["id"]

            # String numbers, missing fields, invalid values
            res = await c.patch(f"/api/spj/drafts/{draft_id}", json={
                "lines": [
                    {"desc": "A", "qty": "3", "unit_price": "2000"},  # string -> int
                    {"desc": "B", "qty": None, "unit_price": "abc"},  # None/invalid -> default 1, 0
                    {"desc": "C"},  # missing qty/unit_price -> defaults
                ]
            })
            assert res.status_code == 200, res.text
            body = res.json()
            lines = body["fields"]["lines"]
            assert lines[0]["line_total"] == 6000    # 3 * 2000
            assert lines[1]["line_total"] == 0       # 1 * 0
            assert lines[2]["line_total"] == 0       # 1 * 0
            assert body["document_total_computed"] == 6000
            # Stored qty/unit_price are coerced ints (clamped >= 0)
            assert lines[0]["qty"] == 3
            assert lines[0]["unit_price"] == 2000
            assert lines[1]["qty"] == 1
            assert lines[1]["unit_price"] == 0
            assert lines[2]["qty"] == 1
            assert lines[2]["unit_price"] == 0

    asyncio.run(run())


def test_patch_draft_preserves_confidence_and_extra_fields():
    """PATCH preserves confidence and other line fields; server recomputes line_total."""
    async def run():
        client, _, _ = await _setup()
        async with client as c:
            res = await c.post("/api/knowledge/k1/spj/draft")
            assert res.status_code == 200, res.text
            draft_id = res.json()["id"]

            # Send lines with confidence and extra fields
            res = await c.patch(f"/api/spj/drafts/{draft_id}", json={
                "lines": [
                    {"desc": "A", "qty": 2, "unit_price": 5000, "confidence": 0.9, "extra": "keep"},
                    {"desc": "B", "qty": 1, "unit_price": 3000, "confidence": 0.7},
                ]
            })
            assert res.status_code == 200, res.text
            body = res.json()
            lines = body["fields"]["lines"]
            # Server recomputes line_total
            assert lines[0]["line_total"] == 10000
            assert lines[1]["line_total"] == 3000
            # Confidence and extra fields preserved
            assert lines[0]["confidence"] == 0.9
            assert lines[0]["extra"] == "keep"
            assert lines[1]["confidence"] == 0.7
            # Stored qty/unit_price are ints
            assert lines[0]["qty"] == 2
            assert lines[0]["unit_price"] == 5000

    asyncio.run(run())



def test_documentation_without_attachment_notes_has_blank_description():
    from io import BytesIO

    from docx import Document

    from app.services.spj_package import fill_document

    fields = {"lines": [{"desc": "Kertas dari transaksi", "qty": 2}]}
    document = Document(BytesIO(fill_document(fields, {})))
    assert document.tables[0].cell(4, 1).text == ""


def test_conversation_package_isolated_and_frozen(tmp_path, monkeypatch):
    from io import BytesIO
    from zipfile import ZipFile

    from docx import Document
    from lxml import etree
    from PIL import Image
    from pypdf import PdfReader, PdfWriter

    from app.models.conversation import Conversation
    from app.services import spj_package

    monkeypatch.setattr(get_settings(), "data_dir", tmp_path)
    uploaded = {}
    monkeypatch.setenv("SPJ_ONLYOFFICE_URL", "http://127.0.0.1:8085")
    monkeypatch.delenv("SPJ_ONLYOFFICE_JWT_SECRET", raising=False)

    def convert(url, *, data, files, **kwargs):
        import json

        assert url == "http://127.0.0.1:8085/converter/from-file"
        name, content = files["file"]
        uploaded[name] = content
        settings = json.loads(data["params"])
        assert settings["outputtype"] == "pdf"
        writer = PdfWriter()
        for _ in range(2 if name.endswith(".xlsx") else 1):
            writer.add_blank_page(width=595, height=842)
        output = BytesIO()
        writer.write(output)
        return httpx.Response(200, content=output.getvalue(), request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx, "post", convert)

    async def run():
        client, current, session = await _setup()
        async with session() as db:
            for chat_id in ("chat-a", "chat-b"):
                db.add(Conversation(id=chat_id, user_id="u1", knowledge_id="k1",
                                    created_at=NOW, updated_at=NOW))
            for index in (1, 2):
                path = tmp_path / f"photo-{index}.png"
                Image.new("RGB", (30, 20), (index * 80, 120, 160)).save(path)
                file = _file(f"f{index}", "u1", {"fields": {
                    "vendor": "Toko uji", "date": "2026-11-24", "lines": [
                        {"desc": "Kertas", "qty": 1, "unit_price": 12500,
                         "line_total": 12500, "confidence": 1.0},
                    ],
                }})
                existing = await db.get(File, file.id)
                existing.filename = path.name
                existing.path = str(path)
                existing.data = file.data
                existing.status = "ready"
            receipt = await db.get(File, "f_bare")
            receipt.path = str(tmp_path / "receipt.pdf")
            receipt_pdf = PdfWriter()
            receipt_pdf.add_blank_page(width=400, height=600)
            receipt_pdf.write(receipt.path)
            await db.commit()

        async with client as c:
            first = (await c.post("/api/conversations/chat-a/spj/draft")).json()
            second = (await c.post("/api/conversations/chat-b/spj/draft")).json()
            assert first["conversation_id"] == "chat-a"
            assert first["fields"]["mak"] == "7730.DBA.002.051.E.521211"
            assert not first["fields"].get("purpose")
            assert first["id"] != second["id"]
            url = f"/api/spj/drafts/{first['id']}"
            assert (await c.get(f"{url}/export?format=zip")).status_code == 409
            changes = {
                "lines": [
                    {"qty": 2, "unit_price": 12500, "line_total": 1},
                    {"qty": 1, "unit_price": 9000, "spby_index": 1},
                ],
                "details": {"purpose": "Kebutuhan kegiatan", "recipient_nip": "001234567890123456",
                            "mak": "7730.DBA.002.051.E.521212", "program": "Sistem Informasi"},
                "additional_spby": [{"date": "2026-11-24", "payee": "Toko kedua", "purpose": "Barang kedua"}],
                "evidence_ids": ["f2", "f1", "f_bare"],
                "evidence_roles": {"f1": "store_photo", "f2": "goods_photo", "f_bare": "receipt"},
                "photo_groups": [{
                    "program": "Sistem Informasi", "vendor": "Toko Perlengkapan", "store_photo": "f1", "goods_photo": "f2",
                    "notes": "Ringkasan otomatis lama",
                }],
                "evidence_notes": {"f1": "Tampak depan toko", "f2": "Kertas untuk kegiatan", "f_bare": "Nota pembelian"},
            }
            assert (await c.patch(url, json={**changes, "evidence_notes": {"f_oth": "Di luar draf"}})).status_code == 422
            mismatch = await c.patch(url, json={**changes, "evidence_roles": {"f1": "receipt", "f2": "goods_photo"}})
            assert mismatch.status_code == 422
            photo = tmp_path / "photo-1.png"
            original_photo = photo.read_bytes()
            photo.write_bytes(b"invalid image")
            assert (await c.patch(url, json=changes)).status_code == 422
            photo.write_bytes(original_photo)
            async with session() as db:
                row = await db.get(File, "f1")
                row.data = {**row.data, "text": "Nota pembelian. Total Rp 12500"}
                await db.commit()
            receipt_image = await c.patch(url, json=changes)
            assert receipt_image.status_code == 422
            assert "terdeteksi sebagai nota" in receipt_image.json()["detail"]
            async with session() as db:
                row = await db.get(File, "f1")
                row.data = {key: value for key, value in row.data.items() if key != "text"}
                await db.commit()
            saved = await c.patch(url, json=changes)
            assert saved.status_code == 200, saved.text
            assert saved.json()["document_total_computed"] == 34000
            assert saved.json()["fields"]["evidence_notes"] == changes["evidence_notes"]
            assert saved.json()["fields"]["photo_groups"][0]["program"] == "Sistem Informasi"
            assert saved.json()["fields"]["mak"] == "7730.DBA.002.051.E.521212"
            assert saved.json()["fields"]["additional_spby"][0]["mak"] == "7730.DBA.002.051.E.521211"
            assert saved.json()["spby_summaries"] == [
                {"total": 25000, "terbilang": "Dua puluh lima ribu rupiah"},
                {"total": 9000, "terbilang": "Sembilan ribu rupiah"},
            ]
            assert saved.json()["fields"]["lines"][0]["file_id"] == "f1"
            assert (await c.post("/api/conversations/chat-a/spj/draft")).json() == saved.json()
            assert (await c.get(f"/api/spj/drafts/{second['id']}")).json() == second
            current["id"] = "u2"
            assert (await c.post("/api/conversations/chat-a/spj/draft")).status_code == 404
            assert (await c.get(f"{url}/export?preview=true")).status_code == 404
            current["id"] = "u1"
            missing = await c.get(f"{url}/export?preview=true")
            assert missing.status_code == 422
            assert missing.json()["detail"] == "Lengkapi SPBY 2: NIP penerima."
            changes["additional_spby"][0]["recipient_nip"] = "009876543210987654"
            finished = await c.patch(url, json={**changes, "revision": saved.json()["revision"]})
            assert finished.status_code == 200, finished.text
            assert finished.json()["fields"]["recipient_nip"] == "001234567890123456"
            assert finished.json()["fields"]["additional_spby"][0]["recipient_nip"] == "009876543210987654"
            assert (await c.get(url)).json() == finished.json()
            assert (await c.patch(url, json={**changes, "revision": saved.json()["revision"]})).status_code == 409
            monkeypatch.delenv("SPJ_ONLYOFFICE_URL")
            assert (await c.get(f"{url}/export?preview=true")).status_code == 503
            assert (await c.get(url)).json() == finished.json()
            monkeypatch.setenv("SPJ_ONLYOFFICE_URL", "http://127.0.0.1:8085")
            preview = await c.get(f"{url}/export?preview=true")
            assert preview.status_code == 200, preview.text
            pages = PdfReader(BytesIO(preview.content)).pages
            assert len(pages) == 4
            assert pages[-1].mediabox.width == 400
            assert (await c.post(f"{url}/confirm")).status_code == 409
            assert (await c.post(f"{url}/confirm", headers={"X-SPJ-Revision": "old"})).status_code == 409
            confirmed = await c.post(
                f"{url}/confirm", headers={"X-SPJ-Revision": preview.headers["x-spj-revision"]}
            )
            assert confirmed.status_code == 200, confirmed.text
            assert (await c.patch(url, json=changes)).status_code == 409
            original = (tmp_path / "photo-2.png").read_bytes()
            (tmp_path / "photo-2.png").unlink()
            package = await c.get(f"{url}/export?format=zip")
            assert package.status_code == 200, package.text
            assert package.headers["content-type"] == "application/zip"
            with ZipFile(BytesIO(package.content)) as archive:
                assert archive.read("SPBY.xlsx") == uploaded["SPBY.xlsx"]
                assert archive.read("Foto toko dan barang.docx") == uploaded["Foto toko dan barang.docx"]
                assert archive.read("Bukti/001-photo-2.png") == original
                workbook = ZipFile(BytesIO(archive.read("SPBY.xlsx")))
                assert b"<v>9000</v>" in workbook.read("xl/worksheets/sheet2.xml")
                sheet = workbook.read(spj_package.SHEET)
                assert b"Dua Puluh Lima Ribu Rupiah" in sheet  # sample SPBY: Title Case in C11
                assert b"<v>25000</v>" in sheet
                assert b"<f>G6</f>" in sheet
                assert b"<f>F13</f>" in sheet
                assert b"NIP 001234567890123456" in sheet
                with ZipFile(spj_package.TEMPLATES / "spby.xlsx") as template:
                    base = etree.fromstring(template.read(spj_package.SHEET))
                filled = etree.fromstring(sheet)
                assert etree.tostring(filled.find(".//{*}c[@r='K6']")) == etree.tostring(base.find(".//{*}c[@r='K6']"))
                for number, mak in enumerate(("7730.DBA.002.051.E.521212", "7730.DBA.002.051.E.521211"), 1):
                    sheet = etree.fromstring(workbook.read(f"xl/worksheets/sheet{number}.xml"))
                    for address, expected in {
                        "F22": mak,
                        "B34": "Desy Ridho Rahayu, S.Si.",
                        "B35": "NIP 199112212019032018",
                        "L34": "Dr. Swastya Rahastama, S.Si., M.Si.",
                        "L35": "NIP 199210082019031018",
                    }.items():
                        assert sheet.findtext(f".//{{*}}c[@r='{address}']/{{*}}is/{{*}}t") == expected
                document = Document(BytesIO(archive.read("Foto toko dan barang.docx")))
                assert len(document.inline_shapes) == 2
                assert "PRODI Sistem Informasi" in document.paragraphs[0].text
                assert document.tables[0].cell(1, 1).text == "Toko Perlengkapan"
                assert document.tables[0].cell(4, 1).text.splitlines() == [
                    "Tampak depan toko", "Kertas untuk kegiatan",
                ]
                assert any(paragraph.text.endswith(": Nota pembelian") for paragraph in document.paragraphs)
            pdf = await c.get(f"{url}/export?format=pdf")
            assert pdf.status_code == 200
            assert "attachment" in pdf.headers["content-disposition"]
            assert pdf.content == preview.content

            # A photo uploaded after the draft was opened is already a chat member.
            new_photo = tmp_path / "new-photo.png"
            Image.new("RGB", (30, 20), "white").save(new_photo)
            async with session() as db:
                row = _file("new-photo", "u1", {})
                row.filename = new_photo.name
                row.path = str(new_photo)
                db.add(row)
                await db.flush()
                db.add(KnowledgeFile(id="link-new-photo", knowledge_id="k1", file_id=row.id, created_at=NOW))
                await db.commit()
            second_url = f"/api/spj/drafts/{second['id']}"
            added = await c.patch(second_url, json={
                "revision": second["revision"], "lines": second["fields"]["lines"],
                "evidence_ids": ["new-photo"], "evidence_roles": {"new-photo": "store_photo"},
                "photo_groups": [{"program": "Teknik Informatika", "store_photo": "new-photo"}],
                "evidence_notes": {"new-photo": "Pintu masuk toko"},
            })
            assert added.status_code == 200, added.text
            loaded = (await c.get(second_url)).json()["fields"]
            assert loaded["photo_groups"][0]["store_photo"] == "new-photo"
            assert loaded["evidence_notes"]["new-photo"] == "Pintu masuk toko"

    asyncio.run(run())



def test_prompt_revision_is_previewed_before_applying(monkeypatch):
    import json
    from types import SimpleNamespace
    from app.models.conversation import Conversation
    from app.services import spj_revision

    async def lookup(_db, **query):
        assert query["scope_id"] == "k1" and query["user_id"] == "u1"
        assert "001234567890123456" not in query["query"]
        assert "009876543" not in query["query"]
        return SimpleNamespace(results=[
            SimpleNamespace(file_id="f1", text="Kertas Rp12.500 NIPH. 009876543"),
            SimpleNamespace(file_id="f_oth", text="Other user's evidence"),
        ])

    class Provider:
        async def complete_chat(self, *, messages):
            assert "001234567890123456" not in messages[1]["content"]
            assert "009876543" not in messages[1]["content"]
            context = json.loads(messages[1]["content"])["context"]
            assert [item["text"] for item in context["sources"]] == ["Kertas Rp12.500 NIPH [identitas disamarkan]"]
            return json.dumps({"message": "Cek nota.", "changes": [
                {"section": "spby", "index": 1, "field": "purpose", "value": "Pembelian kertas", "source": 1},
                {"section": "line", "index": 1, "field": "unit_price", "value": 12500, "source": 1},
                {"section": "line", "index": 2, "field": "included", "value": False},
            ]})

    monkeypatch.setattr(get_settings(), "llm_api_key", "test-key")
    monkeypatch.setattr(spj_revision, "run_query", lookup)
    monkeypatch.setattr(spj_revision, "get_llm_provider", lambda **_: Provider())

    async def run():
        client, current, session = await _setup()
        async with session() as db:
            db.add(Conversation(id="revision-chat", user_id="u1", knowledge_id="k1",
                                created_at=NOW, updated_at=NOW))
            await db.commit()
        async with client as c:
            draft = (await c.post("/api/conversations/revision-chat/spj/draft")).json()
            url = f"/api/spj/drafts/{draft['id']}"
            request = {"instruction": "Perbaiki harga nota. NIP 001234567890123456. NIPH. 009876543."}
            current["id"] = "u2"
            assert (await c.post(f"{url}/suggest", json=request)).status_code == 404
            current["id"] = "u1"
            result = await c.post(f"{url}/suggest", json=request)
            assert result.status_code == 200, result.text
            proposal = result.json()
            assert proposal["changes"][0]["source"]["file_id"] == "f1"
            assert proposal["changes"][2]["after"] is False
            assert (await c.get(url)).json() == draft

            payload = {**proposal["patch"], "revision": proposal["revision"]}
            saved = await c.patch(url, json=payload)
            assert saved.status_code == 200, saved.text
            assert saved.json()["fields"]["purpose"] == "Pembelian kertas"
            assert saved.json()["fields"]["lines"][0]["line_total"] == 12500
            assert (await c.patch(url, json=payload)).status_code == 409

    asyncio.run(run())
