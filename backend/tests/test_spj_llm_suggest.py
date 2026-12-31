"""Automatic SPJ slot suggestions stay optional and never alter financial values."""
from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import httpx
import pytest

from app.core.config import get_settings
from app.models.conversation import Conversation
from app.models.file import File
from tests.test_spj_draft import NOW, _setup


def _is_line_call(kwargs) -> bool:
    return kwargs["json"]["messages"][0]["content"].startswith("You read one Indonesian shop receipt")


def test_create_draft_adds_valid_suggestions_without_sending_pii_or_amounts(monkeypatch):
    async def run():
        client, _, session = await _setup()
        async with session() as db:
            db.add(Conversation(id="chat-a", user_id="u1", knowledge_id="k1", created_at=NOW, updated_at=NOW))
            source = await db.get(File, "f1")
            source.data = {**source.data, "text": (
                "Nama kegiatan: Pelatihan Literasi Keuangan\n"
                "Kepada: Budi Santoso\nNIP: 1980123412341234\n"
                "Telepon: 081234567890\nEmail: budi@example.test\n"
                "Pembelian alat tulis Rp12.500\n"
            )}
            await db.commit()

        settings = get_settings()
        monkeypatch.setattr(settings, "llm_api_key", "test-key")
        monkeypatch.setattr(settings, "llm_base_url", "https://llm.test/v1")
        monkeypatch.setattr(settings, "llm_model", "test-model")
        calls = []
        original_post = httpx.AsyncClient.post

        async def post(self, url, *args, **kwargs):
            if str(url) == "https://llm.test/v1/chat/completions":
                if _is_line_call(kwargs):  # per-receipt line proposal; an off-schema reply falls back to rules
                    return httpx.Response(200, json={"choices": [{"message": {"content": "{}"}}]})
                calls.extend(kwargs["json"]["messages"])
                return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps({
                    "suggestions": {"activity": "Pelatihan Literasi Keuangan", "program": "Sistem Informasi"},
                })}}]})
            return await original_post(self, url, *args, **kwargs)

        monkeypatch.setattr(httpx.AsyncClient, "post", post)
        async with client as c:
            response = await c.post("/api/conversations/chat-a/spj/draft")
            assert response.status_code == 200, response.text
            fields = response.json()["fields"]
            assert fields["suggestions"] == {
                "activity": "Pelatihan Literasi Keuangan", "program": "Sistem Informasi",
            }
            assert fields["suggested_slots"] == fields["suggestions"]
            assert fields["lines"][0]["line_total"] == 10000
            assert len(calls) == 2
            prompt = calls[1]["content"]
            for private_value in ("Budi Santoso", "1980123412341234", "081234567890",
                                  "budi@example.test", "Rp12.500"):
                assert private_value not in prompt
            assert "Pelatihan Literasi Keuangan" in prompt

            async def save(draft, activity):
                return await c.patch(f"/api/spj/drafts/{draft['id']}", json={
                    "revision": draft["revision"], "lines": draft["fields"]["lines"],
                    "details": {"activity": activity, "program": "Sistem Informasi"},
                })

            saved = await save(response.json(), "Pelatihan Literasi Keuangan")
            assert saved.status_code == 200, saved.text
            reloaded = await c.get(f"/api/spj/drafts/{response.json()['id']}")
            assert reloaded.json()["fields"]["suggested_slots"] == fields["suggestions"]
            changed = await save(reloaded.json(), "Kegiatan pilihan petugas")
            assert changed.status_code == 200, changed.text
            assert changed.json()["fields"]["suggested_slots"] == {"program": "Sistem Informasi"}
            assert "suggestions" not in changed.json()["fields"]
    asyncio.run(run())


@pytest.mark.parametrize("failure", ["unconfigured", "invalid_json", "invalid_slot", "timeout"])
def test_suggestion_failure_does_not_fail_draft(monkeypatch, failure):
    async def run():
        client, _, session = await _setup()
        async with session() as db:
            db.add(Conversation(id="chat-a", user_id="u1", knowledge_id="k1", created_at=NOW, updated_at=NOW))
            await db.commit()

        settings = get_settings()
        monkeypatch.setattr(settings, "llm_api_key", None if failure == "unconfigured" else "test-key")
        monkeypatch.setattr(settings, "llm_base_url", "https://llm.test/v1")
        calls = 0
        original_post = httpx.AsyncClient.post

        async def post(self, url, *args, **kwargs):
            nonlocal calls
            if str(url) == "https://llm.test/v1/chat/completions" and _is_line_call(kwargs):
                return httpx.Response(200, json={"choices": [{"message": {"content": "{}"}}]})
            if str(url) == "https://llm.test/v1/chat/completions":
                calls += 1
                if failure == "timeout":
                    raise httpx.ReadTimeout("timeout")
                content = "not-json" if failure == "invalid_json" else json.dumps({
                    "suggestions": {"document_total_computed": "999999"},
                })
                return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})
            return await original_post(self, url, *args, **kwargs)

        monkeypatch.setattr(httpx.AsyncClient, "post", post)
        async with client as c:
            response = await c.post("/api/conversations/chat-a/spj/draft")
            assert response.status_code == 200, response.text
            fields = response.json()["fields"]
            assert fields.get("suggestions", {}) == {}
            assert fields["lines"][0]["line_total"] == 10000
            assert calls == (0 if failure == "unconfigured" else 1)
    asyncio.run(run())
