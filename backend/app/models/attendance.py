from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

if TYPE_CHECKING:
    from app.models.menu import MealSession
    from app.models.users import AdminUser, Student


class SwipeEvent(Base):
    """Immutable log of all raw swipe attempts (accepted, failed, duplicate, unmapped)."""

    __tablename__ = "swipe_events"
    __table_args__ = (
        CheckConstraint(
            "status IN ('accepted', 'failed', 'duplicate', 'unmapped')",
            name="ck_swipe_events_status",
        ),
        CheckConstraint(
            "resolution_status IN ('pending', 'reconciled', 'dismissed')",
            name="ck_swipe_events_resolution_status",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    student_id: Mapped[int | None] = mapped_column(
        ForeignKey("students.id", ondelete="SET NULL"), nullable=True, index=True
    )
    session_id: Mapped[int | None] = mapped_column(
        ForeignKey("meal_sessions.id", ondelete="SET NULL"), nullable=True, index=True
    )
    card_reference: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    swiped_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )
    source: Mapped[str] = mapped_column(String(32), default="rfid_kiosk", nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    resolution_status: Mapped[str] = mapped_column(
        String(20), default="pending", server_default="pending", nullable=False, index=True
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resolved_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("admin_users.id", ondelete="SET NULL"), nullable=True
    )
    resolution_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    reconciled_attendance_id: Mapped[int | None] = mapped_column(
        ForeignKey("attendance_records.id", ondelete="SET NULL"), nullable=True, index=True
    )

    student: Mapped["Student | None"] = relationship(back_populates="swipe_events")
    session: Mapped["MealSession | None"] = relationship(back_populates="swipe_events")
    resolved_by: Mapped["AdminUser | None"] = relationship(foreign_keys=[resolved_by_id])
    reconciled_attendance: Mapped["AttendanceRecord | None"] = relationship(
        foreign_keys=[reconciled_attendance_id]
    )


class AttendanceRecord(Base):
    """Canonical attendance record: at most one per student per meal session."""

    __tablename__ = "attendance_records"
    __table_args__ = (
        UniqueConstraint("session_id", "student_id", name="uq_attendance_records_session_student"),
        CheckConstraint(
            "source IN ('swipe', 'manual', 'adjusted')",
            name="ck_attendance_records_source",
        ),
        CheckConstraint(
            "verification_status IN ('verified', 'pending', 'revoked')",
            name="ck_attendance_records_verification",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[int] = mapped_column(
        ForeignKey("meal_sessions.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    swipe_event_id: Mapped[int | None] = mapped_column(
        ForeignKey("swipe_events.id", ondelete="SET NULL"), nullable=True
    )
    source: Mapped[str] = mapped_column(String(32), nullable=False)
    verification_status: Mapped[str] = mapped_column(
        String(32), default="verified", nullable=False
    )
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    session: Mapped["MealSession"] = relationship(back_populates="attendance_records")
    student: Mapped["Student"] = relationship(back_populates="attendance_records")
    swipe_event: Mapped["SwipeEvent | None"] = relationship(foreign_keys=[swipe_event_id])
    adjustments: Mapped[list["AttendanceAdjustment"]] = relationship(
        back_populates="attendance_record",
        order_by="AttendanceAdjustment.id.asc()",
    )


class AttendanceAdjustment(Base):
    """Audit trail of manual attendance additions and corrections."""

    __tablename__ = "attendance_adjustments"
    __table_args__ = (
        CheckConstraint(
            "action_type IN ('manual_add', 'status_correction', 'revoke', 'swipe_reconcile')",
            name="ck_attendance_adjustments_action",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    attendance_record_id: Mapped[int] = mapped_column(
        ForeignKey("attendance_records.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    adjusted_by_id: Mapped[int] = mapped_column(
        ForeignKey("admin_users.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    action_type: Mapped[str] = mapped_column(String(32), nullable=False)
    previous_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    new_status: Mapped[str] = mapped_column(String(32), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    adjusted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    attendance_record: Mapped["AttendanceRecord"] = relationship(back_populates="adjustments")
    adjusted_by: Mapped["AdminUser"] = relationship(
        back_populates="attendance_adjustments",
        foreign_keys=[adjusted_by_id],
    )
