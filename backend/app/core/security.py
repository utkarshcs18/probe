"""Per-user session signing, IP hashing, and encrypted HttpOnly BYOK cookie storage."""

import base64
from dataclasses import dataclass
import hashlib
import hmac
import json
import secrets
from typing import Any

from cryptography.fernet import Fernet, InvalidToken
from fastapi import Request, Response

from backend.app.core.config import Settings

SESSION_COOKIE_NAME = "probe_sid"
BYOK_COOKIE_NAME = "probe_byok"
COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30  # 30 days


@dataclass
class UserKeys:
    """Decrypted transient BYOK credentials scoped strictly to the requesting user."""

    llm_provider: str = "openai"
    llm_api_key: str = ""
    llm_model: str = ""
    custom_base_url: str = ""
    tavily_api_key: str = ""


def _derive_fernet(secret: str) -> Fernet:
    digest = hashlib.sha256(f"probe-byok:{secret}".encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def _sign_session_id(session_id: str, secret: str) -> str:
    sig = hmac.new(
        secret.encode("utf-8"),
        session_id.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"{session_id}.{sig}"


def _verify_session_cookie(raw_value: str | None, secret: str) -> str | None:
    if not raw_value or "." not in raw_value:
        return None
    session_id, provided_sig = raw_value.rsplit(".", 1)
    if not session_id or len(session_id) < 16:
        return None
    expected_sig = hmac.new(
        secret.encode("utf-8"),
        session_id.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    if hmac.compare_digest(provided_sig, expected_sig):
        return session_id
    return None


def get_or_create_session_id(request: Request, response: Response, settings: Settings) -> str:
    """Return a verified session ID from the HttpOnly cookie, or mint a new signed one."""
    existing = _verify_session_cookie(request.cookies.get(SESSION_COOKIE_NAME), settings.session_secret)
    if existing:
        return existing

    new_id = secrets.token_urlsafe(24)
    signed = _sign_session_id(new_id, settings.session_secret)
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=signed,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=COOKIE_MAX_AGE_SECONDS,
        path="/",
    )
    return new_id


def hash_client_ip(request: Request, settings: Settings) -> str:
    """One-way keyed hash of client IP so raw IPs are never stored."""
    forwarded = request.headers.get("x-forwarded-for", "")
    client_ip = forwarded.split(",")[0].strip() if forwarded else (request.client.host if request.client else "unknown")
    return hmac.new(
        settings.session_secret.encode("utf-8"),
        f"ip:{client_ip}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def read_user_keys(request: Request, settings: Settings) -> UserKeys:
    """Decrypt the user's own HttpOnly BYOK cookie. Returns empty UserKeys if absent/invalid."""
    raw = request.cookies.get(BYOK_COOKIE_NAME)
    if not raw:
        return UserKeys()
    try:
        fernet = _derive_fernet(settings.session_secret)
        decrypted = fernet.decrypt(raw.encode("utf-8"))
        data: dict[str, Any] = json.loads(decrypted.decode("utf-8"))
    except (InvalidToken, ValueError, TypeError):
        return UserKeys()

    return UserKeys(
        llm_provider=str(data.get("llm_provider") or "openai").strip().lower(),
        llm_api_key=str(data.get("llm_api_key") or "").strip(),
        llm_model=str(data.get("llm_model") or "").strip(),
        custom_base_url=str(data.get("custom_base_url") or "").strip(),
        tavily_api_key=str(data.get("tavily_api_key") or "").strip(),
    )


def write_user_keys(response: Response, keys: UserKeys, settings: Settings) -> None:
    """Encrypt and store BYOK credentials in an HttpOnly cookie scoped only to this user."""
    payload = {
        "llm_provider": keys.llm_provider,
        "llm_api_key": keys.llm_api_key,
        "llm_model": keys.llm_model,
        "custom_base_url": keys.custom_base_url,
        "tavily_api_key": keys.tavily_api_key,
    }
    fernet = _derive_fernet(settings.session_secret)
    token = fernet.encrypt(json.dumps(payload).encode("utf-8")).decode("utf-8")
    response.set_cookie(
        key=BYOK_COOKIE_NAME,
        value=token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=COOKIE_MAX_AGE_SECONDS,
        path="/",
    )


def clear_user_keys(response: Response, settings: Settings) -> None:
    """Delete the user's BYOK cookie."""
    response.delete_cookie(
        key=BYOK_COOKIE_NAME,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )


def mask_key(key: str) -> str:
    """Return a safe masked preview of an API key, never exposing the secret."""
    clean = key.strip()
    if not clean:
        return ""
    if len(clean) <= 8:
        return "••••" + clean[-2:]
    prefix = clean[:3] if "-" in clean[:6] else ""
    return f"{prefix}••••{clean[-4:]}"
