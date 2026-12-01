from datetime import date, datetime, time
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    Time,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

if TYPE_CHECKING:
    from app.models.attendance import AttendanceRecord, SwipeEvent
    from app.models.operations import Feedback, FoodProduction, PreparationRecommendation


class MealSession(Base):
    """Scheduled breakfast, lunch, or dinner session for a specific date."""

    __tablename__ = "meal_sessions"
    __table_args__ = (
        CheckConstraint(
            "meal_type IN ('breakfast', 'lunch', 'dinner')",
            name="ck_meal_sessions_meal_type",
        ),
        UniqueConstraint("session_date", "meal_type", name="uq_meal_sessions_date_type"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    meal_type: Mapped[str] = mapped_column(String(20), nullable=False)
    start_time: Mapped[time | None] = mapped_column(Time, nullable=True)
    end_time: Mapped[time | None] = mapped_column(Time, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    session_menu_items: Mapped[list["SessionMenuItem"]] = relationship(back_populates="session")
    swipe_events: Mapped[list["SwipeEvent"]] = relationship(back_populates="session")
    attendance_records: Mapped[list["AttendanceRecord"]] = relationship(back_populates="session")


class MenuItem(Base):
    """Master catalog of dishes served in the hostel mess."""

    __tablename__ = "menu_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(150), unique=True, index=True, nullable=False)
    category: Mapped[str] = mapped_column(String(60), index=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=text("true"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    session_menu_items: Mapped[list["SessionMenuItem"]] = relationship(back_populates="menu_item")


class SessionMenuItem(Base):
    """Association between a meal session and a menu item served in that session."""

    __tablename__ = "session_menu_items"
    __table_args__ = (
        UniqueConstraint("session_id", "menu_item_id", name="uq_session_menu_items_session_item"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[int] = mapped_column(
        ForeignKey("meal_sessions.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    menu_item_id: Mapped[int] = mapped_column(
        ForeignKey("menu_items.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    display_order: Mapped[int] = mapped_column(
        Integer, default=0, server_default=text("0"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    session: Mapped["MealSession"] = relationship(back_populates="session_menu_items")
    menu_item: Mapped["MenuItem"] = relationship(back_populates="session_menu_items")
    food_production: Mapped["FoodProduction | None"] = relationship(
        back_populates="session_menu_item"
    )
    feedback_entries: Mapped[list["Feedback"]] = relationship(
        back_populates="session_menu_item"
    )
    preparation_recommendations: Mapped[list["PreparationRecommendation"]] = relationship(
        back_populates="session_menu_item"
    )
