from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

if TYPE_CHECKING:
    from app.models.menu import MealSession, MenuItem, SessionMenuItem
    from app.models.users import AdminUser, Student


class FoodProduction(Base):
    """Actual food quantity prepared and leftover for a session-menu item."""

    __tablename__ = "food_production"
    __table_args__ = (
        CheckConstraint("quantity_prepared >= 0", name="ck_food_production_prepared_nonneg"),
        CheckConstraint("leftover_quantity >= 0", name="ck_food_production_leftover_nonneg"),
        CheckConstraint(
            "leftover_quantity <= quantity_prepared",
            name="ck_food_production_leftover_le_prepared",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_menu_item_id: Mapped[int] = mapped_column(
        ForeignKey("session_menu_items.id", ondelete="RESTRICT"),
        nullable=False,
        unique=True,
        index=True,
    )
    quantity_prepared: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    leftover_quantity: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), default=Decimal("0.00"), nullable=False
    )
    unit: Mapped[str] = mapped_column(String(20), nullable=False)
    recorded_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("admin_users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    session_menu_item: Mapped["SessionMenuItem"] = relationship(back_populates="food_production")
    recorded_by: Mapped["AdminUser | None"] = relationship()


class Feedback(Base):
    """Student dish feedback for a meal session (one rating per student per dish per session)."""

    __tablename__ = "feedback"
    __table_args__ = (
        CheckConstraint("rating >= 1 AND rating <= 5", name="ck_feedback_rating_range"),
        UniqueConstraint(
            "student_id",
            "session_id",
            "menu_item_id",
            name="uq_feedback_student_session_item",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    session_id: Mapped[int] = mapped_column(
        ForeignKey("meal_sessions.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    menu_item_id: Mapped[int] = mapped_column(
        ForeignKey("menu_items.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    session_menu_item_id: Mapped[int | None] = mapped_column(
        ForeignKey("session_menu_items.id", ondelete="SET NULL"), nullable=True, index=True
    )
    rating: Mapped[int] = mapped_column(Integer, nullable=False)
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    submitted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    student: Mapped["Student"] = relationship(back_populates="feedback_entries")
    session: Mapped["MealSession"] = relationship()
    menu_item: Mapped["MenuItem"] = relationship()
    session_menu_item: Mapped["SessionMenuItem | None"] = relationship(
        back_populates="feedback_entries"
    )


class ProcurementRecord(Base):
    """Basic ingredient procurement records."""

    __tablename__ = "procurement_records"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="ck_procurement_records_quantity_pos"),
        CheckConstraint(
            "total_cost IS NULL OR total_cost >= 0",
            name="ck_procurement_records_cost_nonneg",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ingredient_name: Mapped[str] = mapped_column(String(150), nullable=False, index=True)
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3), nullable=False)
    unit: Mapped[str] = mapped_column(String(20), nullable=False)
    supplier: Mapped[str] = mapped_column(String(150), nullable=False)
    purchase_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    total_cost: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    recorded_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("admin_users.id", ondelete="SET NULL"), nullable=True
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    recorded_by: Mapped["AdminUser | None"] = relationship()


class PreparationRecommendation(Base):
    """Data-driven preparation quantity recommendations, distinct from actual production."""

    __tablename__ = "preparation_recommendations"
    __table_args__ = (
        CheckConstraint("recommended_quantity >= 0", name="ck_prep_rec_qty_nonneg"),
        CheckConstraint(
            "buffer_percentage >= 0 AND buffer_percentage <= 100",
            name="ck_prep_rec_buffer_range",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_menu_item_id: Mapped[int] = mapped_column(
        ForeignKey("session_menu_items.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    recommended_quantity: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    unit: Mapped[str] = mapped_column(String(20), nullable=False)
    buffer_percentage: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), default=Decimal("10.00"), nullable=False
    )
    historical_basis: Mapped[str] = mapped_column(Text, nullable=False)
    generated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    generated_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("admin_users.id", ondelete="SET NULL"), nullable=True
    )

    session_menu_item: Mapped["SessionMenuItem"] = relationship(
        back_populates="preparation_recommendations"
    )
    generated_by: Mapped["AdminUser | None"] = relationship()
