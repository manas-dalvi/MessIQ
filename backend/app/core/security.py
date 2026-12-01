import hashlib
import hmac
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from jwt import InvalidTokenError
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher

from app.config import settings

# Primary production password hasher: Argon2id with random per-password salts
_password_hasher = PasswordHash((Argon2Hasher(),))

VALID_ROLES = frozenset({"admin", "mess_staff"})


class TokenValidationError(Exception):
    """Raised when a JWT access token is invalid, expired, or malformed."""


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(plain_password)


def _verify_legacy_pbkdf2(plain_password: str, stored_hash: str) -> bool:
    """Verify legacy Phase 02E ``pbkdf2_sha256$<iter>$<salt_hex>$<hash_hex>`` hashes."""
    parts = stored_hash.split("$")
    if len(parts) != 4 or parts[0] != "pbkdf2_sha256":
        return False
    try:
        iterations = int(parts[1])
        salt = bytes.fromhex(parts[2])
        expected_dk = bytes.fromhex(parts[3])
    except ValueError:
        return False

    if iterations <= 0 or not salt or not expected_dk:
        return False

    actual_dk = hashlib.pbkdf2_hmac("sha256", plain_password.encode("utf-8"), salt, iterations)
    return hmac.compare_digest(actual_dk, expected_dk)


def verify_and_update_password(
    plain_password: str, stored_hash: str
) -> tuple[bool, str | None]:
    """Verify a password against Argon2id or legacy PBKDF2-HMAC-SHA256.

    Returns ``(is_valid, replacement_argon2_hash)``. When a legacy PBKDF2 hash
    or outdated Argon2 parameter set succeeds, a fresh Argon2id hash is returned
    so the caller can upgrade the stored hash transparently.
    """
    if not plain_password or not stored_hash:
        return False, None

    if stored_hash.startswith("pbkdf2_sha256$"):
        if _verify_legacy_pbkdf2(plain_password, stored_hash):
            return True, hash_password(plain_password)
        return False, None

    try:
        verified, updated_hash = _password_hasher.verify_and_update(plain_password, stored_hash)
        return verified, updated_hash
    except Exception:
        return False, None


def create_access_token(
    user_id: int,
    role: str,
    expires_delta: timedelta | None = None,
) -> tuple[str, int, datetime]:
    """Create a signed JWT access token containing user ID and role claims."""
    if role not in VALID_ROLES:
        raise ValueError(f"Unsupported role for JWT token: {role}")

    now = datetime.now(timezone.utc)
    delta = expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    expires_at = now + delta
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "role": role,
        "type": "access",
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    token = jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)
    return token, max(0, int(delta.total_seconds())), expires_at


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode and validate a JWT access token's signature, expiry, and claims."""
    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
            options={"require": ["sub", "role", "type", "exp"]},
        )
    except InvalidTokenError as exc:
        raise TokenValidationError("Invalid or expired access token") from exc

    if payload.get("type") != "access":
        raise TokenValidationError("Invalid token type")

    role = payload.get("role")
    if role not in VALID_ROLES:
        raise TokenValidationError("Invalid role claim")

    try:
        user_id = int(payload["sub"])
    except (TypeError, ValueError) as exc:
        raise TokenValidationError("Invalid subject claim") from exc

    return {"user_id": user_id, "role": role, "payload": payload}
