import asyncio
from unittest.mock import AsyncMock

import pytest

from app.services.llm.base import LLMProviderError
from app.services.llm.receipt_vision import add_receipt_transcripts


@pytest.mark.parametrize("unsupported", [False, True])
def test_cited_receipt_transcription_preserves_printed_total(tmp_path, unsupported):
    path = tmp_path / "receipt.jpg"
    path.write_bytes(b"receipt")
    provider = AsyncMock()
    provider.complete_chat.return_value = (
        '{"rows":[{"description":"Styrofoam","qty":7,"unit_price":44000,"printed_total":44000}]}'
    )
    if unsupported:
        provider.complete_chat.side_effect = LLMProviderError("Image input unsupported", status_code=400)
    messages = [{"role": "user", "content": "Sources: [2] OCR text"}]

    asyncio.run(add_receipt_transcripts(provider, messages, [(2, "OCR text", "image/jpeg", path)]))

    sent = provider.complete_chat.call_args.kwargs["messages"][-1]["content"]
    assert sent[0]["text"] == "OCR text"
    assert sent[1]["image_url"]["url"] == "data:image/jpeg;base64,cmVjZWlwdA=="
    if unsupported:
        assert messages[-1]["content"] == "Sources: [2] OCR text"
    else:
        assert '<source id="2">' in messages[-1]["content"]
        assert '"printed_total": 44000' in messages[-1]["content"]
        assert '"computed_total": 308000' in messages[-1]["content"]
        assert '"needs_review": true' in messages[-1]["content"]
