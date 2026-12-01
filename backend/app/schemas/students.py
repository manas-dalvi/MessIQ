from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.common import normalize_and_validate_email


class StudentCreate(BaseModel):
    """Payload to register a new hostel student."""

    student_code: str = Field(min_length=2, max_length=50, description="Unique student identifier")
    name: str = Field(min_length=1, max_length=120, description="Full name of the student")
    department: str = Field(min_length=1, max_length=100, description="Academic department")
    year: int = Field(ge=1, le=6, description="Academic year (1-6)")
    email: str | None = Field(default=None, max_length=255, description="Unique student email")
    phone: str | None = Field(default=None, max_length=20, description="Contact phone number")
    card_uid: str | None = Field(default=None, max_length=64, description="Unique RFID card UID")
    is_active: bool = Field(default=True, description="Whether the student account is active")

    @field_validator("student_code", "name", "department")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Field cannot be blank")
        return stripped

    @field_validator("email")
    @classmethod
    def validate_optional_email(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        return normalize_and_validate_email(value)

    @field_validator("card_uid", "phone")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class StudentUpdate(BaseModel):
    """Permitted fields for updating a student record (PK cannot be modified)."""

    student_code: str | None = Field(default=None, min_length=2, max_length=50)
    name: str | None = Field(default=None, min_length=1, max_length=120)
    department: str | None = Field(default=None, min_length=1, max_length=100)
    year: int | None = Field(default=None, ge=1, le=6)
    email: str | None = Field(default=None, max_length=255)
    phone: str | None = Field(default=None, max_length=20)
    card_uid: str | None = Field(default=None, max_length=64)

    @field_validator("student_code", "name", "department")
    @classmethod
    def strip_optional_required_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("Field cannot be blank")
        return stripped

    @field_validator("email")
    @classmethod
    def validate_optional_email(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        return normalize_and_validate_email(value)

    @field_validator("card_uid", "phone")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class StudentStatusUpdate(BaseModel):
    """Payload to activate or deactivate a student account."""

    is_active: bool = Field(description="Target active status")


class StudentCardUpdate(BaseModel):
    """Payload to assign, replace, or clear a student's RFID card UID."""

    card_uid: str | None = Field(
        default=None,
        max_length=64,
        description="RFID card UID to assign, or null/empty to clear",
    )

    @field_validator("card_uid")
    @classmethod
    def strip_card_uid(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class StudentResponse(BaseModel):
    """Public student record representation."""

    id: int
    student_code: str
    card_uid: str | None
    name: str
    department: str
    year: int
    email: str | None
    phone: str | None
    is_active: bool
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
