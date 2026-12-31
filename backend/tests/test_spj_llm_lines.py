"""LLM-proposed SPJ lines: code computes totals, rules are the fallback, receipts split into stores."""
from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import httpx
import pytest
from fastapi import HTTPException

from app.core.config import get_settings
from app.models.conversation import Conversation
from app.models.knowledge import Knowledge, KnowledgeFile
from app.models.spj_draft import SpjDraft
from app.services.spj_fields import extract_fields
from app.services.spj_lines import edit_package_lines
from app.services import spj_llm_lines
from app.services.spj_llm_lines import mask_receipt_text, parse_proposal
from tests.test_spj_draft import NOW, _file, _setup

RAJAWALI = "RAJAWALI DIGITAL\nTelp 08122804682\nSPANDUK CHINA SOLVENT 6/7.000 i o/\nUkhuran P: 1,8 mxbl:i\n“Tetal : 67."
MRDIY = "MR.D.I.Y\nJl. Sudirman 1\nA4 DOCUMENT FRAME 14 x 20.000 280.000\nTotal 280.000"
REPLIES = {
    "RAJAWALI": {"vendor": "Rajawali Digital",
                 "items": [{"desc": "Spanduk China Solvent 1,8 x 1 m", "qty": 1, "unit_price": 67000}]},
    "MR.D.I.Y": {"vendor": "MR.D.I.Y", "items": [{"desc": "A4 Document Frame", "qty": 14, "unit_price": 20000}]},
}


def _rules(text, file_id):
    return extract_fields(text, extraction_method="ocr:tesseract", file_id=file_id, min_confidence=0.5)


async def _chat_with(session, texts: dict[str, str]):
    async with session() as db:
        db.add(Knowledge(id="k_n", user_id="u1", name="Nota", created_at=NOW, updated_at=NOW))
        for position, (file_id, text) in enumerate(texts.items()):
            db.add(_file(file_id, "u1", {"text": text, "fields": _rules(text, file_id)}))
            db.add(KnowledgeFile(id=f"kf_{file_id}", knowledge_id="k_n", file_id=file_id, created_at=NOW + position))
        db.add(Conversation(id="chat-n", user_id="u1", knowledge_id="k_n", created_at=NOW, updated_at=NOW))
        await db.commit()


def _mock_llm(monkeypatch, reply):
    settings = get_settings()
    monkeypatch.setattr(settings, "llm_api_key", "test-key")
    monkeypatch.setattr(settings, "llm_base_url", "https://llm.test/v1")
    monkeypatch.setattr(settings, "llm_model", "test-model")
    prompts: list[str] = []
    original_post = httpx.AsyncClient.post

    async def post(self, url, *args, **kwargs):
        if str(url) != "https://llm.test/v1/chat/completions":
            return await original_post(self, url, *args, **kwargs)
        messages = kwargs["json"]["messages"]
        if not messages[0]["content"].startswith("You read one Indonesian shop receipt"):
            return httpx.Response(200, json={"choices": [{"message": {"content": '{"suggestions": {}}'}}]})
        prompts.append(messages[1]["content"])
        return httpx.Response(200, json={"choices": [{"message": {"content": reply(messages[1]["content"])}}]})

    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    return prompts


def _reply_for(text: str) -> str:
    return json.dumps(next(value for key, value in REPLIES.items() if text.startswith(key)))


def test_llm_lines_split_two_stores_with_code_totals(monkeypatch):
    async def run():
        client, _, session = await _setup()
        await _chat_with(session, {"n1": RAJAWALI, "n2": MRDIY})
        prompts = _mock_llm(monkeypatch, _reply_for)
        async with client as c:
            response = await c.post("/api/conversations/chat-n/spj/draft")
            assert response.status_code == 200, response.text
            body = response.json()
        fields = body["fields"]
        assert len(prompts) == 2 and all("08122804682" not in prompt for prompt in prompts)
        assert fields["vendor"] == "Rajawali Digital"
        assert [store["vendor"] for store in fields["additional_spby"]] == ["MR.D.I.Y"]
        first, second = fields["lines"]
        assert (first["line_total"], first["origin"], first["price_in_text"], first["spby_index"]) == (67000, "llm", False, 0)
        assert (second["qty"], second["unit_price"], second["line_total"]) == (14, 20000, 280000)
        assert (second["price_in_text"], second["spby_index"], second["file_id"]) == (True, 1, "n2")
        assert [group["spby_index"] for group in fields["photo_groups"]] == [0, 1]
        assert body["document_total_computed"] == 347000
    asyncio.run(run())


@pytest.mark.parametrize(("reply", "reason"), [
    ("not-json", "invalid_json"),
    ("{broken", "invalid_json"),
    (json.dumps({"vendor": "X", "items": [{"desc": "Frame", "qty": 1, "unit_price": 8122804682}]}), "schema"),
    (json.dumps({"vendor": "X", "items": [{"desc": "Frame", "qty": 0, "unit_price": 1}]}), "schema"),
    (json.dumps({"vendor": "X", "items": [{"desc": "Frame", "qty": "tujuh", "unit_price": 1}]}), "schema"),
    (json.dumps({"vendor": "X", "items": []}), "empty"),
])
def test_invalid_llm_reply_falls_back_to_rules(monkeypatch, reply, reason):
    async def run():
        client, _, session = await _setup()
        await _chat_with(session, {"n2": MRDIY})
        _mock_llm(monkeypatch, lambda _text: reply)
        async with client as c:
            fields = (await c.post("/api/conversations/chat-n/spj/draft")).json()["fields"]
        assert [(l["origin"], l["qty"], l["unit_price"]) for l in fields["lines"]] == [("rules", 14, 20000)]
        assert fields["vendor"] == "MR.D.I.Y"
        assert fields["line_proposals"] == [{"file_id": "n2", "status": "rules", "reason": reason}]
        assert reply not in json.dumps(fields)  # model output is never stored
    asyncio.run(run())


def test_lenient_llm_reply_is_accepted(monkeypatch):
    reply = (
        '```json\n{"vendor": "MR.D.I.Y", "currency": "IDR",\n "items": [{"desc": "KIKY CRAFT BAG TALI C LARGE", '
        '"qty": "7", "unit_price": "6.500", "total": "45.500"}]}\n```'
    )

    async def run():
        client, _, session = await _setup()
        await _chat_with(session, {"n2": MRDIY})
        _mock_llm(monkeypatch, lambda _text: reply)
        async with client as c:
            fields = (await c.post("/api/conversations/chat-n/spj/draft")).json()["fields"]
        assert [(l["origin"], l["desc"], l["qty"], l["unit_price"], l["line_total"]) for l in fields["lines"]] == [
            ("llm", "KIKY CRAFT BAG TALI C LARGE", 7, 6500, 45500)]
        assert fields["line_proposals"] == [{"file_id": "n2", "status": "llm"}]
    asyncio.run(run())


@pytest.mark.parametrize(("raw", "expected"), [
    ("45.500", 45500), ("45,500", 45500), ("Rp 45.500", 45500), ("Rp. 6.500", 6500), (6500.0, 6500), ("7", 7),
])
def test_rupiah_coercion(raw, expected):
    assert parse_proposal(json.dumps({"vendor": None, "items": [{"desc": "A", "qty": 1, "unit_price": raw}]})
                          ).items[0].unit_price == expected


def test_llm_lines_use_retrieval_text_but_rules_stay_raw(monkeypatch):
    raw = "MR.D.I.Y\nA4 DOCUMENT FRAME 14 x 20.000 280.000\nKIKY CRAFT BAG 7 x 6.5OO 45.5OO"
    corrected = raw.replace("6.5OO", "6.500").replace("45.5OO", "45.500")
    seen = []

    async def run():
        client, _, session = await _setup()
        async with session() as db:
            db.add(Knowledge(id="k_n", user_id="u1", name="Nota", created_at=NOW, updated_at=NOW))
            db.add(_file("n2", "u1", {"text": raw, "retrieval_text": corrected, "fields": _rules(raw, "n2")}))
            db.add(KnowledgeFile(id="kf_n2", knowledge_id="k_n", file_id="n2", created_at=NOW))
            db.add(Conversation(id="chat-n", user_id="u1", knowledge_id="k_n", created_at=NOW, updated_at=NOW))
            await db.commit()
        _mock_llm(monkeypatch, lambda text: seen.append(text) or "boom")
        async with client as c:
            fields = (await c.post("/api/conversations/chat-n/spj/draft")).json()["fields"]
        assert "45.500" in seen[0] and "45.5OO" not in seen[0]
        assert fields["line_proposals"][0]["reason"] == "invalid_json"
        assert any("6.5OO" in l["desc"] for l in fields["lines"])  # rules read the raw text
    asyncio.run(run())


def test_same_vendor_files_merge_into_one_store(monkeypatch):
    async def run():
        client, _, session = await _setup()
        await _chat_with(session, {"n2": MRDIY, "n3": MRDIY.replace("14 x", "2 x").replace("280.000", "40.000")})
        _mock_llm(monkeypatch, lambda _text: "not-json")
        async with client as c:
            fields = (await c.post("/api/conversations/chat-n/spj/draft")).json()["fields"]
        assert fields["additional_spby"] == []
        assert [l["spby_index"] for l in fields["lines"]] == [0, 0]
    asyncio.run(run())


def test_masking_keeps_amounts_and_removes_identifiers():
    masked = mask_receipt_text(
        "Spanduk 67.000\nFrame 14 x 20.000 280.000\nHP 0812 2804 682\nemail: toko@example.test\n"
        "ID 3201234567890123\nNPWP 01.234.567.8-901.000\nKepada: Budi\n"
    )
    assert "67.000" in masked and "280.000" in masked and "20.000" in masked
    for private in ("0812 2804 682", "toko@example.test", "3201234567890123", "01.234.567.8-901.000", "Budi"):
        assert private not in masked


def test_reextract_owner_conflicts_and_keeps_manual_rows(monkeypatch):
    async def run():
        client, current, session = await _setup()
        await _chat_with(session, {"n1": RAJAWALI, "n2": MRDIY})
        _mock_llm(monkeypatch, lambda _text: "not-json")
        async with client as c:
            draft = (await c.post("/api/conversations/chat-n/spj/draft")).json()
            lines = [*draft["fields"]["lines"],
                     {"source": "manual", "desc": "Ongkir", "qty": 1, "unit_price": 5000, "spby_index": 1}]
            saved = await c.patch(f"/api/spj/drafts/{draft['id']}", json={
                "revision": draft["revision"], "lines": lines, "details": {"activity": "Seminar"},
            })
            assert saved.status_code == 200, saved.text
            url = f"/api/spj/drafts/{draft['id']}/reextract"
            assert (await c.post(url, json={"revision": draft["revision"]})).status_code == 409
            prompts = _mock_llm(monkeypatch, _reply_for)
            current["id"] = "u2"
            assert (await c.post(url, json={"revision": saved.json()["revision"]})).status_code == 404
            current["id"] = "u1"
            redone = await c.post(url, json={"revision": saved.json()["revision"]})
            assert redone.status_code == 200, redone.text
            fields = redone.json()["fields"]
            assert len(prompts) == 2
            assert [(l["origin"] if l["source"] == "ocr" else "manual", l["spby_index"]) for l in fields["lines"]] == [
                ("llm", 0), ("llm", 1), ("manual", 1)]
            assert fields["activity"] == "Seminar"
            assert redone.json()["document_total_computed"] == 352000
            async with session() as db:
                stored = await db.get(SpjDraft, draft["id"])
                stored.confirmed = True
                await db.commit()
            assert (await c.post(url, json={"revision": redone.json()["revision"]})).status_code == 409
    asyncio.run(run())


def test_legacy_out_of_range_price_saves_as_null_and_errors_name_the_row():
    legacy = [{"source": "ocr", "desc": "SPANDUK", "qty": 1, "unit_price": 8122804682, "file_id": "n1"}]
    saved = edit_package_lines(legacy, [{"source": "ocr", "desc": "SPANDUK"}])
    assert saved[0]["unit_price"] is None
    resubmitted = edit_package_lines(legacy, [{"source": "ocr", "desc": "SPANDUK", "unit_price": None}])
    assert resubmitted[0]["unit_price"] is None and resubmitted[0].get("edited") is True
    with pytest.raises(HTTPException) as error:
        edit_package_lines(legacy, [{"source": "ocr", "desc": "SPANDUK CHINA", "unit_price": 8122804682}])
    assert error.value.detail.startswith("Barang 1 (SPANDUK CHINA): Harga satuan harus berupa bilangan bulat")


@pytest.mark.parametrize("text", ["Telp 08122804682", "No. Faktur 2026122800123", "“Tetal : 67.", "Totl 67.000"])
def test_parser_rejects_ids_and_fuzzy_footers(text):
    assert _rules(f"Kertas 2 x 1.000 2.000\n{text}", "f")["lines"][1:] == []


def test_parser_merges_fuzzy_size_line_and_reads_qty_price():
    lines = _rules("A4 DOCUMENT FRAME 14 x 20.000 280.000\nUkhuran P: 1,8 mxbl:i\nukran 2 m", "f")["lines"]
    assert len(lines) == 1
    assert (lines[0]["qty"], lines[0]["unit_price"], lines[0]["confidence"]) == (14, 20000, 0.9)
    assert lines[0]["desc"].endswith("Ukhuran P: 1,8 mxbl:i ukran 2 m")


@pytest.mark.parametrize("row", ["0 1 25000 25000", "Pensil 2B 0 12 2500 30000", "diskon 0 - 5000 5000"])
def test_masking_keeps_item_rows_with_zero_tokens(row):
    assert mask_receipt_text(row) == row


@pytest.mark.parametrize("row", [
    "TINTA HP 680 BLACK 1 x 150.000", "Cartridge HP 682 2 x 175.000 350.000", "Toner WA-12 1 x 90.000",
    "Tinta HP 02 Black 1 x 120.000", "Tinta HP 62 1 x 150.000",
])
def test_masking_keeps_hp_brand_item_rows(row):
    assert mask_receipt_text(row) == row


@pytest.mark.parametrize("line", [
    "HP 0812 2804 682", "HP: 0812-2804-682", "WA +62 812 2804 682", "Fax (0542) 761234", "Telp 0542 761234",
])
def test_masking_drops_labelled_phone_lines(line):
    assert mask_receipt_text(line) == ""


def test_masking_removes_labelled_and_unlabelled_phones():
    masked = mask_receipt_text(
        "HP 0812 2804 682\nWA: +62 812-2804-682\nTelp (0542) 761234\nHubungi 0812-2804-682\n"
        "HP: 0813-1111-2222\nFax (0541) 765432\n"
        "Spanduk 67.000\nFrame 14 x 20.000 280.000\nPensil 1 25000 25000\n"
    )
    for phone in ("0812 2804 682", "812-2804-682", "0812-2804-682", "761234", "0813-1111-2222", "765432"):
        assert phone not in masked
    assert "Hubungi [telp]" in masked
    for amount in ("67.000", "280.000", "25000"):
        assert amount in masked


def test_unexpected_provider_error_keeps_rule_lines(monkeypatch):
    # Capture the module logger directly: other suites reconfigure logging, which hides records from caplog.
    logged: list[str] = []
    monkeypatch.setattr(spj_llm_lines.log, "warning", lambda message, *args: logged.append(message % args))

    async def run():
        client, _, session = await _setup()
        await _chat_with(session, {"n1": RAJAWALI, "n2": MRDIY})
        settings = get_settings()
        monkeypatch.setattr(settings, "llm_api_key", "test-key")
        monkeypatch.setattr(settings, "llm_base_url", "https://llm.test/v1")
        monkeypatch.setattr(settings, "llm_model", "test-model")
        slot_calls = []
        original_post = httpx.AsyncClient.post

        async def post(self, url, *args, **kwargs):
            if str(url) != "https://llm.test/v1/chat/completions":
                return await original_post(self, url, *args, **kwargs)
            messages = kwargs["json"]["messages"]
            if not messages[0]["content"].startswith("You read one Indonesian shop receipt"):
                slot_calls.append(messages)
                return httpx.Response(200, json={"choices": [{"message": {"content": '{"suggestions": {}}'}}]})
            raise TimeoutError() if messages[1]["content"].startswith("RAJAWALI") else KeyError("choices")

        monkeypatch.setattr(httpx.AsyncClient, "post", post)
        async with client as c:
            response = await c.post("/api/conversations/chat-n/spj/draft")
        assert response.status_code == 200, response.text
        fields = response.json()["fields"]
        assert {line["origin"] for line in fields["lines"]} == {"rules"}
        assert fields["vendor"] == "RAJAWALI DIGITAL"
        assert [store["vendor"] for store in fields["additional_spby"]] == ["MR.D.I.Y"]
        assert [line["spby_index"] for line in fields["lines"] if line["file_id"] == "n2"] == [1]
        assert slot_calls, "slot suggestions must still run after a line-proposal failure"
        warnings = [message for message in logged if "fell back to rules" in message]
        assert sorted(warnings) == ["SPJ line proposal fell back to rules after KeyError (file n2)",
                                    "SPJ line proposal fell back to rules after TimeoutError (file n1)"]
    asyncio.run(run())


def test_reextract_keeps_roles_and_notes_for_live_files(monkeypatch):
    async def run():
        client, _, session = await _setup()
        await _chat_with(session, {"n1": RAJAWALI, "n2": MRDIY})
        _mock_llm(monkeypatch, lambda _text: "not-json")
        async with client as c:
            draft = (await c.post("/api/conversations/chat-n/spj/draft")).json()
            async with session() as db:
                stored = await db.get(SpjDraft, draft["id"])
                stored.fields = {**stored.fields,
                                 "evidence_roles": {"n1": "receipt", "n2": "receipt"},
                                 "evidence_notes": {"n1": "Nota spanduk", "n2": "Nota frame"}}
                await db.commit()
                removed = await db.get(KnowledgeFile, "kf_n2")
                await db.delete(removed)
                await db.commit()
            revision = (await c.get(f"/api/spj/drafts/{draft['id']}")).json()["revision"]
            redone = await c.post(f"/api/spj/drafts/{draft['id']}/reextract", json={"revision": revision})
            assert redone.status_code == 200, redone.text
            fields = redone.json()["fields"]
        assert fields["evidence_roles"] == {"n1": "receipt"}
        assert fields["evidence_notes"] == {"n1": "Nota spanduk"}
        assert {line["file_id"] for line in fields["lines"]} == {"n1"}
    asyncio.run(run())
