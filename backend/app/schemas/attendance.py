from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.meals import MealType

AttendanceSource = Literal["swipe", "manual", "adjusted"]
VerificationStatus = Literal["verified", "pending", "revoked"]
SwipeExceptionStatus = Literal["failed", "unmapped"]
SwipeResolutionStatus = Literal["pending", "reconciled", "dismissed"]


class SwipeImportItem(BaseModel):
    """Single RFID swipe event submitted for batch reconciliation."""

    card_uid: str = Field(min_length=1, max_length=64, description="RFID card UID")
    session_id: int = Field(ge=1, description="Target meal session ID")
    swiped_at: datetime | None = Field(default=None, description="Event timestamp (defaults to now)")
    source: str = Field(default="rfid_kiosk", min_length=1, max_length=32)
    reader_status: Literal["ok", "failed"] = Field(
        default="ok", description="Hardware reader outcome"
    )
    reason: str | None = Field(default=None, max_length=255)

    @field_validator("card_uid", "source")
    @classmethod
    def strip_required(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Field cannot be blank")
        return stripped


class SwipeImportRequest(BaseModel):
    """Batch of RFID swipe events."""

    events: list[SwipeImportItem] = Field(min_length=1, max_length=1000)


class SwipeEventSummaryItem(BaseModel):
    """Summary of a persisted raw swipe event."""

    id: int
    card_reference: str | None
    student_id: int | None
    session_id: int | None
    status: str
    reason: str | None
    swiped_at: datetime

    model_config = ConfigDict(from_attributes=True)


class SwipeImportResponse(BaseModel):
    """Batch reconciliation summary for imported swipe events."""

    received: int
    accepted: int
    failed: int
    duplicate: int
    unmapped: int
    attendance_records_created: int
    events: list[SwipeEventSummaryItem]


class AttendanceStudentInfo(BaseModel):
    """Minimal student info included in attendance listings."""

    id: int
    student_code: str
    name: str
    department: str
    year: int
    is_active: bool

    model_config = ConfigDict(from_attributes=True)


class AttendanceSessionInfo(BaseModel):
    """Minimal meal session info included in attendance listings."""

    id: int
    session_date: date
    meal_type: MealType

    model_config = ConfigDict(from_attributes=True)


class AttendanceAdjustmentResponse(BaseModel):
    """Audit trail entry for manual attendance additions or corrections."""

    id: int
    attendance_record_id: int
    adjusted_by_id: int
    action_type: str
    previous_status: str | None
    new_status: str
    reason: str
    adjusted_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AttendanceRecordResponse(BaseModel):
    """Canonical attendance record with student and meal session details."""

    id: int
    session_id: int
    student_id: int
    swipe_event_id: int | None
    source: AttendanceSource
    verification_status: VerificationStatus
    recorded_at: datetime
    created_at: datetime
    updated_at: datetime
    student: AttendanceStudentInfo
    session: AttendanceSessionInfo

    model_config = ConfigDict(from_attributes=True)


class AttendanceWithAuditResponse(AttendanceRecordResponse):
    """Attendance record including its adjustment audit trail."""

    adjustments: list[AttendanceAdjustmentResponse] = []


class ManualAttendanceRequest(BaseModel):
    """Payload for staff-verified manual attendance marking."""

    session_id: int = Field(ge=1)
    student_id: int = Field(ge=1)
    reason: str = Field(min_length=3, max_length=500)
    verification_status: Literal["verified", "pending"] = "verified"

    @field_validator("reason")
    @classmethod
    def strip_reason(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 3:
            raise ValueError("Reason must be at least 3 characters")
        return stripped


class AttendanceCorrectionRequest(BaseModel):
    """Payload for controlled attendance status correction with audit reason."""

    verification_status: VerificationStatus
    reason: str = Field(min_length=3, max_length=500)

    @field_validator("reason")
    @classmethod
    def strip_reason(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 3:
            raise ValueError("Reason must be at least 3 characters")
        return stripped


class SessionReconciliationItem(BaseModel):
    """Per-session swipe and attendance reconciliation metrics."""

    session_id: int
    session_date: date
    meal_type: MealType
    total_swipes: int
    accepted_swipes: int
    failed_swipes: int
    duplicate_swipes: int
    unmapped_swipes: int
    canonical_attendance: int
    manual_attendance: int
    unresolved_attempts: int


class ReconciliationReportResponse(BaseModel):
    """Overall and per-session swipe reconciliation report."""

    total_swipes: int
    accepted_swipes: int
    failed_swipes: int
    duplicate_swipes: int
    unmapped_swipes: int
    canonical_attendance: int
    manual_attendance: int
    unresolved_attempts: int
    sessions: list[SessionReconciliationItem]


class SessionAttendanceSummaryItem(BaseModel):
    """Per-session attendance totals."""

    session_id: int
    session_date: date
    meal_type: MealType
    total_attendance: int
    swipe_attendance: int
    manual_attendance: int
    adjusted_attendance: int


class AttendanceSummaryResponse(BaseModel):
    """Aggregated attendance summary by meal type and source."""

    total_unique_attendance: int
    breakfast_attendance: int
    lunch_attendance: int
    dinner_attendance: int
    swipe_attendance: int
    manual_attendance: int
    adjusted_attendance: int
    sessions: list[SessionAttendanceSummaryItem]


class SwipeResolverInfo(BaseModel):
    """Minimal staff/admin user info for swipe resolution audit."""

    id: int
    name: str
    email: str

    model_config = ConfigDict(from_attributes=True)


class SwipeExceptionResponse(BaseModel):
    """Failed or unmapped RFID swipe event with resolution audit details."""

    id: int
    card_reference: str | None
    student_id: int | None
    session_id: int | None
    status: str
    reason: str | None
    source: str
    swiped_at: datetime
    created_at: datetime
    resolution_status: SwipeResolutionStatus
    resolved_at: datetime | None
    resolved_by_id: int | None
    resolved_by: SwipeResolverInfo | None = None
    resolution_reason: str | None
    reconciled_attendance_id: int | None
    student: AttendanceStudentInfo | None = None
    session: AttendanceSessionInfo | None = None

    model_config = ConfigDict(from_attributes=True)


class SwipeExceptionResolveRequest(BaseModel):
    """Payload to resolve a failed/unmapped swipe by mapping a student."""

    student_id: int = Field(ge=1)
    verification_status: Literal["verified", "pending"] = "verified"
    reason: str = Field(min_length=3, max_length=500)

    @field_validator("reason")
    @classmethod
    def strip_reason(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 3:
            raise ValueError("Reason must be at least 3 characters")
        return stripped


class SwipeExceptionDismissRequest(BaseModel):
    """Payload to dismiss a failed/unmapped swipe with a mandatory reason."""

    reason: str = Field(min_length=3, max_length=500)

    @field_validator("reason")
    @classmethod
    def strip_reason(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 3:
            raise ValueError("Reason must be at least 3 characters")
        return stripped
