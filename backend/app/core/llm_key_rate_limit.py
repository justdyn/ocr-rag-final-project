"""Small in-process limiter for admin LLM key operations."""

from __future__ import annotations

import time

from fastapi import HTTPException, Request

from app.core.config import get_settings

_windows: dict[tuple[str, str, str], tuple[int, int]] = {}


def limit_llm_key_request(request: Request, user_id: str, operation: str) -> None:
    settings = get_settings()
    limit = settings.llm_key_rate_limit_requests
    window = settings.llm_key_rate_limit_window_seconds
    now = time.monotonic()
    bucket = int(now // window)
    address = request.client.host if request.client else "unknown"
    if settings.trust_proxy_headers:
        address = request.headers.get("x-real-ip", "").split(",", 1)[0].strip() or address
    key = (operation, user_id, address)

    # Keep memory bounded when many clients send one request and never return.
    for identity, (started, _) in tuple(_windows.items()):
        if started < bucket:
            del _windows[identity]

    started, count = _windows.get(key, (bucket, 0))
    if started != bucket:
        started, count = bucket, 0
    if count >= limit:
        retry_after = max(1, int((bucket + 1) * window - now))
        raise HTTPException(
            status_code=429,
            detail="Too many requests",
            headers={"Retry-After": str(retry_after)},
        )
    _windows[key] = (started, count + 1)
