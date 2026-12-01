from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class LoginRequest(BaseModel):
    """Credentials payload for staff/admin login."""

    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=256)

    @field_validator("email")
    @classmethod
    def validate_email_format(cls, value: str) -> str:
        normalized = value.strip().lower()
        local, sep, domain = normalized.partition("@")
        if not sep or not local or "." not in domain or any(ch.isspace() for ch in normalized):
            raise ValueError("Invalid email address format")
        return normalized


class AuthenticatedUser(BaseModel):
    """Public representation of an authenticated AdminUser (never exposes password_hash)."""

    id: int
    email: str
    name: str
    role: Literal["admin", "mess_staff"]
    is_active: bool

    model_config = ConfigDict(from_attributes=True)


class TokenResponse(BaseModel):
    """Access token response returned on successful authentication."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int
    expires_at: datetime
    user: AuthenticatedUser


class LogoutResponse(BaseModel):
    """Stateless JWT logout confirmation."""

    message: str
    detail: str
