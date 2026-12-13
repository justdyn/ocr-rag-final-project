"""RSA-OAEP ingress and AES-GCM envelope encryption for the shared LLM key."""

from __future__ import annotations

import base64
import hashlib
import os
import re
import time
from pathlib import Path
from typing import Any

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.core.config import Settings, get_settings

PROVIDER = "openai-compatible"
MAX_ENVELOPE_BYTES = 16 * 1024
MAX_KEY_BYTES = 4096
_NONCE_RE = re.compile(r"^[0-9a-f]{32}$")


class LlmKeyCryptoError(Exception):
    """Safe-to-return crypto or key configuration error."""


def browser_aad(provider: str, user_id: str) -> bytes:
    return f"llm_config|{provider}|{user_id}".encode("utf-8")


def stored_aad(row_id: str) -> bytes:
    return f"llm_config|{row_id}".encode("utf-8")


def wrapped_dek_aad(row_id: str, kek_id: str) -> bytes:
    return f"llm_config_dek|{row_id}|{kek_id}".encode("utf-8")


def _private_key(settings: Settings) -> rsa.RSAPrivateKey:
    value = settings.llm_key_rsa_private_key
    if not value or not settings.llm_key_rsa_kid:
        raise LlmKeyCryptoError("LLM key encryption is not configured.")
    try:
        pem = value.encode() if value.lstrip().startswith("-----BEGIN") else Path(value).read_bytes()
        key = serialization.load_pem_private_key(pem, password=None)
    except (OSError, TypeError, ValueError):
        raise LlmKeyCryptoError("LLM key encryption is not configured.") from None
    if not isinstance(key, rsa.RSAPrivateKey) or key.key_size < 2048:
        raise LlmKeyCryptoError("LLM key encryption is not configured.")
    return key


def _kek(settings: Settings) -> bytes:
    if not settings.llm_kek or not settings.llm_kek_id:
        raise LlmKeyCryptoError("LLM key storage encryption is not configured.")
    try:
        value = base64.b64decode(settings.llm_kek, validate=True)
    except (ValueError, TypeError):
        raise LlmKeyCryptoError("LLM key storage encryption is not configured.") from None
    if len(value) != 32:
        raise LlmKeyCryptoError("LLM key storage encryption is not configured.")
    return value


def public_key(settings: Settings | None = None) -> dict[str, str]:
    active = settings or get_settings()
    key = _private_key(active).public_key()
    der = key.public_bytes(
        serialization.Encoding.DER,
        serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    return {
        "kid": active.llm_key_rsa_kid or "",
        "publicKey": base64.b64encode(der).decode("ascii"),
    }


def nonce_digest(nonce: str) -> str:
    return hashlib.sha256(nonce.encode("ascii")).hexdigest()


def decrypt_browser_envelope(
    envelope: dict[str, Any], *, user_id: str, settings: Settings | None = None
) -> str:
    active = settings or get_settings()
    try:
        if envelope.get("provider") != PROVIDER:
            raise ValueError
        if envelope.get("kid") != active.llm_key_rsa_kid:
            raise ValueError
        timestamp = envelope.get("ts")
        if type(timestamp) is not int or abs(int(time.time() * 1000) - timestamp) > active.llm_envelope_ttl_seconds * 1000:
            raise ValueError
        nonce = envelope.get("nonce")
        if not isinstance(nonce, str) or not _NONCE_RE.fullmatch(nonce):
            raise ValueError
        wrapped_key = base64.b64decode(envelope["wrappedKey"], validate=True)
        iv = base64.b64decode(envelope["iv"], validate=True)
        ciphertext = base64.b64decode(envelope["ciphertext"], validate=True)
        if len(iv) != 12 or len(ciphertext) < 17 or len(ciphertext) > MAX_ENVELOPE_BYTES:
            raise ValueError
        key = _private_key(active).decrypt(
            wrapped_key,
            padding.OAEP(
                mgf=padding.MGF1(algorithm=hashes.SHA256()),
                algorithm=hashes.SHA256(),
                label=None,
            ),
        )
        if len(key) != 32:
            raise ValueError
        plaintext = AESGCM(key).decrypt(iv, ciphertext, browser_aad(PROVIDER, user_id))
        value = plaintext.decode("utf-8")
        if (
            not 8 <= len(plaintext) <= MAX_KEY_BYTES
            or not value.isascii()
            or value != value.strip()
            or any(ord(char) < 32 for char in value)
        ):
            raise ValueError
        return value
    except LlmKeyCryptoError:
        raise
    except (KeyError, TypeError, ValueError, InvalidTag, UnicodeDecodeError):
        raise LlmKeyCryptoError("Invalid or expired LLM key envelope.") from None


def encrypt_stored_key(
    plaintext: str, *, row_id: str, settings: Settings | None = None
) -> dict[str, Any]:
    active = settings or get_settings()
    kek = _kek(active)
    kek_id = active.llm_kek_id or ""
    dek = AESGCM.generate_key(bit_length=256)
    iv = os.urandom(12)
    encrypted = AESGCM(dek).encrypt(iv, plaintext.encode("utf-8"), stored_aad(row_id))
    wrap_iv = os.urandom(12)
    wrapped = AESGCM(kek).encrypt(wrap_iv, dek, wrapped_dek_aad(row_id, kek_id))
    return {
        "api_key_ciphertext": encrypted[:-16],
        "api_key_iv": iv,
        "api_key_auth_tag": encrypted[-16:],
        "api_key_wrapped_dek": wrap_iv + wrapped,
        "api_key_kek_id": kek_id,
        "api_key_last4": plaintext[-4:],
        "api_key_provider": PROVIDER,
    }


def decrypt_stored_key(
    record: Any, *, row_id: str, settings: Settings | None = None
) -> str:
    active = settings or get_settings()
    try:
        kek = _kek(active)
        if record["api_key_kek_id"] != active.llm_kek_id:
            raise LlmKeyCryptoError("LLM key storage encryption key is unavailable.")
        wrapped = record["api_key_wrapped_dek"]
        dek = AESGCM(kek).decrypt(
            wrapped[:12], wrapped[12:], wrapped_dek_aad(row_id, record["api_key_kek_id"])
        )
        ciphertext = record["api_key_ciphertext"] + record["api_key_auth_tag"]
        plaintext = AESGCM(dek).decrypt(
            record["api_key_iv"], ciphertext, stored_aad(row_id)
        )
        return plaintext.decode("utf-8")
    except LlmKeyCryptoError:
        raise
    except (KeyError, TypeError, ValueError, InvalidTag, UnicodeDecodeError):
        raise LlmKeyCryptoError("Stored LLM key cannot be decrypted.") from None


def encrypt_legacy_key(plaintext: str, *, row_id: str = "default") -> dict[str, Any]:
    """Migration entry point: encrypt legacy DB value without touching settings cache."""
    return encrypt_stored_key(plaintext, row_id=row_id, settings=get_settings())
