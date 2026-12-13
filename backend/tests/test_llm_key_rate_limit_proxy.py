from __future__ import annotations

import pytest
from fastapi import HTTPException, Request

from app.core import llm_key_rate_limit
from app.core.config import get_settings


def _request(peer: str, real_ip: str | None = None) -> Request:
    headers = [(b"x-real-ip", real_ip.encode())] if real_ip else []
    return Request({
        "type": "http", "method": "GET", "path": "/", "headers": headers,
        "client": (peer, 1234), "server": ("test", 80), "scheme": "http",
        "query_string": b"", "http_version": "1.1",
    })


def test_proxy_ip_is_ignored_unless_explicitly_trusted(monkeypatch):
    monkeypatch.setenv("LLM_KEY_RATE_LIMIT_REQUESTS", "10")
    monkeypatch.delenv("TRUST_PROXY_HEADERS", raising=False)
    get_settings.cache_clear()
    llm_key_rate_limit._windows.clear()

    for index in range(10):
        llm_key_rate_limit.limit_llm_key_request(
            _request("127.0.0.1", f"198.51.100.{index + 1}"), "admin", "public-key"
        )
    with pytest.raises(HTTPException) as limited:
        llm_key_rate_limit.limit_llm_key_request(
            _request("127.0.0.1", "203.0.113.9"), "admin", "public-key"
        )
    assert limited.value.status_code == 429

    monkeypatch.setenv("LLM_KEY_RATE_LIMIT_REQUESTS", "2")
    monkeypatch.setenv("TRUST_PROXY_HEADERS", "true")
    get_settings.cache_clear()
    llm_key_rate_limit._windows.clear()
    llm_key_rate_limit.limit_llm_key_request(
        _request("127.0.0.1", "198.51.100.1"), "admin", "public-key"
    )
    llm_key_rate_limit.limit_llm_key_request(
        _request("127.0.0.1", "198.51.100.2"), "admin", "public-key"
    )
    llm_key_rate_limit.limit_llm_key_request(
        _request("127.0.0.1"), "admin", "public-key"
    )
    llm_key_rate_limit.limit_llm_key_request(
        _request("127.0.0.2"), "admin", "public-key"
    )
    llm_key_rate_limit.limit_llm_key_request(
        _request("127.0.0.1"), "admin", "public-key"
    )
    with pytest.raises(HTTPException) as same_bucket:
        llm_key_rate_limit.limit_llm_key_request(
            _request("127.0.0.1"), "admin", "public-key"
        )
    assert same_bucket.value.status_code == 429
    llm_key_rate_limit._windows.clear()
    get_settings.cache_clear()
