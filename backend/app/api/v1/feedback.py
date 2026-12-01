from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.api.deps import require_mess_staff
from app.config import settings
from app.core.rate_limit import (
    enforce_feedback_lookup_rate_limit,
    enforce_feedback_submit_rate_limit,
)
from app.database import get_db
from app.models.attendance import AttendanceRecord
from app.models.menu import MealSession, MenuItem, SessionMenuItem
from app.models.operations import Feedback
from app.models.users import AdminUser, Student
from app.schemas.common import PaginatedResponse
from app.schemas.feedback import (
    DishRatingSummary,
    EligibleDishItem,
    EligibleMealSession,
    EligibleSessionsResponse,
    FeedbackPublicResponse,
    FeedbackResponse,
    FeedbackSubmitRequest,
    FeedbackSummaryResponse,
    MealFeedbackSummary,
    MenuAttendanceFeedbackItem,
    MenuAttendanceFeedbackResponse,
    RatingBucket,
)
from app.schemas.meals import MealType

router = APIRouter(prefix="/feedback", tags=["Feedback"])

PUBLIC_ELIGIBILITY_ERROR = "Unable to verify feedback eligibility for this request"


def _quantize_2(val: Decimal) -> Decimal:
    return val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


@router.get("/eligible-sessions", response_model=EligibleSessionsResponse)
def list_eligible_sessions(
    student_code: str = Query(min_length=2, max_length=50, description="Unique student code"),
    _rate_limit: None = Depends(enforce_feedback_lookup_rate_limit),
    db: Session = Depends(get_db),
) -> EligibleSessionsResponse:
    """Public read-only lookup of recent eligible meal sessions by student_code.

    Note: Student-code lookup is a lightweight convenience check and not strong
    identity authentication. Results are restricted to a recent feedback window
    and a small session cap, and generic errors are returned to avoid account
    enumeration.
    """
    normalized_code = student_code.strip()
    if len(normalized_code) < 2:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="student_code cannot be blank",
        )

    student = db.scalar(select(Student).where(Student.student_code == normalized_code))
    if student is None or not student.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=PUBLIC_ELIGIBILITY_ERROR,
        )

    tz = ZoneInfo(settings.APP_TIMEZONE)
    now_local = datetime.now(tz)
    window_hours = max(1, settings.FEEDBACK_WINDOW_HOURS)
    cutoff_dt = now_local - timedelta(hours=window_hours)
    min_date = cutoff_dt.date()
    max_date = now_local.date()
    max_sessions = max(1, min(settings.FEEDBACK_MAX_ELIGIBLE_SESSIONS, 10))

    candidate_sessions = db.scalars(
        select(MealSession)
        .join(AttendanceRecord, AttendanceRecord.session_id == MealSession.id)
        .where(
            AttendanceRecord.student_id == student.id,
            AttendanceRecord.verification_status != "revoked",
            MealSession.session_date >= min_date,
            MealSession.session_date <= max_date,
        )
        .order_by(MealSession.session_date.desc(), MealSession.id.desc())
        .limit(max_sessions * 2)
    ).all()

    sessions: list[MealSession] = []
    for sess in candidate_sessions:
        if sess.session_date == min_date and sess.end_time is not None:
            session_end_dt = datetime.combine(sess.session_date, sess.end_time, tzinfo=tz)
            if session_end_dt < cutoff_dt:
                continue
        sessions.append(sess)
        if len(sessions) >= max_sessions:
            break

    if not sessions:
        return EligibleSessionsResponse(student_code=student.student_code, sessions=[])

    session_ids = [s.id for s in sessions]
    menu_rows = db.scalars(
        select(SessionMenuItem)
        .options(selectinload(SessionMenuItem.menu_item))
        .where(SessionMenuItem.session_id.in_(session_ids))
        .order_by(SessionMenuItem.display_order.asc(), SessionMenuItem.id.asc())
    ).all()

    submitted_pairs = set(
        db.execute(
            select(Feedback.session_id, Feedback.menu_item_id).where(
                Feedback.student_id == student.id,
                Feedback.session_id.in_(session_ids),
            )
        ).all()
    )

    dishes_by_session: dict[int, list[EligibleDishItem]] = {sid: [] for sid in session_ids}
    for smi in menu_rows:
        if smi.menu_item is None:
            continue
        dishes_by_session[smi.session_id].append(
            EligibleDishItem(
                menu_item_id=smi.menu_item_id,
                name=smi.menu_item.name,
                category=smi.menu_item.category,
                display_order=smi.display_order,
                already_submitted=(smi.session_id, smi.menu_item_id) in submitted_pairs,
            )
        )

    return EligibleSessionsResponse(
        student_code=student.student_code,
        sessions=[
            EligibleMealSession(
                session_id=s.id,
                session_date=s.session_date,
                meal_type=s.meal_type,
                start_time=s.start_time,
                end_time=s.end_time,
                dishes=dishes_by_session.get(s.id, []),
            )
            for s in sessions
        ],
    )


@router.post("", response_model=FeedbackPublicResponse, status_code=status.HTTP_201_CREATED)
def submit_feedback(
    payload: FeedbackSubmitRequest,
    _rate_limit: None = Depends(enforce_feedback_submit_rate_limit),
    db: Session = Depends(get_db),
) -> FeedbackPublicResponse:
    """Public endpoint for eligible students to submit dish-wise feedback.

    Note: Student identity is checked via ``student_code`` and attendance eligibility,
    which is a lightweight convenience check and not strong identity authentication.
    """
    student = db.scalar(select(Student).where(Student.student_code == payload.student_code))
    if student is None or not student.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=PUBLIC_ELIGIBILITY_ERROR,
        )

    session_obj = db.scalar(select(MealSession).where(MealSession.id == payload.session_id))
    if session_obj is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Meal session not found",
        )

    smi = db.scalar(
        select(SessionMenuItem).where(
            SessionMenuItem.session_id == payload.session_id,
            SessionMenuItem.menu_item_id == payload.menu_item_id,
        )
    )
    if smi is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Dish is not scheduled in this meal session",
        )

    attendance = db.scalar(
        select(AttendanceRecord).where(
            AttendanceRecord.session_id == payload.session_id,
            AttendanceRecord.student_id == student.id,
        )
    )
    if attendance is None or attendance.verification_status == "revoked":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=PUBLIC_ELIGIBILITY_ERROR,
        )

    existing_fb = db.scalar(
        select(Feedback.id).where(
            Feedback.student_id == student.id,
            Feedback.session_id == payload.session_id,
            Feedback.menu_item_id == payload.menu_item_id,
        )
    )
    if existing_fb is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Feedback already submitted for this dish in this meal session",
        )

    fb = Feedback(
        student_id=student.id,
        session_id=payload.session_id,
        menu_item_id=payload.menu_item_id,
        session_menu_item_id=smi.id,
        rating=payload.rating,
        comment=payload.comment,
        submitted_at=datetime.now(timezone.utc),
    )
    db.add(fb)
    try:
        db.commit()
        db.refresh(fb)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Feedback already submitted for this dish in this meal session",
        ) from exc

    return FeedbackPublicResponse.model_validate(fb)


@router.get("", response_model=PaginatedResponse[FeedbackResponse])
def list_feedback(
    session_id: int | None = Query(default=None, ge=1),
    session_date: date | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    meal_type: MealType | None = Query(default=None),
    student_id: int | None = Query(default=None, ge=1),
    menu_item_id: int | None = Query(default=None, ge=1),
    rating: int | None = Query(default=None, ge=1, le=5),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> PaginatedResponse[FeedbackResponse]:
    """List student feedback with filters and pagination (staff and admin only)."""
    stmt = (
        select(Feedback)
        .join(MealSession, Feedback.session_id == MealSession.id)
        .options(
            selectinload(Feedback.student),
            selectinload(Feedback.session),
            selectinload(Feedback.menu_item),
        )
    )
    count_stmt = select(func.count(Feedback.id)).join(
        MealSession, Feedback.session_id == MealSession.id
    )

    filters = []
    if session_id is not None:
        filters.append(Feedback.session_id == session_id)
    if session_date is not None:
        filters.append(MealSession.session_date == session_date)
    if date_from is not None:
        filters.append(MealSession.session_date >= date_from)
    if date_to is not None:
        filters.append(MealSession.session_date <= date_to)
    if meal_type is not None:
        filters.append(MealSession.meal_type == meal_type)
    if student_id is not None:
        filters.append(Feedback.student_id == student_id)
    if menu_item_id is not None:
        filters.append(Feedback.menu_item_id == menu_item_id)
    if rating is not None:
        filters.append(Feedback.rating == rating)

    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    total = int(db.scalar(count_stmt) or 0)
    rows = db.scalars(
        stmt.order_by(Feedback.submitted_at.desc(), Feedback.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return PaginatedResponse[FeedbackResponse].create(
        items=[FeedbackResponse.model_validate(row) for row in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/summary", response_model=FeedbackSummaryResponse)
def get_feedback_summary(
    session_id: int | None = Query(default=None, ge=1),
    session_date: date | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    meal_type: MealType | None = Query(default=None),
    menu_item_id: int | None = Query(default=None, ge=1),
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> FeedbackSummaryResponse:
    """Return dish-wise, meal-wise, and rating-distribution feedback analytics."""
    filters = []
    if session_id is not None:
        filters.append(Feedback.session_id == session_id)
    if session_date is not None:
        filters.append(MealSession.session_date == session_date)
    if date_from is not None:
        filters.append(MealSession.session_date >= date_from)
    if date_to is not None:
        filters.append(MealSession.session_date <= date_to)
    if meal_type is not None:
        filters.append(MealSession.meal_type == meal_type)
    if menu_item_id is not None:
        filters.append(Feedback.menu_item_id == menu_item_id)

    overall_stmt = (
        select(
            func.count(Feedback.id),
            func.avg(Feedback.rating),
            func.count(func.distinct(Feedback.student_id)),
            func.count(func.distinct(Feedback.session_id)),
        )
        .join(MealSession, Feedback.session_id == MealSession.id)
    )
    if filters:
        overall_stmt = overall_stmt.where(*filters)

    total_resp, avg_rating, uniq_students, uniq_sessions = db.execute(overall_stmt).one()
    total_int = int(total_resp or 0)

    if total_int == 0:
        return FeedbackSummaryResponse(
            total_responses=0,
            average_rating=None,
            unique_students_responded=0,
            unique_sessions_covered=0,
            rating_distribution=[
                RatingBucket(rating=r, count=0, percentage=Decimal("0.00")) for r in range(1, 6)
            ],
            by_dish=[],
            by_meal=[],
        )

    dist_stmt = (
        select(Feedback.rating, func.count(Feedback.id))
        .join(MealSession, Feedback.session_id == MealSession.id)
        .group_by(Feedback.rating)
    )
    if filters:
        dist_stmt = dist_stmt.where(*filters)
    dist_map = {int(r): int(cnt) for r, cnt in db.execute(dist_stmt).all()}

    rating_distribution = [
        RatingBucket(
            rating=r,
            count=dist_map.get(r, 0),
            percentage=_quantize_2(Decimal(dist_map.get(r, 0) * 100) / Decimal(total_int)),
        )
        for r in range(1, 6)
    ]

    dish_stmt = (
        select(
            MenuItem.id,
            MenuItem.name,
            MenuItem.category,
            func.count(Feedback.id),
            func.avg(Feedback.rating),
        )
        .join(MenuItem, Feedback.menu_item_id == MenuItem.id)
        .join(MealSession, Feedback.session_id == MealSession.id)
        .group_by(MenuItem.id, MenuItem.name, MenuItem.category)
        .order_by(MenuItem.name.asc())
    )
    if filters:
        dish_stmt = dish_stmt.where(*filters)

    by_dish = [
        DishRatingSummary(
            menu_item_id=d_id,
            menu_item_name=d_name,
            category=d_cat,
            response_count=int(cnt),
            average_rating=_quantize_2(Decimal(str(avg_val))),
        )
        for d_id, d_name, d_cat, cnt, avg_val in db.execute(dish_stmt).all()
    ]

    meal_stmt = (
        select(
            MealSession.meal_type,
            func.count(Feedback.id),
            func.avg(Feedback.rating),
        )
        .join(MealSession, Feedback.session_id == MealSession.id)
        .group_by(MealSession.meal_type)
        .order_by(MealSession.meal_type.asc())
    )
    if filters:
        meal_stmt = meal_stmt.where(*filters)

    by_meal = [
        MealFeedbackSummary(
            meal_type=m_type,
            response_count=int(cnt),
            average_rating=_quantize_2(Decimal(str(avg_val))),
        )
        for m_type, cnt, avg_val in db.execute(meal_stmt).all()
    ]

    return FeedbackSummaryResponse(
        total_responses=total_int,
        average_rating=_quantize_2(Decimal(str(avg_rating))),
        unique_students_responded=int(uniq_students or 0),
        unique_sessions_covered=int(uniq_sessions or 0),
        rating_distribution=rating_distribution,
        by_dish=by_dish,
        by_meal=by_meal,
    )


@router.get("/menu-attendance-summary", response_model=MenuAttendanceFeedbackResponse)
def get_menu_attendance_feedback_summary(
    session_id: int | None = Query(default=None, ge=1),
    session_date: date | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    meal_type: MealType | None = Query(default=None),
    menu_item_id: int | None = Query(default=None, ge=1),
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> MenuAttendanceFeedbackResponse:
    """Return menu-item-wise attendance and feedback summary across served sessions.

    Denominator policy:
    - Attendance counts non-revoked ``AttendanceRecord`` rows (``verified`` or ``pending``).
    - ``total_attendance`` sums distinct-student session attendance across all sessions in which
      each dish was scheduled (``SessionMenuItem``).
    - ``response_rate_pct`` = ``(feedback_count / total_attendance) * 100`` (0.00 when attendance is 0).
    """
    session_filters = []
    if session_id is not None:
        session_filters.append(MealSession.id == session_id)
    if session_date is not None:
        session_filters.append(MealSession.session_date == session_date)
    if date_from is not None:
        session_filters.append(MealSession.session_date >= date_from)
    if date_to is not None:
        session_filters.append(MealSession.session_date <= date_to)
    if meal_type is not None:
        session_filters.append(MealSession.meal_type == meal_type)

    att_subq = (
        select(
            AttendanceRecord.session_id.label("session_id"),
            func.count(func.distinct(AttendanceRecord.student_id)).label("att_count"),
        )
        .where(AttendanceRecord.verification_status != "revoked")
        .group_by(AttendanceRecord.session_id)
        .subquery()
    )

    menu_stmt = (
        select(
            MenuItem.id,
            MenuItem.name,
            MenuItem.category,
            func.count(func.distinct(SessionMenuItem.session_id)).label("sessions_served"),
            func.coalesce(func.sum(att_subq.c.att_count), 0).label("total_attendance"),
        )
        .join(SessionMenuItem, SessionMenuItem.menu_item_id == MenuItem.id)
        .join(MealSession, SessionMenuItem.session_id == MealSession.id)
        .outerjoin(att_subq, att_subq.c.session_id == MealSession.id)
        .group_by(MenuItem.id, MenuItem.name, MenuItem.category)
        .order_by(MenuItem.name.asc())
    )
    if session_filters:
        menu_stmt = menu_stmt.where(*session_filters)
    if menu_item_id is not None:
        menu_stmt = menu_stmt.where(MenuItem.id == menu_item_id)

    menu_rows = db.execute(menu_stmt).all()
    if not menu_rows:
        return MenuAttendanceFeedbackResponse(items=[])

    fb_stmt = (
        select(
            Feedback.menu_item_id,
            func.count(Feedback.id).label("feedback_count"),
            func.avg(Feedback.rating).label("avg_rating"),
        )
        .join(MealSession, Feedback.session_id == MealSession.id)
        .group_by(Feedback.menu_item_id)
    )
    if session_filters:
        fb_stmt = fb_stmt.where(*session_filters)
    if menu_item_id is not None:
        fb_stmt = fb_stmt.where(Feedback.menu_item_id == menu_item_id)

    fb_map = {
        int(m_id): (int(cnt), avg_val)
        for m_id, cnt, avg_val in db.execute(fb_stmt).all()
    }

    items: list[MenuAttendanceFeedbackItem] = []
    for m_id, m_name, m_cat, sess_served, tot_att in menu_rows:
        tot_att_int = int(tot_att or 0)
        fb_cnt, avg_val = fb_map.get(int(m_id), (0, None))
        response_rate = (
            _quantize_2((Decimal(fb_cnt) * Decimal("100")) / Decimal(tot_att_int))
            if tot_att_int > 0
            else Decimal("0.00")
        )
        avg_rating = _quantize_2(Decimal(str(avg_val))) if avg_val is not None else None
        items.append(
            MenuAttendanceFeedbackItem(
                menu_item_id=int(m_id),
                menu_item_name=str(m_name),
                category=str(m_cat),
                sessions_served=int(sess_served or 0),
                total_attendance=tot_att_int,
                feedback_count=fb_cnt,
                response_rate_pct=response_rate,
                average_rating=avg_rating,
            )
        )

    return MenuAttendanceFeedbackResponse(items=items)
