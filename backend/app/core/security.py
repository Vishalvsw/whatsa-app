import base64
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Literal, Optional

import bcrypt
import jwt
from cryptography.fernet import Fernet, InvalidToken
from fastapi import status

from app.core.config import get_settings
from app.core.exceptions import AppException

_EPHEMERAL_DEV_ENCRYPTION_KEY = secrets.token_urlsafe(32)


def _get_fernet() -> Fernet:
    settings = get_settings()
    raw_key = settings.credentials_encryption_key.strip()
    if not raw_key:
        if settings.app_env.lower() == "production":
            raise RuntimeError("CREDENTIALS_ENCRYPTION_KEY must be configured in production.")
        raw_key = _EPHEMERAL_DEV_ENCRYPTION_KEY
    digest = hashlib.sha256(raw_key.encode("utf-8")).digest()
    fernet_key = base64.urlsafe_b64encode(digest)
    return Fernet(fernet_key)


def encrypt_secret(plaintext: str) -> str:
    return _get_fernet().encrypt(plaintext.encode("utf-8")).decode("utf-8")


def decrypt_secret(ciphertext: str) -> str:
    try:
        return _get_fernet().decrypt(ciphertext.encode("utf-8")).decode("utf-8")
    except InvalidToken as exc:
        raise AppException(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "Stored credential could not be decrypted.",
            code="CREDENTIAL_DECRYPT_FAILED",
        ) from exc


def mask_secret(secret: Optional[str]) -> Optional[str]:
    if not secret:
        return None
    cleaned = secret.strip()
    if len(cleaned) <= 8:
        return "*" * len(cleaned)
    return f"{cleaned[:4]}{'*' * min(12, len(cleaned) - 8)}{cleaned[-4:]}"


def verify_meta_signature(raw_body: bytes, signature_header: Optional[str], app_secret: str) -> bool:
    if not app_secret:
        return True
    if not signature_header or not signature_header.startswith("sha256="):
        return False
    expected = "sha256=" + hmac.new(
        app_secret.encode("utf-8"), raw_body, hashlib.sha256
    ).hexdigest()
    return hmac.compare_digest(expected, signature_header.strip())

ROLE_PERMISSIONS: dict[str, set[str]] = {
    "SUPER_ADMIN": {
        "workspace:read",
        "workspace:update",
        "team:invite",
        "team:manage",
        "contacts:read",
        "contacts:write",
        "templates:read",
        "templates:write",
        "campaigns:read",
        "campaigns:write",
        "campaigns:approve",
        "billing:manage",
        "audit:read",
        "platform:admin",
    },
    "BUSINESS_OWNER": {
        "workspace:read",
        "workspace:update",
        "team:invite",
        "team:manage",
        "contacts:read",
        "contacts:write",
        "templates:read",
        "templates:write",
        "campaigns:read",
        "campaigns:write",
        "campaigns:approve",
        "billing:manage",
        "audit:read",
    },
    "BUSINESS_ADMIN": {
        "workspace:read",
        "workspace:update",
        "team:invite",
        "team:manage",
        "contacts:read",
        "contacts:write",
        "templates:read",
        "templates:write",
        "campaigns:read",
        "campaigns:write",
        "campaigns:approve",
        "audit:read",
    },
    "CAMPAIGN_MANAGER": {
        "workspace:read",
        "contacts:read",
        "contacts:write",
        "templates:read",
        "templates:write",
        "campaigns:read",
        "campaigns:write",
        "campaigns:approve",
    },
    "AGENT": {"workspace:read", "contacts:read", "templates:read", "campaigns:read"},
    "VIEWER": {"workspace:read", "contacts:read", "templates:read", "campaigns:read"},
}


def has_permission(role: Optional[str], permission: str) -> bool:
    if not role:
        return False
    return permission in ROLE_PERMISSIONS.get(role, set())


def hash_password(password: str) -> str:
    raw_bytes = password.encode("utf-8")
    if len(raw_bytes) > 72:
        raw_bytes = hashlib.sha256(raw_bytes).hexdigest().encode("ascii")
    return bcrypt.hashpw(raw_bytes, bcrypt.gensalt(rounds=12)).decode("utf-8")


def verify_password(password: str, password_hash: Optional[str]) -> bool:
    if not password_hash:
        return False
    raw_bytes = password.encode("utf-8")
    if len(raw_bytes) > 72:
        raw_bytes = hashlib.sha256(raw_bytes).hexdigest().encode("ascii")
    try:
        return bcrypt.checkpw(raw_bytes, password_hash.encode("utf-8"))
    except ValueError:
        return False


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def parse_device_label(user_agent: Optional[str]) -> str:
    ua = (user_agent or "").lower()
    if not ua:
        return "API Client"
    if "mobile" in ua or "android" in ua or "iphone" in ua:
        return "Mobile Browser"
    if "postman" in ua or "curl" in ua or "httpx" in ua:
        return "API Client"
    return "Desktop Browser"


def create_access_token(
    user_id: str,
    session_id: str,
    workspace_id: Optional[str] = None,
) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    exp = now + timedelta(minutes=settings.access_token_expire_minutes)
    payload: dict[str, Any] = {
        "sub": user_id,
        "sid": session_id,
        "wid": workspace_id,
        "type": "access",
        "jti": secrets.token_hex(12),
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    return jwt.encode(payload, settings.effective_jwt_secret, algorithm=settings.jwt_algorithm)


def create_refresh_token(user_id: str, session_id: str) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    exp = now + timedelta(days=settings.refresh_token_expire_days)
    payload: dict[str, Any] = {
        "sub": user_id,
        "sid": session_id,
        "type": "refresh",
        "jti": secrets.token_hex(16),
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    return jwt.encode(payload, settings.effective_jwt_secret, algorithm=settings.jwt_algorithm)


def decode_jwt_token(
    token: str,
    expected_type: Literal["access", "refresh"] = "access",
) -> dict[str, Any]:
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.effective_jwt_secret,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "sid", "type", "exp"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise AppException(
            status.HTTP_401_UNAUTHORIZED,
            "Authentication token has expired.",
            code="TOKEN_EXPIRED",
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise AppException(
            status.HTTP_401_UNAUTHORIZED,
            "Invalid authentication token.",
            code="INVALID_TOKEN",
        ) from exc

    if payload.get("type") != expected_type:
        raise AppException(
            status.HTTP_401_UNAUTHORIZED,
            "Invalid token type.",
            code="INVALID_TOKEN_TYPE",
        )
    return payload
