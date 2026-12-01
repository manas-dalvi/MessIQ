from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.meals import MealType

MeasurementUnit = Literal["kg", "liters", "portions"]


class FoodProductionCreate(BaseModel):
    """Payload to record food production for a session-menu assignment."""

    session_menu_item_id: int = Field(ge=1)
    prepared_quantity: Decimal = Field(ge=0, max_digits=10, decimal_places=2)
    leftover_quantity: Decimal = Field(
        default=Decimal("0.00"), ge=0, max_digits=10, decimal_places=2
    )
    unit: MeasurementUnit

    @model_validator(mode="after")
    def validate_leftover_not_exceeding_prepared(self) -> "FoodProductionCreate":
        if self.leftover_quantity > self.prepared_quantity:
            raise ValueError("leftover_quantity cannot exceed prepared_quantity")
        return self


class FoodProductionUpdate(BaseModel):
    """Permitted fields for updating a food production record."""

    prepared_quantity: Decimal | None = Field(
        default=None, ge=0, max_digits=10, decimal_places=2
    )
    leftover_quantity: Decimal | None = Field(
        default=None, ge=0, max_digits=10, decimal_places=2
    )
    unit: MeasurementUnit | None = None

    @model_validator(mode="after")
    def validate_fields(self) -> "FoodProductionUpdate":
        for fname in ("prepared_quantity", "leftover_quantity", "unit"):
            if fname in self.model_fields_set and getattr(self, fname) is None:
                raise ValueError(f"{fname} cannot be null")
        if (
            self.prepared_quantity is not None
            and self.leftover_quantity is not None
            and self.leftover_quantity > self.prepared_quantity
        ):
            raise ValueError("leftover_quantity cannot exceed prepared_quantity")
        return self


class ProductionMenuItemInfo(BaseModel):
    """Dish info included in production responses."""

    id: int
    name: str
    category: str

    model_config = ConfigDict(from_attributes=True)


class ProductionSessionInfo(BaseModel):
    """Meal session info included in production responses."""

    id: int
    session_date: date
    meal_type: MealType

    model_config = ConfigDict(from_attributes=True)


class FoodProductionResponse(BaseModel):
    """Food production record with derived waste metrics."""

    id: int
    session_menu_item_id: int
    prepared_quantity: Decimal
    leftover_quantity: Decimal
    estimated_consumed_quantity: Decimal
    waste_percentage: Decimal
    unit: str
    recorded_by_id: int | None
    created_at: datetime
    updated_at: datetime
    menu_item: ProductionMenuItemInfo
    session: ProductionSessionInfo


class UnitProductionSummary(BaseModel):
    """Unit-specific production and waste totals (never mixes incompatible units)."""

    unit: MeasurementUnit
    record_count: int
    prepared_quantity: Decimal
    leftover_quantity: Decimal
    estimated_consumed_quantity: Decimal
    consumption_estimate_note: str = (
        "Estimated as prepared_quantity minus recorded leftover_quantity (not directly measured)."
    )
    waste_percentage: Decimal
    total_session_attendance: int
    average_waste_per_attendee: Decimal | None


class DishWasteItem(BaseModel):
    """Dish-wise production and waste metrics for a single measurement unit.

    attendance_count sums non-revoked attendance across distinct meal sessions in which
    the dish has production records in this unit; waste_per_attendee = leftover / attendance_count.
    """

    menu_item_id: int
    menu_item_name: str
    category: str
    unit: MeasurementUnit
    record_count: int
    prepared_quantity: Decimal
    leftover_quantity: Decimal
    estimated_consumed_quantity: Decimal
    waste_percentage: Decimal
    attendance_count: int = 0
    waste_per_attendee: Decimal | None = None


class MealWasteItem(BaseModel):
    """Meal-wise production and waste metrics for a single measurement unit."""

    meal_type: MealType
    unit: MeasurementUnit
    record_count: int
    prepared_quantity: Decimal
    leftover_quantity: Decimal
    estimated_consumed_quantity: Decimal
    waste_percentage: Decimal
    attendance_count: int
    waste_per_attendee: Decimal | None


class ProductionSummaryResponse(BaseModel):
    """Production and waste summary grouped strictly by unit."""

    total_records: int
    by_unit: list[UnitProductionSummary]
    by_dish: list[DishWasteItem]
    by_meal: list[MealWasteItem]


class WasteReportResponse(BaseModel):
    """Food waste report grouped strictly by unit."""

    total_records: int
    by_unit: list[UnitProductionSummary]
    by_dish: list[DishWasteItem]
    by_meal: list[MealWasteItem]


ALLOWED_PROCUREMENT_UNITS: tuple[str, ...] = (
    "kg",
    "g",
    "liters",
    "ml",
    "pieces",
    "units",
    "bags",
    "packets",
    "boxes",
)


class ProcurementCreate(BaseModel):
    """Payload to record an ingredient procurement entry."""

    ingredient_name: str = Field(min_length=1, max_length=150)
    quantity: Decimal = Field(gt=0, max_digits=12, decimal_places=3)
    unit: str = Field(min_length=1, max_length=20)
    supplier: str | None = Field(default=None, max_length=150)
    purchase_date: date
    total_cost: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    notes: str | None = None

    @field_validator("ingredient_name")
    @classmethod
    def strip_required(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Field cannot be blank")
        return stripped

    @field_validator("unit")
    @classmethod
    def validate_unit(cls, value: str) -> str:
        normalized = value.strip().lower()
        if normalized not in ALLOWED_PROCUREMENT_UNITS:
            allowed = ", ".join(ALLOWED_PROCUREMENT_UNITS)
            raise ValueError(f"Unit must be one of: {allowed}")
        return normalized

    @field_validator("supplier", "notes")
    @classmethod
    def strip_optional(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class ProcurementUpdate(BaseModel):
    """Permitted fields for updating a procurement record."""

    ingredient_name: str | None = Field(default=None, min_length=1, max_length=150)
    quantity: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=3)
    unit: str | None = Field(default=None, min_length=1, max_length=20)
    supplier: str | None = Field(default=None, min_length=1, max_length=150)
    purchase_date: date | None = None
    total_cost: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    notes: str | None = None

    @field_validator("ingredient_name", "unit", "supplier")
    @classmethod
    def strip_optional_required(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("Field cannot be blank")
        return stripped

    @field_validator("notes")
    @classmethod
    def strip_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None

    @model_validator(mode="after")
    def reject_explicit_null_required_fields(self) -> "ProcurementUpdate":
        for fname in ("ingredient_name", "quantity", "unit", "supplier", "purchase_date"):
            if fname in self.model_fields_set and getattr(self, fname) is None:
                raise ValueError(f"{fname} cannot be null")
        return self


class ProcurementResponse(BaseModel):
    """Public procurement record representation."""

    id: int
    ingredient_name: str
    quantity: Decimal
    unit: str
    supplier: str
    purchase_date: date
    total_cost: Decimal | None
    recorded_by_id: int | None
    notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class IngredientProcurementSummary(BaseModel):
    """Ingredient procurement summary grouped by ingredient and unit."""

    ingredient_name: str
    unit: str
    record_count: int
    total_quantity: Decimal
    total_cost: Decimal | None


class SupplierProcurementSummary(BaseModel):
    """Supplier-wise procurement summary."""

    supplier: str
    record_count: int
    total_cost: Decimal | None


class DateProcurementSummary(BaseModel):
    """Date-wise procurement summary."""

    purchase_date: date
    record_count: int
    total_cost: Decimal | None


class ProcurementSummaryResponse(BaseModel):
    """Aggregated procurement summary without mixing incompatible quantity units."""

    total_records: int
    total_cost: Decimal | None
    by_ingredient: list[IngredientProcurementSummary]
    by_supplier: list[SupplierProcurementSummary]
    by_date: list[DateProcurementSummary]
