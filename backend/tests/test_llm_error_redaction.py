from __future__ import annotations

import asyncio
import logging

import httpx
import pytest

from app.services.llm.base import LLMProviderError
from app.services.llm.openai_compatible import OpenAICompatibleProvider
from app.services.llm_config import ResolvedLLMSettings


@pytest.mark.parametrize("operation", ["complete", "catalog"])
def test_upstream_error_body_and_fake_key_never_enter_exception(operation, caplog):
    fake_key = "sk-upstream-response-secret-4812"
    caplog.set_level(logging.DEBUG)

    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, text=f"Unauthorized Authorization: Bearer {fake_key}")

    async def run() -> str:
        if operation == "complete":
            provider = OpenAICompatibleProvider(settings=ResolvedLLMSettings(
                api_key="test-key", base_url="https://api.example/v1", model="test",
                timeout_seconds=1, source="db",
            ))
            with pytest.raises(LLMProviderError) as error:
                await provider.complete_chat(messages=[])
        else:
            from app.services.llm import models_catalog

            with pytest.raises(LLMProviderError) as error:
                await models_catalog._fetch_upstream_all(
                    api_key="test-key", base_url="https://api.example/v1", timeout=1,
                )
        return str(error.value)

    # Use the mocked client without allowing the test to hit the network.
    from unittest.mock import patch

    real_async_client = httpx.AsyncClient
    with patch(
        "httpx.AsyncClient",
        side_effect=lambda *args, **kwargs: real_async_client(
            *args, transport=httpx.MockTransport(handler), **kwargs
        ),
    ):
        message = asyncio.run(run())
    assert "HTTP 401" in message
    assert fake_key not in message
    assert "Authorization" not in message
    assert fake_key not in caplog.text
    assert "Authorization" not in caplog.text
