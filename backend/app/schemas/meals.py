from datetime import date, datetime, time
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.menu import MenuItemResponse

MealType = Literal["breakfast", "lunch", "dinner"]


class MealSessionCreate(BaseModel):
    """Payload to create a meal session."""

    session_date: date = Field(description="Calendar date of the meal session")
    meal_type: MealType = Field(description="Meal type: breakfast, lunch, or dinner")
    start_time: time | None = Field(default=None, description="Optional session start time")
    end_time: time | None = Field(default=None, description="Optional session end time")
    notes: str | None = Field(default=None, description="Optional session notes")

    @field_validator("notes")
    @classmethod
    def strip_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None

    @model_validator(mode="after")
    def validate_time_window(self) -> "MealSessionCreate":
        if self.start_time and self.end_time and self.end_time <= self.start_time:
            raise ValueError("end_time must be after start_time")
        return self


class MealSessionUpdate(BaseModel):
    """Permitted fields for updating a meal session."""

    session_date: date | None = None
    meal_type: MealType | None = None
    start_time: time | None = None
    end_time: time | None = None
    notes: str | None = None

    @field_validator("notes")
    @classmethod
    def strip_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None

    @model_validator(mode="after")
    def validate_fields(self) -> "MealSessionUpdate":
        if "session_date" in self.model_fields_set and self.session_date is None:
            raise ValueError("session_date cannot be null")
        if "meal_type" in self.model_fields_set and self.meal_type is None:
            raise ValueError("meal_type cannot be null")
        if self.start_time and self.end_time and self.end_time <= self.start_time:
            raise ValueError("end_time must be after start_time")
        return self


class MealSessionResponse(BaseModel):
    """Public meal session representation."""

    id: int
    session_date: date
    meal_type: MealType
    start_time: time | None
    end_time: time | None
    notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class SessionMenuAssignItem(BaseModel):
    """Single menu item assignment entry for a meal session."""

    menu_item_id: int = Field(ge=1, description="ID of an active menu item")
    display_order: int = Field(default=0, ge=0, description="Display order within the session")


class SessionMenuAssignRequest(BaseModel):
    """Payload to assign one or more menu items to a meal session."""

    items: list[SessionMenuAssignItem] = Field(min_length=1)

    @model_validator(mode="after")
    def ensure_unique_items_in_payload(self) -> "SessionMenuAssignRequest":
        ids = [entry.menu_item_id for entry in self.items]
        if len(ids) != len(set(ids)):
            raise ValueError("Duplicate menu_item_id values in request payload")
        return self


class SessionMenuItemResponse(BaseModel):
    """Scheduled dish entry for a meal session."""

    id: int
    session_id: int
    menu_item_id: int
    display_order: int
    created_at: datetime
    menu_item: MenuItemResponse

    model_config = ConfigDict(from_attributes=True)
