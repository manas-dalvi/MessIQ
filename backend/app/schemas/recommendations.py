from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.meals import MealType


class RecommendationGenerateRequest(BaseModel):
    """Parameters for generating session preparation recommendations."""

    buffer_percentage: Decimal = Field(
        default=Decimal("10.00"),
        ge=0,
        le=100,
        max_digits=5,
        decimal_places=2,
        description="Safety buffer percentage applied to historical expected demand",
    )


class RecommendationDishResult(BaseModel):
    """Per-dish outcome from recommendation generation."""

    session_menu_item_id: int
    menu_item_id: int
    menu_item_name: str
    status: Literal["generated", "updated", "insufficient_history"]
    recommendation_id: int | None = None
    recommended_quantity: Decimal | None = None
    unit: str | None = None
    buffer_percentage: Decimal | None = None
    historical_basis: str


class RecommendationGenerateResponse(BaseModel):
    """Summary of recommendation generation for a target meal session."""

    session_id: int
    session_date: date
    meal_type: MealType
    generated_count: int
    updated_count: int
    insufficient_history_count: int
    items: list[RecommendationDishResult]


class RecommendationDetailResponse(BaseModel):
    """Persisted preparation recommendation with calculation evidence."""

    id: int
    session_menu_item_id: int
    session_id: int
    session_date: date
    meal_type: MealType
    menu_item_id: int
    menu_item_name: str
    category: str
    recommended_quantity: Decimal
    unit: str
    actual_prepared_quantity: Decimal | None = None
    actual_unit: str | None = None
    buffer_percentage: Decimal
    historical_basis: str
    generated_at: datetime
    generated_by_id: int | None
