from __future__ import annotations

import base64
import json
import os
import subprocess
import textwrap
import time

import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.core.config import Settings
from app.services.llm_key_crypto import (
    LlmKeyCryptoError,
    decrypt_browser_envelope,
    decrypt_stored_key,
    encrypt_stored_key,
    public_key,
)


@pytest.fixture
def crypto_settings() -> tuple[Settings, rsa.RSAPrivateKey]:
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pem = private_key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    ).decode()
    return Settings(
        llm_key_rsa_private_key=pem,
        llm_key_rsa_kid="test-rsa-v1",
        llm_kek=base64.b64encode(b"k" * 32).decode(),
        llm_kek_id="test-kek-v1",
        llm_envelope_ttl_seconds=120,
    ), private_key


def test_webcrypto_compatible_envelope_round_trips_and_stores_only_ciphertext(crypto_settings):
    settings, private_key = crypto_settings
    plaintext = "sk-test-secret-value-1234"
    user_id = "admin-1"
    provider = "openai-compatible"
    aes_key = AESGCM.generate_key(bit_length=256)
    iv = os.urandom(12)
    aad = f"llm_config|{provider}|{user_id}".encode()
    combined = AESGCM(aes_key).encrypt(iv, plaintext.encode(), aad)
    wrapped_key = private_key.public_key().encrypt(
        aes_key,
        padding.OAEP(
            mgf=padding.MGF1(algorithm=hashes.SHA256()),
            algorithm=hashes.SHA256(),
            label=None,
        ),
    )
    envelope = {
        "kid": "test-rsa-v1",
        "provider": provider,
        "wrappedKey": base64.b64encode(wrapped_key).decode(),
        "iv": base64.b64encode(iv).decode(),
        "ciphertext": base64.b64encode(combined).decode(),
        "ts": int(time.time() * 1000),
        "nonce": "a" * 32,
    }

    decrypted = decrypt_browser_envelope(envelope, user_id=user_id, settings=settings)
    stored = encrypt_stored_key(decrypted, row_id="default", settings=settings)

    assert stored["api_key_last4"] == "1234"
    assert plaintext.encode() not in stored["api_key_ciphertext"]
    assert decrypt_stored_key(stored, row_id="default", settings=settings) == plaintext


def test_crypto_secrets_are_excluded_from_settings_repr_and_serialization(crypto_settings):
    settings, _ = crypto_settings
    settings.llm_api_key = "env-secret-marker"
    assert "env-secret-marker" not in repr(settings)
    assert "llm_api_key" not in settings.model_dump()
    assert "llm_key_rsa_private_key" not in settings.model_dump()
    assert "llm_kek" not in settings.model_dump()


def test_missing_encryption_keys_fail_closed(crypto_settings):
    settings, _ = crypto_settings
    settings.llm_key_rsa_private_key = None
    with pytest.raises(LlmKeyCryptoError, match="not configured"):
        public_key(settings)
    settings, _ = crypto_settings
    settings.llm_kek = None
    with pytest.raises(LlmKeyCryptoError, match="not configured"):
        encrypt_stored_key("sk-test-secret-1234", row_id="default", settings=settings)


def test_node_webcrypto_envelope_decrypts_in_backend(crypto_settings):
    settings, private_key = crypto_settings
    public_der = private_key.public_key().public_bytes(
        serialization.Encoding.DER,
        serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    script = textwrap.dedent(
        """
        const { webcrypto } = require('node:crypto');
        (async () => {
          const input = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
          const pub = await webcrypto.subtle.importKey(
            'spki', Buffer.from(input.publicKey, 'base64'),
            { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['wrapKey']);
          const aes = await webcrypto.subtle.generateKey(
            { name: 'AES-GCM', length: 256 }, true, ['encrypt']);
          const iv = webcrypto.getRandomValues(new Uint8Array(12));
          const nonce = webcrypto.getRandomValues(new Uint8Array(16));
          const provider = 'openai-compatible';
          const aad = new TextEncoder().encode(`llm_config|${provider}|${input.userId}`);
          const [wrappedKey, ciphertext] = await Promise.all([
            webcrypto.subtle.wrapKey('raw', aes, pub, { name: 'RSA-OAEP' }),
            webcrypto.subtle.encrypt(
              { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
              aes, new TextEncoder().encode(input.plaintext))]);
          process.stdout.write(JSON.stringify({
            kid: input.kid, provider,
            wrappedKey: Buffer.from(wrappedKey).toString('base64'),
            iv: Buffer.from(iv).toString('base64'),
            ciphertext: Buffer.from(ciphertext).toString('base64'),
            ts: Date.now(), nonce: Buffer.from(nonce).toString('hex')
          }));
        })().catch(() => process.exit(1));
        """
    )
    plaintext = "sk-node-webcrypto-secret-9876"
    result = subprocess.run(
        ["node", "-e", script],
        input=json.dumps(
            {
                "publicKey": base64.b64encode(public_der).decode(),
                "userId": "admin-1",
                "kid": settings.llm_key_rsa_kid,
                "plaintext": plaintext,
            }
        ),
        text=True,
        capture_output=True,
        check=True,
    )
    envelope = json.loads(result.stdout)
    assert decrypt_browser_envelope(envelope, user_id="admin-1", settings=settings) == plaintext


@pytest.mark.parametrize(
    "change",
    ["wrong_aad_user", "tampered_ciphertext", "wrong_kid", "wrong_provider", "expired"],
)
def test_browser_envelope_rejects_invalid_binding_and_replay_inputs(
    crypto_settings, change: str
):
    settings, private_key = crypto_settings
    aes_key = AESGCM.generate_key(bit_length=256)
    iv = os.urandom(12)
    provider = "openai-compatible"
    aad = f"llm_config|{provider}|admin-1".encode()
    ciphertext = bytearray(AESGCM(aes_key).encrypt(iv, b"sk-test-secret-1234", aad))
    wrapped = private_key.public_key().encrypt(
        aes_key,
        padding.OAEP(
            mgf=padding.MGF1(algorithm=hashes.SHA256()),
            algorithm=hashes.SHA256(),
            label=None,
        ),
    )
    envelope = {
        "kid": "test-rsa-v1",
        "provider": provider,
        "wrappedKey": base64.b64encode(wrapped).decode(),
        "iv": base64.b64encode(iv).decode(),
        "ciphertext": base64.b64encode(ciphertext).decode(),
        "ts": int(time.time() * 1000),
        "nonce": "b" * 32,
    }
    if change == "wrong_aad_user":
        with pytest.raises(LlmKeyCryptoError):
            decrypt_browser_envelope(envelope, user_id="other-admin", settings=settings)
        return
    if change == "tampered_ciphertext":
        ciphertext[0] ^= 1
        envelope["ciphertext"] = base64.b64encode(ciphertext).decode()
    elif change == "wrong_kid":
        envelope["kid"] = "old-key"
    elif change == "wrong_provider":
        envelope["provider"] = "anthropic"
    elif change == "expired":
        envelope["ts"] -= 121_000

    with pytest.raises(LlmKeyCryptoError):
        decrypt_browser_envelope(envelope, user_id="admin-1", settings=settings)
