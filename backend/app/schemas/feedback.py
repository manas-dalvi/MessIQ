from datetime import date, datetime, time
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.meals import MealType


class FeedbackSubmitRequest(BaseModel):
    """Public student feedback submission payload (resolves student via student_code)."""

    student_code: str = Field(min_length=2, max_length=50, description="Unique student code")
    session_id: int = Field(ge=1, description="Meal session ID")
    menu_item_id: int = Field(ge=1, description="Menu item ID scheduled in the session")
    rating: int = Field(ge=1, le=5, description="Dish rating from 1 to 5")
    comment: str | None = Field(default=None, max_length=1000, description="Optional feedback comment")

    @field_validator("student_code")
    @classmethod
    def strip_student_code(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 2:
            raise ValueError("student_code cannot be blank")
        return stripped

    @field_validator("comment")
    @classmethod
    def strip_comment(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class FeedbackPublicResponse(BaseModel):
    """Minimal confirmation returned after public feedback submission."""

    id: int
    session_id: int
    menu_item_id: int
    rating: int
    comment: str | None
    submitted_at: datetime

    model_config = ConfigDict(from_attributes=True)


class FeedbackStudentInfo(BaseModel):
    """Non-sensitive student details for authorized staff feedback views."""

    id: int
    student_code: str
    name: str
    department: str
    year: int

    model_config = ConfigDict(from_attributes=True)


class FeedbackSessionInfo(BaseModel):
    """Meal session details for feedback views."""

    id: int
    session_date: date
    meal_type: MealType

    model_config = ConfigDict(from_attributes=True)


class FeedbackMenuItemInfo(BaseModel):
    """Menu item details for feedback views."""

    id: int
    name: str
    category: str

    model_config = ConfigDict(from_attributes=True)


class FeedbackResponse(BaseModel):
    """Detailed feedback record for authorized mess staff and administrators."""

    id: int
    student_id: int
    session_id: int
    menu_item_id: int
    session_menu_item_id: int | None
    rating: int
    comment: str | None
    submitted_at: datetime
    student: FeedbackStudentInfo
    session: FeedbackSessionInfo
    menu_item: FeedbackMenuItemInfo

    model_config = ConfigDict(from_attributes=True)


class RatingBucket(BaseModel):
    """Count and percentage for a rating value (1-5)."""

    rating: int
    count: int
    percentage: Decimal


class DishRatingSummary(BaseModel):
    """Aggregated feedback metrics per dish."""

    menu_item_id: int
    menu_item_name: str
    category: str
    response_count: int
    average_rating: Decimal


class MealFeedbackSummary(BaseModel):
    """Aggregated feedback metrics per meal type."""

    meal_type: MealType
    response_count: int
    average_rating: Decimal


class FeedbackSummaryResponse(BaseModel):
    """Overall and grouped student feedback analytics."""

    total_responses: int
    average_rating: Decimal | None
    unique_students_responded: int
    unique_sessions_covered: int
    rating_distribution: list[RatingBucket]
    by_dish: list[DishRatingSummary]
    by_meal: list[MealFeedbackSummary]


class EligibleDishItem(BaseModel):
    """Scheduled dish available for student feedback in an eligible meal session."""

    menu_item_id: int
    name: str
    category: str
    display_order: int
    already_submitted: bool


class EligibleMealSession(BaseModel):
    """Meal session in which the identified student has eligible attendance."""

    session_id: int
    session_date: date
    meal_type: MealType
    start_time: time | None
    end_time: time | None
    dishes: list[EligibleDishItem]


class EligibleSessionsResponse(BaseModel):
    """Non-sensitive eligible meal sessions for a student_code."""

    student_code: str
    sessions: list[EligibleMealSession]


class MenuAttendanceFeedbackItem(BaseModel):
    """Menu-item-wise attendance and feedback summary across served sessions."""

    menu_item_id: int
    menu_item_name: str
    category: str
    sessions_served: int
    total_attendance: int
    feedback_count: int
    response_rate_pct: Decimal
    average_rating: Decimal | None


class MenuAttendanceFeedbackResponse(BaseModel):
    """Combined menu-wise attendance and feedback summary report."""

    denominator_note: str = (
        "total_attendance sums non-revoked attendance across all meal sessions in which "
        "the dish was served; response_rate_pct = (feedback_count / total_attendance) * 100."
    )
    items: list[MenuAttendanceFeedbackItem]
