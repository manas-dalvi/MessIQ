from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.common import normalize_and_validate_email


class StaffCreate(BaseModel):
    """Admin-only payload to create a mess staff account (admin creation restricted)."""

    name: str = Field(min_length=1, max_length=120, description="Full name of the staff member")
    email: str = Field(min_length=3, max_length=255, description="Unique staff email address")
    password: str = Field(min_length=8, max_length=256, description="Initial password (min 8 chars)")
    role: Literal["mess_staff"] = Field(
        default="mess_staff",
        description="Only mess_staff accounts may be created via this endpoint",
    )
    is_active: bool = Field(default=True, description="Whether the account is active")

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Name cannot be blank")
        return stripped

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        return normalize_and_validate_email(value)


class StaffUpdate(BaseModel):
    """Permitted profile fields for updating a staff account (excludes password and role)."""

    name: str | None = Field(default=None, min_length=1, max_length=120)
    email: str | None = Field(default=None, min_length=3, max_length=255)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("Name cannot be blank")
        return stripped

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return normalize_and_validate_email(value)


class StaffStatusUpdate(BaseModel):
    """Payload to activate or deactivate a staff account."""

    is_active: bool = Field(description="Target active status")


class StaffRoleUpdate(BaseModel):
    """Payload to change a staff account's role."""

    role: Literal["admin", "mess_staff"] = Field(description="Target staff role")


class StaffResponse(BaseModel):
    """Public staff account representation (never exposes password_hash)."""

    id: int
    name: str
    email: str
    role: Literal["admin", "mess_staff"]
    is_active: bool
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
