from __future__ import annotations

import pytest
from fastapi import HTTPException, Request

from app.core.config import get_settings
from app.core import llm_key_rate_limit


def _request(ip: str) -> Request:
    return Request({
        "type": "http", "method": "GET", "path": "/",
        "headers": [(b"x-real-ip", ip.encode())],
        "client": ("127.0.0.1", 1234), "server": ("test", 80),
    })


def test_fixed_window_limit_is_scoped_and_resets(monkeypatch):
    monkeypatch.setenv("LLM_KEY_RATE_LIMIT_REQUESTS", "1")
    monkeypatch.setenv("LLM_KEY_RATE_LIMIT_WINDOW_SECONDS", "60")
    monkeypatch.setenv("TRUST_PROXY_HEADERS", "true")
    get_settings.cache_clear()
    llm_key_rate_limit._windows.clear()
    now = [120.0]
    monkeypatch.setattr(llm_key_rate_limit.time, "monotonic", lambda: now[0])
    request = _request("192.0.2.7")

    llm_key_rate_limit.limit_llm_key_request(request, "admin-a", "submit")
    with pytest.raises(HTTPException) as rejected:
        llm_key_rate_limit.limit_llm_key_request(request, "admin-a", "submit")
    assert rejected.value.status_code == 429
    assert rejected.value.headers["Retry-After"] == "60"
    llm_key_rate_limit.limit_llm_key_request(_request("192.0.2.8"), "admin-a", "submit")
    llm_key_rate_limit.limit_llm_key_request(request, "admin-b", "submit")
    llm_key_rate_limit.limit_llm_key_request(request, "admin-a", "public-key")
    now[0] = 180.0
    llm_key_rate_limit.limit_llm_key_request(request, "admin-a", "submit")
    get_settings.cache_clear()
    llm_key_rate_limit._windows.clear()
