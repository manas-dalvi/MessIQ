from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import require_mess_staff
from app.database import get_db
from app.models.menu import MealSession, SessionMenuItem
from app.models.operations import PreparationRecommendation
from app.models.users import AdminUser
from app.schemas.common import PaginatedResponse
from app.schemas.meals import MealType
from app.schemas.recommendations import (
    RecommendationDetailResponse,
    RecommendationGenerateRequest,
    RecommendationGenerateResponse,
)
from app.services.recommendations import generate_session_recommendations

router = APIRouter(prefix="/recommendations", tags=["Recommendations"])


_DETAIL_LOAD_OPTIONS = (
    selectinload(PreparationRecommendation.session_menu_item).selectinload(
        SessionMenuItem.session
    ),
    selectinload(PreparationRecommendation.session_menu_item).selectinload(
        SessionMenuItem.menu_item
    ),
    selectinload(PreparationRecommendation.session_menu_item).selectinload(
        SessionMenuItem.food_production
    ),
)


def _to_detail_response(rec: PreparationRecommendation) -> RecommendationDetailResponse:
    smi = rec.session_menu_item
    sess = smi.session
    dish = smi.menu_item
    prod = smi.food_production
    return RecommendationDetailResponse(
        id=rec.id,
        session_menu_item_id=rec.session_menu_item_id,
        session_id=sess.id,
        session_date=sess.session_date,
        meal_type=sess.meal_type,  # type: ignore[arg-type]
        menu_item_id=dish.id,
        menu_item_name=dish.name,
        category=dish.category,
        recommended_quantity=rec.recommended_quantity,
        unit=rec.unit,
        actual_prepared_quantity=prod.quantity_prepared if prod is not None else None,
        actual_unit=prod.unit if prod is not None else None,
        buffer_percentage=rec.buffer_percentage,
        historical_basis=rec.historical_basis,
        generated_at=rec.generated_at,
        generated_by_id=rec.generated_by_id,
    )


@router.post("/sessions/{session_id}/generate", response_model=RecommendationGenerateResponse)
def generate_recommendations_for_session(
    session_id: int,
    payload: RecommendationGenerateRequest | None = None,
    current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> RecommendationGenerateResponse:
    """Generate explainable preparation recommendations for all dishes in a meal session."""
    session_obj = db.scalar(select(MealSession).where(MealSession.id == session_id))
    if session_obj is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Meal session not found")

    buffer_pct = payload.buffer_percentage if payload is not None else Decimal("10.00")
    return generate_session_recommendations(
        db,
        session_obj=session_obj,
        buffer_percentage=buffer_pct,
        generated_by_id=current_user.id,
    )


@router.get("/sessions/{session_id}", response_model=list[RecommendationDetailResponse])
def get_session_recommendations(
    session_id: int,
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> list[RecommendationDetailResponse]:
    """Retrieve persisted preparation recommendations for a meal session."""
    session_obj = db.scalar(select(MealSession).where(MealSession.id == session_id))
    if session_obj is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Meal session not found")

    rows = db.scalars(
        select(PreparationRecommendation)
        .join(SessionMenuItem, PreparationRecommendation.session_menu_item_id == SessionMenuItem.id)
        .options(*_DETAIL_LOAD_OPTIONS)
        .where(SessionMenuItem.session_id == session_id)
        .order_by(SessionMenuItem.display_order.asc(), PreparationRecommendation.id.asc())
    ).all()
    return [_to_detail_response(r) for r in rows]


@router.get("", response_model=PaginatedResponse[RecommendationDetailResponse])
def list_recommendation_history(
    session_id: int | None = Query(default=None, ge=1),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    meal_type: MealType | None = Query(default=None),
    menu_item_id: int | None = Query(default=None, ge=1),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> PaginatedResponse[RecommendationDetailResponse]:
    """List historical preparation recommendations with filters and pagination."""
    stmt = (
        select(PreparationRecommendation)
        .join(SessionMenuItem, PreparationRecommendation.session_menu_item_id == SessionMenuItem.id)
        .join(MealSession, SessionMenuItem.session_id == MealSession.id)
        .options(*_DETAIL_LOAD_OPTIONS)
    )
    count_stmt = (
        select(func.count(PreparationRecommendation.id))
        .join(SessionMenuItem, PreparationRecommendation.session_menu_item_id == SessionMenuItem.id)
        .join(MealSession, SessionMenuItem.session_id == MealSession.id)
    )

    filters = []
    if session_id is not None:
        filters.append(SessionMenuItem.session_id == session_id)
    if date_from is not None:
        filters.append(MealSession.session_date >= date_from)
    if date_to is not None:
        filters.append(MealSession.session_date <= date_to)
    if meal_type is not None:
        filters.append(MealSession.meal_type == meal_type)
    if menu_item_id is not None:
        filters.append(SessionMenuItem.menu_item_id == menu_item_id)

    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    total = int(db.scalar(count_stmt) or 0)
    rows = db.scalars(
        stmt.order_by(MealSession.session_date.desc(), PreparationRecommendation.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return PaginatedResponse[RecommendationDetailResponse].create(
        items=[_to_detail_response(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/{recommendation_id}", response_model=RecommendationDetailResponse)
def get_recommendation_detail(
    recommendation_id: int,
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> RecommendationDetailResponse:
    """Retrieve a single preparation recommendation with full calculation evidence."""
    rec = db.scalar(
        select(PreparationRecommendation)
        .options(*_DETAIL_LOAD_OPTIONS)
        .where(PreparationRecommendation.id == recommendation_id)
    )
    if rec is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Preparation recommendation not found",
        )
    return _to_detail_response(rec)
