from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.api.deps import require_admin, require_mess_staff
from app.database import get_db
from app.models.menu import MealSession, MenuItem, SessionMenuItem
from app.models.operations import Feedback, FoodProduction, PreparationRecommendation
from app.models.users import AdminUser
from app.schemas.common import PaginatedResponse
from app.schemas.meals import (
    MealSessionCreate,
    MealSessionResponse,
    MealSessionUpdate,
    MealType,
    SessionMenuAssignRequest,
    SessionMenuItemResponse,
)
from app.services.scheduling import ensure_daily_meal_sessions

router = APIRouter(prefix="/meals", tags=["Meals"])


def _get_session_or_404(db: Session, session_id: int) -> MealSession:
    session_obj = db.scalar(select(MealSession).where(MealSession.id == session_id))
    if session_obj is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Meal session not found")
    return session_obj


@router.get("", response_model=PaginatedResponse[MealSessionResponse])
def list_meal_sessions(
    session_date: date | None = Query(default=None, description="Filter by exact session date"),
    date_from: date | None = Query(default=None, description="Filter sessions on or after date"),
    date_to: date | None = Query(default=None, description="Filter sessions on or before date"),
    meal_type: MealType | None = Query(default=None, description="Filter by meal type"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> PaginatedResponse[MealSessionResponse]:
    """List meal sessions with date/meal_type filtering and pagination."""
    # Ensure current operational day's standard sessions are scheduled
    try:
        ensure_daily_meal_sessions(db)
    except Exception:
        pass

    stmt = select(MealSession)
    count_stmt = select(func.count(MealSession.id))

    filters = []
    if session_date is not None:
        filters.append(MealSession.session_date == session_date)
    if date_from is not None:
        filters.append(MealSession.session_date >= date_from)
    if date_to is not None:
        filters.append(MealSession.session_date <= date_to)
    if meal_type is not None:
        filters.append(MealSession.meal_type == meal_type)

    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    total = int(db.scalar(count_stmt) or 0)
    rows = db.scalars(
        stmt.order_by(MealSession.session_date.desc(), MealSession.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return PaginatedResponse[MealSessionResponse].create(
        items=[MealSessionResponse.model_validate(row) for row in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.post("", response_model=MealSessionResponse, status_code=status.HTTP_201_CREATED)
def create_meal_session(
    payload: MealSessionCreate,
    _current_admin: AdminUser = Depends(require_admin),
    db: Session = Depends(get_db),
) -> MealSessionResponse:
    """Create a meal session (admin only). Prevents duplicate (session_date, meal_type)."""
    existing = db.scalar(
        select(MealSession.id).where(
            MealSession.session_date == payload.session_date,
            MealSession.meal_type == payload.meal_type,
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A meal session for this date and meal_type already exists",
        )

    session_obj = MealSession(
        session_date=payload.session_date,
        meal_type=payload.meal_type,
        start_time=payload.start_time,
        end_time=payload.end_time,
        notes=payload.notes,
    )
    db.add(session_obj)
    try:
        db.commit()
        db.refresh(session_obj)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Meal session unique constraint conflict",
        ) from exc

    return MealSessionResponse.model_validate(session_obj)


@router.get("/{session_id}", response_model=MealSessionResponse)
def get_meal_session(
    session_id: int,
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> MealSessionResponse:
    """Retrieve a single meal session by ID."""
    session_obj = _get_session_or_404(db, session_id)
    return MealSessionResponse.model_validate(session_obj)


@router.put("/{session_id}", response_model=MealSessionResponse)
def update_meal_session(
    session_id: int,
    payload: MealSessionUpdate,
    _current_admin: AdminUser = Depends(require_admin),
    db: Session = Depends(get_db),
) -> MealSessionResponse:
    """Update meal session details (admin only)."""
    session_obj = _get_session_or_404(db, session_id)
    updates = payload.model_dump(exclude_unset=True)

    new_date = updates.get("session_date", session_obj.session_date)
    new_type = updates.get("meal_type", session_obj.meal_type)
    new_start = updates.get("start_time", session_obj.start_time)
    new_end = updates.get("end_time", session_obj.end_time)

    if new_start is not None and new_end is not None and new_end <= new_start:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="end_time must be after start_time",
        )

    dup = db.scalar(
        select(MealSession.id).where(
            MealSession.session_date == new_date,
            MealSession.meal_type == new_type,
            MealSession.id != session_obj.id,
        )
    )
    if dup is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A meal session for this date and meal_type already exists",
        )

    for field, value in updates.items():
        setattr(session_obj, field, value)

    try:
        db.commit()
        db.refresh(session_obj)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Meal session unique constraint conflict",
        ) from exc

    return MealSessionResponse.model_validate(session_obj)


@router.get("/{session_id}/menu", response_model=list[SessionMenuItemResponse])
def list_session_menu(
    session_id: int,
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> list[SessionMenuItemResponse]:
    """Retrieve all dishes assigned to a meal session."""
    _get_session_or_404(db, session_id)
    rows = db.scalars(
        select(SessionMenuItem)
        .options(selectinload(SessionMenuItem.menu_item))
        .where(SessionMenuItem.session_id == session_id)
        .order_by(SessionMenuItem.display_order.asc(), SessionMenuItem.id.asc())
    ).all()
    return [SessionMenuItemResponse.model_validate(row) for row in rows]


@router.post(
    "/{session_id}/menu",
    response_model=list[SessionMenuItemResponse],
    status_code=status.HTTP_201_CREATED,
)
def assign_session_menu(
    session_id: int,
    payload: SessionMenuAssignRequest,
    _current_admin: AdminUser = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[SessionMenuItemResponse]:
    """Assign one or more active menu items to a meal session (admin only)."""
    _get_session_or_404(db, session_id)

    requested_ids = [entry.menu_item_id for entry in payload.items]
    items_by_id = {
        m.id: m
        for m in db.scalars(select(MenuItem).where(MenuItem.id.in_(requested_ids))).all()
    }

    missing_ids = [mid for mid in requested_ids if mid not in items_by_id]
    if missing_ids:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Menu item(s) not found: {missing_ids}",
        )

    inactive_ids = [mid for mid in requested_ids if not items_by_id[mid].is_active]
    if inactive_ids:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Inactive menu item(s) cannot be scheduled: {inactive_ids}",
        )

    already_assigned = set(
        db.scalars(
            select(SessionMenuItem.menu_item_id).where(
                SessionMenuItem.session_id == session_id,
                SessionMenuItem.menu_item_id.in_(requested_ids),
            )
        ).all()
    )
    if already_assigned:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Menu item(s) already assigned to this session: {sorted(already_assigned)}",
        )

    created: list[SessionMenuItem] = []
    for entry in payload.items:
        smi = SessionMenuItem(
            session_id=session_id,
            menu_item_id=entry.menu_item_id,
            display_order=entry.display_order,
        )
        db.add(smi)
        created.append(smi)

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate session menu assignment",
        ) from exc

    created_ids = [c.id for c in created]
    refreshed = db.scalars(
        select(SessionMenuItem)
        .options(selectinload(SessionMenuItem.menu_item))
        .where(SessionMenuItem.id.in_(created_ids))
        .order_by(SessionMenuItem.display_order.asc(), SessionMenuItem.id.asc())
    ).all()
    return [SessionMenuItemResponse.model_validate(row) for row in refreshed]


@router.post("/{session_id}/menu/{item_id}/remove", status_code=status.HTTP_200_OK)
def remove_session_menu_item(
    session_id: int,
    item_id: int,
    _current_admin: AdminUser = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Remove a scheduled dish from a session only if no historical records depend on it."""
    _get_session_or_404(db, session_id)
    smi = db.scalar(
        select(SessionMenuItem).where(
            SessionMenuItem.session_id == session_id,
            SessionMenuItem.menu_item_id == item_id,
        )
    )
    if smi is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Menu item is not assigned to this meal session",
        )

    has_production = (
        db.scalar(
            select(FoodProduction.id).where(FoodProduction.session_menu_item_id == smi.id)
        )
        is not None
    )
    has_recommendation = (
        db.scalar(
            select(PreparationRecommendation.id).where(
                PreparationRecommendation.session_menu_item_id == smi.id
            )
        )
        is not None
    )
    has_feedback = (
        db.scalar(
            select(Feedback.id).where(
                (Feedback.session_menu_item_id == smi.id)
                | (
                    (Feedback.session_id == session_id)
                    & (Feedback.menu_item_id == item_id)
                )
            )
        )
        is not None
    )

    if has_production or has_recommendation or has_feedback:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot remove scheduled dish because production, feedback, or recommendation history exists",
        )

    db.delete(smi)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot remove scheduled dish due to existing references",
        ) from exc

    return {"message": "Menu item removed from meal session"}
