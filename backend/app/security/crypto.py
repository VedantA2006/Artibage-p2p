"""Security helpers: Fernet encryption for local API credentials, log redaction, hashing."""
from __future__ import annotations

import base64
import hashlib
import re
from cryptography.fernet import Fernet
from app.config.settings import get_settings

_SECRET_PATTERNS = [
    re.compile(r"(api[_-]?key|secret|token|password|passphrase)\s*[:=]\s*['\"]?[^\s'\",}]+", re.I),
]


def _get_fernet() -> Fernet:
    raw = get_settings().resolved_secret_key().encode("utf-8")
    digest = hashlib.sha256(raw).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_secret(plaintext: str) -> str:
    if not plaintext:
        return ""
    return _get_fernet().encrypt(plaintext.encode("utf-8")).decode("utf-8")


def decrypt_secret(ciphertext: str) -> str:
    if not ciphertext:
        return ""
    return _get_fernet().decrypt(ciphertext.encode("utf-8")).decode("utf-8")


def redact_secrets(text: str) -> str:
    if not text:
        return text
    result = text
    for pat in _SECRET_PATTERNS:
        result = pat.sub(r"\1=***REDACTED***", result)
    return result


def mask_key(key: str) -> str:
    if not key:
        return ""
    if len(key) <= 6:
        return "*" * len(key)
    return f"{key[:3]}...{key[-3:]}"
