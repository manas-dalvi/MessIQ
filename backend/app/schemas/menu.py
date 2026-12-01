from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class MenuItemCreate(BaseModel):
    """Payload to create a new menu item."""

    name: str = Field(min_length=1, max_length=150, description="Unique dish name")
    category: str = Field(min_length=1, max_length=60, description="Dish category")
    description: str | None = Field(default=None, description="Optional dish description")
    is_active: bool = Field(default=True, description="Whether the dish is active")

    @field_validator("name", "category")
    @classmethod
    def strip_required(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Field cannot be blank")
        return stripped

    @field_validator("description")
    @classmethod
    def strip_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class MenuItemUpdate(BaseModel):
    """Permitted fields for updating a menu item."""

    name: str | None = Field(default=None, min_length=1, max_length=150)
    category: str | None = Field(default=None, min_length=1, max_length=60)
    description: str | None = Field(default=None)

    @field_validator("name", "category")
    @classmethod
    def strip_optional_required(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("Field cannot be blank")
        return stripped

    @field_validator("description")
    @classmethod
    def strip_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None

    @model_validator(mode="after")
    def reject_explicit_null_required_fields(self) -> "MenuItemUpdate":
        if "name" in self.model_fields_set and self.name is None:
            raise ValueError("name cannot be null")
        if "category" in self.model_fields_set and self.category is None:
            raise ValueError("category cannot be null")
        return self


class MenuItemStatusUpdate(BaseModel):
    """Payload to activate or deactivate a menu item."""

    is_active: bool = Field(description="Target active status")


class MenuItemResponse(BaseModel):
    """Public menu item representation."""

    id: int
    name: str
    category: str
    description: str | None
    is_active: bool
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
