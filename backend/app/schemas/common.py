import math
from typing import Generic, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


def normalize_and_validate_email(value: str) -> str:
    """Normalize whitespace/case and validate basic ``local@domain.tld`` email syntax."""
    normalized = value.strip().lower()
    local, sep, domain = normalized.partition("@")
    if not sep or not local or "." not in domain or any(ch.isspace() for ch in normalized):
        raise ValueError("Invalid email address format")
    return normalized


class PaginatedResponse(BaseModel, Generic[T]):
    """Standard paginated list response."""

    items: list[T]
    total: int = Field(ge=0)
    page: int = Field(ge=1)
    page_size: int = Field(ge=1)
    total_pages: int = Field(ge=0)

    @classmethod
    def create(cls, items: list[T], total: int, page: int, page_size: int) -> "PaginatedResponse[T]":
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        return cls(
            items=items,
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )
