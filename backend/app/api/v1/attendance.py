from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, case, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.api.deps import require_mess_staff
from app.database import get_db
from app.models.attendance import AttendanceAdjustment, AttendanceRecord, SwipeEvent
from app.models.menu import MealSession
from app.models.users import AdminUser, Student
from app.schemas.attendance import (
    AttendanceCorrectionRequest,
    AttendanceRecordResponse,
    AttendanceSource,
    AttendanceSummaryResponse,
    AttendanceWithAuditResponse,
    ManualAttendanceRequest,
    ReconciliationReportResponse,
    SessionAttendanceSummaryItem,
    SessionReconciliationItem,
    SwipeEventSummaryItem,
    SwipeExceptionDismissRequest,
    SwipeExceptionResolveRequest,
    SwipeExceptionResponse,
    SwipeExceptionStatus,
    SwipeImportRequest,
    SwipeImportResponse,
    SwipeResolutionStatus,
    VerificationStatus,
)
from app.schemas.common import PaginatedResponse
from app.schemas.meals import MealType

router = APIRouter(prefix="/attendance", tags=["Attendance"])


@router.post(
    "/swipes/import",
    response_model=SwipeImportResponse,
    status_code=status.HTTP_201_CREATED,
)
def import_swipes(
    payload: SwipeImportRequest,
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> SwipeImportResponse:
    """Import a batch of RFID swipe events and reconcile canonical attendance."""
    session_ids = {item.session_id for item in payload.events}
    card_uids = {item.card_uid for item in payload.events}

    sessions_by_id = {
        s.id: s
        for s in db.scalars(select(MealSession).where(MealSession.id.in_(session_ids))).all()
    }
    students_by_card = {
        st.card_uid: st
        for st in db.scalars(select(Student).where(Student.card_uid.in_(card_uids))).all()
        if st.card_uid is not None
    }

    existing_pairs = set(
        db.execute(
            select(AttendanceRecord.session_id, AttendanceRecord.student_id).where(
                AttendanceRecord.session_id.in_(session_ids)
            )
        ).all()
    )

    accepted_count = 0
    failed_count = 0
    duplicate_count = 0
    unmapped_count = 0
    attendance_created = 0
    persisted_events: list[SwipeEvent] = []

    try:
        for item in payload.events:
            swiped_at = item.swiped_at or datetime.now(timezone.utc)
            session_obj = sessions_by_id.get(item.session_id)
            student = students_by_card.get(item.card_uid)

            if session_obj is None:
                ev = SwipeEvent(
                    student_id=student.id if student else None,
                    session_id=None,
                    card_reference=item.card_uid,
                    swiped_at=swiped_at,
                    source=item.source,
                    status="failed",
                    reason=item.reason or f"Unknown meal session {item.session_id}",
                )
                db.add(ev)
                persisted_events.append(ev)
                failed_count += 1
                continue

            if student is None:
                ev = SwipeEvent(
                    student_id=None,
                    session_id=session_obj.id,
                    card_reference=item.card_uid,
                    swiped_at=swiped_at,
                    source=item.source,
                    status="unmapped",
                    reason=item.reason or "Unrecognized RFID card UID",
                )
                db.add(ev)
                persisted_events.append(ev)
                unmapped_count += 1
                continue

            if not student.is_active:
                ev = SwipeEvent(
                    student_id=student.id,
                    session_id=session_obj.id,
                    card_reference=item.card_uid,
                    swiped_at=swiped_at,
                    source=item.source,
                    status="failed",
                    reason=item.reason or "Inactive student account",
                )
                db.add(ev)
                persisted_events.append(ev)
                failed_count += 1
                continue

            if item.reader_status == "failed":
                ev = SwipeEvent(
                    student_id=student.id,
                    session_id=session_obj.id,
                    card_reference=item.card_uid,
                    swiped_at=swiped_at,
                    source=item.source,
                    status="failed",
                    reason=item.reason or "Kiosk reader failure",
                )
                db.add(ev)
                persisted_events.append(ev)
                failed_count += 1
                continue

            pair = (session_obj.id, student.id)
            if pair in existing_pairs:
                ev = SwipeEvent(
                    student_id=student.id,
                    session_id=session_obj.id,
                    card_reference=item.card_uid,
                    swiped_at=swiped_at,
                    source=item.source,
                    status="duplicate",
                    reason=item.reason or "Duplicate swipe for meal session",
                )
                db.add(ev)
                persisted_events.append(ev)
                duplicate_count += 1
                continue

            # Savepoint protects against concurrent duplicate inserts on uq_attendance_records_session_student
            try:
                with db.begin_nested():
                    ev = SwipeEvent(
                        student_id=student.id,
                        session_id=session_obj.id,
                        card_reference=item.card_uid,
                        swiped_at=swiped_at,
                        source=item.source,
                        status="accepted",
                        reason=item.reason,
                    )
                    db.add(ev)
                    db.flush()

                    att = AttendanceRecord(
                        session_id=session_obj.id,
                        student_id=student.id,
                        swipe_event_id=ev.id,
                        source="swipe",
                        verification_status="verified",
                        recorded_at=swiped_at,
                    )
                    db.add(att)
                    db.flush()
                existing_pairs.add(pair)
                persisted_events.append(ev)
                accepted_count += 1
                attendance_created += 1
            except IntegrityError:
                dup_ev = SwipeEvent(
                    student_id=student.id,
                    session_id=session_obj.id,
                    card_reference=item.card_uid,
                    swiped_at=swiped_at,
                    source=item.source,
                    status="duplicate",
                    reason="Concurrent duplicate swipe for meal session",
                )
                db.add(dup_ev)
                persisted_events.append(dup_ev)
                existing_pairs.add(pair)
                duplicate_count += 1

        db.commit()
        for ev in persisted_events:
            db.refresh(ev)
    except Exception:
        db.rollback()
        raise

    return SwipeImportResponse(
        received=len(payload.events),
        accepted=accepted_count,
        failed=failed_count,
        duplicate=duplicate_count,
        unmapped=unmapped_count,
        attendance_records_created=attendance_created,
        events=[SwipeEventSummaryItem.model_validate(ev) for ev in persisted_events],
    )


@router.get("", response_model=PaginatedResponse[AttendanceRecordResponse])
def list_attendance(
    session_id: int | None = Query(default=None, ge=1),
    session_date: date | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    meal_type: MealType | None = Query(default=None),
    student_id: int | None = Query(default=None, ge=1),
    source: AttendanceSource | None = Query(default=None),
    verification_status: VerificationStatus | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> PaginatedResponse[AttendanceRecordResponse]:
    """List canonical attendance records with filters and pagination."""
    stmt = (
        select(AttendanceRecord)
        .join(MealSession, AttendanceRecord.session_id == MealSession.id)
        .options(
            selectinload(AttendanceRecord.student),
            selectinload(AttendanceRecord.session),
        )
    )
    count_stmt = select(func.count(AttendanceRecord.id)).join(
        MealSession, AttendanceRecord.session_id == MealSession.id
    )

    filters = []
    if session_id is not None:
        filters.append(AttendanceRecord.session_id == session_id)
    if session_date is not None:
        filters.append(MealSession.session_date == session_date)
    if date_from is not None:
        filters.append(MealSession.session_date >= date_from)
    if date_to is not None:
        filters.append(MealSession.session_date <= date_to)
    if meal_type is not None:
        filters.append(MealSession.meal_type == meal_type)
    if student_id is not None:
        filters.append(AttendanceRecord.student_id == student_id)
    if source is not None:
        filters.append(AttendanceRecord.source == source)
    if verification_status is not None:
        filters.append(AttendanceRecord.verification_status == verification_status)

    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    total = int(db.scalar(count_stmt) or 0)
    rows = db.scalars(
        stmt.order_by(AttendanceRecord.recorded_at.desc(), AttendanceRecord.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return PaginatedResponse[AttendanceRecordResponse].create(
        items=[AttendanceRecordResponse.model_validate(row) for row in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.post(
    "/manual",
    response_model=AttendanceWithAuditResponse,
    status_code=status.HTTP_201_CREATED,
)
def mark_manual_attendance(
    payload: ManualAttendanceRequest,
    current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> AttendanceWithAuditResponse:
    """Manually mark attendance for a student and record an audit adjustment."""
    session_obj = db.scalar(select(MealSession).where(MealSession.id == payload.session_id))
    if session_obj is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Meal session not found")

    student = db.scalar(select(Student).where(Student.id == payload.student_id))
    if student is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found")

    if not student.is_active:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Cannot mark attendance for an inactive student",
        )

    existing = db.scalar(
        select(AttendanceRecord.id).where(
            AttendanceRecord.session_id == payload.session_id,
            AttendanceRecord.student_id == payload.student_id,
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Attendance already recorded for this student and meal session",
        )

    now = datetime.now(timezone.utc)
    record = AttendanceRecord(
        session_id=payload.session_id,
        student_id=payload.student_id,
        swipe_event_id=None,
        source="manual",
        verification_status=payload.verification_status,
        recorded_at=now,
    )
    db.add(record)
    try:
        db.flush()
        adjustment = AttendanceAdjustment(
            attendance_record_id=record.id,
            adjusted_by_id=current_user.id,
            action_type="manual_add",
            previous_status=None,
            new_status=payload.verification_status,
            reason=payload.reason,
            adjusted_at=now,
        )
        db.add(adjustment)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Attendance already recorded for this student and meal session",
        ) from exc

    loaded = db.scalar(
        select(AttendanceRecord)
        .options(
            selectinload(AttendanceRecord.student),
            selectinload(AttendanceRecord.session),
            selectinload(AttendanceRecord.adjustments),
        )
        .where(AttendanceRecord.id == record.id)
    )
    return AttendanceWithAuditResponse.model_validate(loaded)


@router.get("/reconciliation", response_model=ReconciliationReportResponse)
def get_reconciliation_report(
    session_id: int | None = Query(default=None, ge=1),
    session_date: date | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    meal_type: MealType | None = Query(default=None),
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> ReconciliationReportResponse:
    """Return swipe-to-attendance reconciliation metrics overall and per session."""
    sess_stmt = select(MealSession)
    sess_filters = []
    if session_id is not None:
        sess_filters.append(MealSession.id == session_id)
    if session_date is not None:
        sess_filters.append(MealSession.session_date == session_date)
    if date_from is not None:
        sess_filters.append(MealSession.session_date >= date_from)
    if date_to is not None:
        sess_filters.append(MealSession.session_date <= date_to)
    if meal_type is not None:
        sess_filters.append(MealSession.meal_type == meal_type)
    if sess_filters:
        sess_stmt = sess_stmt.where(*sess_filters)

    sessions = db.scalars(
        sess_stmt.order_by(MealSession.session_date.desc(), MealSession.id.asc())
    ).all()
    if not sessions:
        return ReconciliationReportResponse(
            total_swipes=0,
            accepted_swipes=0,
            failed_swipes=0,
            duplicate_swipes=0,
            unmapped_swipes=0,
            canonical_attendance=0,
            manual_attendance=0,
            unresolved_attempts=0,
            sessions=[],
        )

    s_ids = [s.id for s in sessions]

    swipe_rows = db.execute(
        select(
            SwipeEvent.session_id,
            func.count(SwipeEvent.id).label("total"),
            func.sum(case((SwipeEvent.status == "accepted", 1), else_=0)).label("accepted"),
            func.sum(case((SwipeEvent.status == "failed", 1), else_=0)).label("failed"),
            func.sum(case((SwipeEvent.status == "duplicate", 1), else_=0)).label("duplicate"),
            func.sum(case((SwipeEvent.status == "unmapped", 1), else_=0)).label("unmapped"),
            func.sum(
                case(
                    (
                        and_(
                            SwipeEvent.status.in_(("failed", "unmapped")),
                            SwipeEvent.resolution_status == "pending",
                        ),
                        1,
                    ),
                    else_=0,
                )
            ).label("unresolved"),
        )
        .where(SwipeEvent.session_id.in_(s_ids))
        .group_by(SwipeEvent.session_id)
    ).all()
    swipe_map = {r.session_id: r for r in swipe_rows}

    att_rows = db.execute(
        select(
            AttendanceRecord.session_id,
            func.count(AttendanceRecord.id).label("canonical"),
            func.sum(case((AttendanceRecord.source == "manual", 1), else_=0)).label("manual"),
        )
        .where(
            AttendanceRecord.session_id.in_(s_ids),
            AttendanceRecord.verification_status != "revoked",
        )
        .group_by(AttendanceRecord.session_id)
    ).all()
    att_map = {r.session_id: r for r in att_rows}

    session_items: list[SessionReconciliationItem] = []
    tot_sw = tot_acc = tot_fail = tot_dup = tot_unm = tot_can = tot_man = tot_unres = 0

    for s in sessions:
        sw = swipe_map.get(s.id)
        at = att_map.get(s.id)
        t_sw = int(sw.total or 0) if sw else 0
        acc = int(sw.accepted or 0) if sw else 0
        fail = int(sw.failed or 0) if sw else 0
        dup = int(sw.duplicate or 0) if sw else 0
        unm = int(sw.unmapped or 0) if sw else 0
        can = int(at.canonical or 0) if at else 0
        man = int(at.manual or 0) if at else 0
        unres = int(sw.unresolved or 0) if sw else 0

        session_items.append(
            SessionReconciliationItem(
                session_id=s.id,
                session_date=s.session_date,
                meal_type=s.meal_type,  # type: ignore[arg-type]
                total_swipes=t_sw,
                accepted_swipes=acc,
                failed_swipes=fail,
                duplicate_swipes=dup,
                unmapped_swipes=unm,
                canonical_attendance=can,
                manual_attendance=man,
                unresolved_attempts=unres,
            )
        )
        tot_sw += t_sw
        tot_acc += acc
        tot_fail += fail
        tot_dup += dup
        tot_unm += unm
        tot_can += can
        tot_man += man
        tot_unres += unres

    return ReconciliationReportResponse(
        total_swipes=tot_sw,
        accepted_swipes=tot_acc,
        failed_swipes=tot_fail,
        duplicate_swipes=tot_dup,
        unmapped_swipes=tot_unm,
        canonical_attendance=tot_can,
        manual_attendance=tot_man,
        unresolved_attempts=tot_unres,
        sessions=session_items,
    )


@router.get("/summary", response_model=AttendanceSummaryResponse)
def get_attendance_summary(
    session_date: date | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    meal_type: MealType | None = Query(default=None),
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> AttendanceSummaryResponse:
    """Return attendance summary aggregated by meal type, source, and session."""
    sess_stmt = select(MealSession)
    sess_filters = []
    if session_date is not None:
        sess_filters.append(MealSession.session_date == session_date)
    if date_from is not None:
        sess_filters.append(MealSession.session_date >= date_from)
    if date_to is not None:
        sess_filters.append(MealSession.session_date <= date_to)
    if meal_type is not None:
        sess_filters.append(MealSession.meal_type == meal_type)
    if sess_filters:
        sess_stmt = sess_stmt.where(*sess_filters)

    sessions = db.scalars(
        sess_stmt.order_by(MealSession.session_date.desc(), MealSession.id.asc())
    ).all()
    if not sessions:
        return AttendanceSummaryResponse(
            total_unique_attendance=0,
            breakfast_attendance=0,
            lunch_attendance=0,
            dinner_attendance=0,
            swipe_attendance=0,
            manual_attendance=0,
            adjusted_attendance=0,
            sessions=[],
        )

    s_ids = [s.id for s in sessions]
    att_rows = db.execute(
        select(
            AttendanceRecord.session_id,
            func.count(AttendanceRecord.id).label("total"),
            func.sum(case((AttendanceRecord.source == "swipe", 1), else_=0)).label("swipe"),
            func.sum(case((AttendanceRecord.source == "manual", 1), else_=0)).label("manual"),
            func.sum(case((AttendanceRecord.source == "adjusted", 1), else_=0)).label("adjusted"),
        )
        .where(
            AttendanceRecord.session_id.in_(s_ids),
            AttendanceRecord.verification_status != "revoked",
        )
        .group_by(AttendanceRecord.session_id)
    ).all()
    att_map = {r.session_id: r for r in att_rows}

    session_items: list[SessionAttendanceSummaryItem] = []
    tot_all = tot_b = tot_l = tot_d = tot_sw = tot_man = tot_adj = 0

    for s in sessions:
        at = att_map.get(s.id)
        tot = int(at.total or 0) if at else 0
        sw = int(at.swipe or 0) if at else 0
        man = int(at.manual or 0) if at else 0
        adj = int(at.adjusted or 0) if at else 0

        session_items.append(
            SessionAttendanceSummaryItem(
                session_id=s.id,
                session_date=s.session_date,
                meal_type=s.meal_type,  # type: ignore[arg-type]
                total_attendance=tot,
                swipe_attendance=sw,
                manual_attendance=man,
                adjusted_attendance=adj,
            )
        )
        tot_all += tot
        tot_sw += sw
        tot_man += man
        tot_adj += adj
        if s.meal_type == "breakfast":
            tot_b += tot
        elif s.meal_type == "lunch":
            tot_l += tot
        elif s.meal_type == "dinner":
            tot_d += tot

    return AttendanceSummaryResponse(
        total_unique_attendance=tot_all,
        breakfast_attendance=tot_b,
        lunch_attendance=tot_l,
        dinner_attendance=tot_d,
        swipe_attendance=tot_sw,
        manual_attendance=tot_man,
        adjusted_attendance=tot_adj,
        sessions=session_items,
    )


@router.patch("/{attendance_id}", response_model=AttendanceWithAuditResponse)
def correct_attendance(
    attendance_id: int,
    payload: AttendanceCorrectionRequest,
    current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> AttendanceWithAuditResponse:
    """Apply a controlled correction to an attendance record with an audit trail."""
    record = db.scalar(
        select(AttendanceRecord).where(AttendanceRecord.id == attendance_id)
    )
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Attendance record not found",
        )

    if record.verification_status == payload.verification_status:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Attendance record already has the requested verification status",
        )

    previous_status = record.verification_status
    action_type = "revoke" if payload.verification_status == "revoked" else "status_correction"

    record.verification_status = payload.verification_status
    record.source = "adjusted"

    adjustment = AttendanceAdjustment(
        attendance_record_id=record.id,
        adjusted_by_id=current_user.id,
        action_type=action_type,
        previous_status=previous_status,
        new_status=payload.verification_status,
        reason=payload.reason,
        adjusted_at=datetime.now(timezone.utc),
    )
    db.add(adjustment)
    db.commit()

    loaded = db.scalar(
        select(AttendanceRecord)
        .options(
            selectinload(AttendanceRecord.student),
            selectinload(AttendanceRecord.session),
            selectinload(AttendanceRecord.adjustments),
        )
        .where(AttendanceRecord.id == record.id)
    )
    return AttendanceWithAuditResponse.model_validate(loaded)


_SWIPE_EXCEPTION_LOAD_OPTIONS = (
    selectinload(SwipeEvent.student),
    selectinload(SwipeEvent.session),
    selectinload(SwipeEvent.resolved_by),
)


def _load_swipe_exception_or_404(db: Session, swipe_id: int) -> SwipeEvent:
    ev = db.scalar(
        select(SwipeEvent)
        .options(*_SWIPE_EXCEPTION_LOAD_OPTIONS)
        .where(SwipeEvent.id == swipe_id)
    )
    if ev is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Swipe event not found",
        )
    return ev


@router.get("/swipes/exceptions", response_model=PaginatedResponse[SwipeExceptionResponse])
def list_swipe_exceptions(
    session_id: int | None = Query(default=None, ge=1),
    session_date: date | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    meal_type: MealType | None = Query(default=None),
    status_filter: SwipeExceptionStatus | None = Query(default=None, alias="status"),
    resolution_status: SwipeResolutionStatus | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> PaginatedResponse[SwipeExceptionResponse]:
    """List failed and unmapped RFID swipe events with resolution status and filters."""
    stmt = (
        select(SwipeEvent)
        .outerjoin(MealSession, SwipeEvent.session_id == MealSession.id)
        .options(*_SWIPE_EXCEPTION_LOAD_OPTIONS)
    )
    count_stmt = select(func.count(SwipeEvent.id)).outerjoin(
        MealSession, SwipeEvent.session_id == MealSession.id
    )

    filters = [SwipeEvent.status.in_(("failed", "unmapped"))]
    if session_id is not None:
        filters.append(SwipeEvent.session_id == session_id)
    if session_date is not None:
        filters.append(MealSession.session_date == session_date)
    if date_from is not None:
        filters.append(MealSession.session_date >= date_from)
    if date_to is not None:
        filters.append(MealSession.session_date <= date_to)
    if meal_type is not None:
        filters.append(MealSession.meal_type == meal_type)
    if status_filter is not None:
        filters.append(SwipeEvent.status == status_filter)
    if resolution_status is not None:
        filters.append(SwipeEvent.resolution_status == resolution_status)

    stmt = stmt.where(*filters)
    count_stmt = count_stmt.where(*filters)

    total = int(db.scalar(count_stmt) or 0)
    rows = db.scalars(
        stmt.order_by(SwipeEvent.swiped_at.desc(), SwipeEvent.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return PaginatedResponse[SwipeExceptionResponse].create(
        items=[SwipeExceptionResponse.model_validate(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.post("/swipes/{swipe_id}/resolve", response_model=SwipeExceptionResponse)
def resolve_swipe_exception(
    swipe_id: int,
    payload: SwipeExceptionResolveRequest,
    current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> SwipeExceptionResponse:
    """Resolve a failed or unmapped swipe event by mapping/verifying a student."""
    ev = db.scalar(
        select(SwipeEvent)
        .where(SwipeEvent.id == swipe_id)
        .with_for_update()
    )
    if ev is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Swipe event not found")

    if ev.status not in ("failed", "unmapped"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Only failed or unmapped swipe events can be resolved",
        )

    if ev.resolution_status == "dismissed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Dismissed swipe event cannot be resolved",
        )

    if ev.resolution_status == "reconciled":
        linked = (
            db.scalar(
                select(AttendanceRecord).where(
                    AttendanceRecord.id == ev.reconciled_attendance_id
                )
            )
            if ev.reconciled_attendance_id is not None
            else None
        )
        if linked is not None and linked.student_id == payload.student_id:
            return SwipeExceptionResponse.model_validate(
                _load_swipe_exception_or_404(db, ev.id)
            )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Swipe event is already reconciled to a different student",
        )

    if ev.session_id is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Swipe event has no associated meal session",
        )

    session_obj = db.scalar(select(MealSession).where(MealSession.id == ev.session_id))
    if session_obj is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Meal session not found")

    student = db.scalar(select(Student).where(Student.id == payload.student_id))
    if student is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found")

    if not student.is_active:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Cannot resolve swipe for an inactive student",
        )

    existing_att = db.scalar(
        select(AttendanceRecord).where(
            AttendanceRecord.session_id == ev.session_id,
            AttendanceRecord.student_id == student.id,
        )
    )
    if existing_att is not None and existing_att.verification_status == "revoked":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Existing attendance record for this student and session is revoked",
        )

    now = datetime.now(timezone.utc)
    try:
        if existing_att is None:
            attendance_rec = AttendanceRecord(
                session_id=ev.session_id,
                student_id=student.id,
                swipe_event_id=ev.id,
                source="adjusted",
                verification_status=payload.verification_status,
                recorded_at=now,
            )
            db.add(attendance_rec)
            db.flush()
            db.add(
                AttendanceAdjustment(
                    attendance_record_id=attendance_rec.id,
                    adjusted_by_id=current_user.id,
                    action_type="swipe_reconcile",
                    previous_status=None,
                    new_status=payload.verification_status,
                    reason=payload.reason,
                    adjusted_at=now,
                )
            )
        else:
            attendance_rec = existing_att
            db.add(
                AttendanceAdjustment(
                    attendance_record_id=attendance_rec.id,
                    adjusted_by_id=current_user.id,
                    action_type="swipe_reconcile",
                    previous_status=attendance_rec.verification_status,
                    new_status=attendance_rec.verification_status,
                    reason=f"Linked swipe #{ev.id}: {payload.reason}",
                    adjusted_at=now,
                )
            )

        ev.resolution_status = "reconciled"
        ev.resolved_at = now
        ev.resolved_by_id = current_user.id
        ev.resolution_reason = payload.reason
        ev.reconciled_attendance_id = attendance_rec.id
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Attendance conflict while reconciling swipe event",
        ) from exc

    return SwipeExceptionResponse.model_validate(_load_swipe_exception_or_404(db, ev.id))


@router.post("/swipes/{swipe_id}/dismiss", response_model=SwipeExceptionResponse)
def dismiss_swipe_exception(
    swipe_id: int,
    payload: SwipeExceptionDismissRequest,
    current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> SwipeExceptionResponse:
    """Dismiss a failed or unmapped swipe event with a mandatory audit reason."""
    ev = db.scalar(
        select(SwipeEvent)
        .where(SwipeEvent.id == swipe_id)
        .with_for_update()
    )
    if ev is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Swipe event not found")

    if ev.status not in ("failed", "unmapped"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Only failed or unmapped swipe events can be dismissed",
        )

    if ev.resolution_status == "reconciled":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Reconciled swipe event cannot be dismissed",
        )

    if ev.resolution_status == "dismissed":
        return SwipeExceptionResponse.model_validate(_load_swipe_exception_or_404(db, ev.id))

    now = datetime.now(timezone.utc)
    ev.resolution_status = "dismissed"
    ev.resolved_at = now
    ev.resolved_by_id = current_user.id
    ev.resolution_reason = payload.reason
    db.commit()

    return SwipeExceptionResponse.model_validate(_load_swipe_exception_or_404(db, ev.id))
