"""ONLYOFFICE Office->PDF conversion: timeout, bounded retry, concurrency cap, content-hash cache."""

from __future__ import annotations

import hashlib
import json
import logging
import os
import threading
import time
from io import BytesIO
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import BadZipFile, ZipFile

import httpx
from jose import jwt

from app.core.config import get_settings

log = logging.getLogger(__name__)
_RETRYABLE_STATUS = {502, 503, 504}
_slots: threading.BoundedSemaphore | None = None
_slots_lock = threading.Lock()
_clock = time.time  # patched in tests


class PackageError(ValueError):
    pass


def _env_number(name: str, default, cast=int):
    try:
        return cast(os.getenv(name, "").strip() or default)
    except ValueError:
        return default


def _semaphore() -> threading.BoundedSemaphore:
    # Export runs in a worker thread (run_in_threadpool), so a thread semaphore, not asyncio's.
    global _slots
    with _slots_lock:
        if _slots is None:
            _slots = threading.BoundedSemaphore(max(1, _env_number("SPJ_ONLYOFFICE_CONCURRENCY", 2)))
        return _slots


def _digest(name: str, params: dict, content: bytes) -> str:
    """Hash document *content*: zip timestamps differ per build, so hash members, not raw bytes."""
    h = hashlib.sha256(json.dumps(params, sort_keys=True).encode())
    try:
        with ZipFile(BytesIO(content)) as archive:
            for member in sorted(archive.namelist()):
                h.update(member.encode())
                h.update(archive.read(member))
    except BadZipFile:
        h.update(content)
    return h.hexdigest()


def _evict(directory: Path) -> None:
    """Drop entries past the TTL, then oldest-used entries until under the size cap. Never raises."""
    cap = _env_number("SPJ_CONVERT_CACHE_MAX_MB", 500.0, float) * 1024 * 1024
    ttl = _env_number("SPJ_CONVERT_CACHE_TTL_H", 72.0, float) * 3600
    now, entries = _clock(), []
    for path in directory.glob("*.pdf"):  # *.tmp partials are not entries
        try:
            stat = path.stat()
        except OSError:
            continue
        entries.append((stat.st_mtime, stat.st_size, path))
    total = 0
    for mtime, size, path in sorted(entries, reverse=True):  # newest first
        total += size
        if now - mtime > ttl or total > cap:
            total -= size
            try:
                path.unlink()
            except OSError:
                pass


def _cache_put(path: Path, pdf: bytes) -> None:
    temp = None
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=path.parent, delete=False, suffix=".tmp") as file:
            temp = Path(file.name)
            file.write(pdf)
        temp.replace(path)
        os.utime(path, (_clock(), _clock()))  # mtime doubles as last-used for LRU + TTL
        _evict(path.parent)
    except OSError:
        log.warning("spj convert cache write failed", exc_info=True)  # cache is best-effort
    finally:
        if temp is not None:
            temp.unlink(missing_ok=True)


def _post(base: str, name: str, content: bytes, params: dict, timeout: float, retries: int) -> bytes:
    secret = os.getenv("SPJ_ONLYOFFICE_JWT_SECRET")
    data = {"token": jwt.encode({**params, "operation": "converter"}, secret, algorithm="HS256")} if secret else {
        "params": json.dumps(params),
    }
    for attempt in range(retries + 1):
        try:
            response = httpx.post(
                f"{base}/converter/from-file", data=data, files={"file": (name, content)},
                timeout=timeout, follow_redirects=False, trust_env=False,
            )
            if response.status_code in _RETRYABLE_STATUS and attempt < retries:
                raise httpx.TransportError(f"HTTP {response.status_code}")
            response.raise_for_status()
            return response.content
        except httpx.TransportError as exc:  # timeouts + connection errors + retryable 5xx
            if attempt >= retries:
                raise PackageError("Konverter Office tidak dapat dihubungi. Coba lagi.") from exc
            time.sleep(0.5 * 2**attempt)
        except httpx.HTTPError as exc:
            raise PackageError("Konverter Office tidak dapat dihubungi. Coba lagi.") from exc
    raise AssertionError("Unreachable")


def convert_office(name: str, content: bytes) -> BytesIO:
    base = os.getenv("SPJ_ONLYOFFICE_URL", "").strip().rstrip("/")
    if not base:
        raise PackageError("Konverter Office belum dikonfigurasi (SPJ_ONLYOFFICE_URL).")
    try:
        endpoint = httpx.URL(base)
    except httpx.InvalidURL as exc:
        raise PackageError("Alamat konverter Office tidak valid.") from exc
    if endpoint.scheme not in {"http", "https"} or endpoint.host not in {"127.0.0.1", "::1"}:
        raise PackageError("Konverter Office harus menggunakan alamat loopback lokal.")
    if endpoint.userinfo or endpoint.query or endpoint.fragment:
        raise PackageError("Alamat konverter Office tidak valid.")
    base = str(endpoint).rstrip("/")
    filetype = name.rsplit(".", 1)[1]
    params = {"filetype": filetype, "outputtype": "pdf", "title": name, "async": False}
    if filetype == "xlsx":
        params["spreadsheetLayout"] = {"ignorePrintArea": False, "fitToWidth": 1}
        params["region"] = "id-ID"  # template number formats follow the renderer locale: "Rp 124.950,-"
    cache = get_settings().data_dir / "spj-exports" / "convert-cache" / f"{_digest(name, params, content)}.pdf"
    try:
        cached = cache.read_bytes()
        if cached.startswith(b"%PDF-"):
            log.info("spj convert %s cache hit", name)
            os.utime(cache, (_clock(), _clock()))
            return BytesIO(cached)
    except OSError:
        pass
    timeout = _env_number("SPJ_ONLYOFFICE_TIMEOUT_S", 60.0, float)
    retries = max(0, _env_number("SPJ_ONLYOFFICE_RETRIES", 2))
    with _semaphore():
        started = time.perf_counter()
        pdf = _post(base, name, content, params, timeout, retries)
        log.info("spj convert %s took %.2fs", name, time.perf_counter() - started)
    if not pdf.startswith(b"%PDF-"):
        raise PackageError(f"Konverter Office gagal menghasilkan PDF untuk {name}.")
    _cache_put(cache, pdf)
    return BytesIO(pdf)
