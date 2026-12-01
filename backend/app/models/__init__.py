"""SQLAlchemy ORM models for MessIQ.

Importing this package registers all 12 models on ``Base.metadata`` for Alembic discovery.
"""

from app.database import Base
from app.models.attendance import AttendanceAdjustment, AttendanceRecord, SwipeEvent
from app.models.menu import MealSession, MenuItem, SessionMenuItem
from app.models.operations import (
    Feedback,
    FoodProduction,
    PreparationRecommendation,
    ProcurementRecord,
)
from app.models.users import AdminUser, Student

__all__ = [
    "Base",
    "AdminUser",
    "Student",
    "MealSession",
    "MenuItem",
    "SessionMenuItem",
    "SwipeEvent",
    "AttendanceRecord",
    "AttendanceAdjustment",
    "FoodProduction",
    "Feedback",
    "ProcurementRecord",
    "PreparationRecommendation",
]
