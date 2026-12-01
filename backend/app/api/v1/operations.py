from collections import defaultdict
from datetime import date
from decimal import Decimal, ROUND_HALF_UP

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.api.deps import require_mess_staff
from app.database import get_db
from app.models.attendance import AttendanceRecord
from app.models.menu import MealSession, MenuItem, SessionMenuItem
from app.models.operations import FoodProduction, ProcurementRecord
from app.models.users import AdminUser
from app.schemas.common import PaginatedResponse
from app.schemas.meals import MealType
from app.schemas.operations import (
    ALLOWED_PROCUREMENT_UNITS,
    DateProcurementSummary,
    DishWasteItem,
    FoodProductionCreate,
    FoodProductionResponse,
    FoodProductionUpdate,
    IngredientProcurementSummary,
    MealWasteItem,
    MeasurementUnit,
    ProcurementCreate,
    ProcurementResponse,
    ProcurementSummaryResponse,
    ProcurementUpdate,
    ProductionMenuItemInfo,
    ProductionSessionInfo,
    ProductionSummaryResponse,
    SupplierProcurementSummary,
    UnitProductionSummary,
    WasteReportResponse,
)

router = APIRouter(prefix="/operations", tags=["Operations"])


def _calc_waste_pct(prepared: Decimal, leftover: Decimal) -> Decimal:
    if prepared <= Decimal("0"):
        return Decimal("0.00")
    pct = (leftover / prepared) * Decimal("100")
    return pct.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _to_production_response(fp: FoodProduction) -> FoodProductionResponse:
    smi = fp.session_menu_item
    consumed = (fp.quantity_prepared - fp.leftover_quantity).quantize(Decimal("0.01"))
    return FoodProductionResponse(
        id=fp.id,
        session_menu_item_id=fp.session_menu_item_id,
        prepared_quantity=fp.quantity_prepared,
        leftover_quantity=fp.leftover_quantity,
        estimated_consumed_quantity=consumed,
        waste_percentage=_calc_waste_pct(fp.quantity_prepared, fp.leftover_quantity),
        unit=fp.unit,
        recorded_by_id=fp.recorded_by_id,
        created_at=fp.created_at,
        updated_at=fp.updated_at,
        menu_item=ProductionMenuItemInfo.model_validate(smi.menu_item),
        session=ProductionSessionInfo.model_validate(smi.session),
    )


def _load_production_or_404(db: Session, production_id: int) -> FoodProduction:
    fp = db.scalar(
        select(FoodProduction)
        .options(
            selectinload(FoodProduction.session_menu_item).selectinload(SessionMenuItem.menu_item),
            selectinload(FoodProduction.session_menu_item).selectinload(SessionMenuItem.session),
        )
        .where(FoodProduction.id == production_id)
    )
    if fp is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Food production record not found",
        )
    return fp


def _build_unit_waste_aggregates(
    db: Session,
    *,
    session_date: date | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    meal_type: MealType | None = None,
    menu_item_id: int | None = None,
) -> tuple[int, list[UnitProductionSummary], list[DishWasteItem], list[MealWasteItem]]:
    stmt = (
        select(FoodProduction)
        .join(SessionMenuItem, FoodProduction.session_menu_item_id == SessionMenuItem.id)
        .join(MealSession, SessionMenuItem.session_id == MealSession.id)
        .join(MenuItem, SessionMenuItem.menu_item_id == MenuItem.id)
        .options(
            selectinload(FoodProduction.session_menu_item).selectinload(SessionMenuItem.menu_item),
            selectinload(FoodProduction.session_menu_item).selectinload(SessionMenuItem.session),
        )
    )

    filters = []
    if session_date is not None:
        filters.append(MealSession.session_date == session_date)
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

    records = db.scalars(stmt).all()
    if not records:
        return 0, [], [], []

    session_ids = {r.session_menu_item.session_id for r in records}
    att_rows = db.execute(
        select(AttendanceRecord.session_id, func.count(AttendanceRecord.id))
        .where(
            AttendanceRecord.session_id.in_(session_ids),
            AttendanceRecord.verification_status != "revoked",
        )
        .group_by(AttendanceRecord.session_id)
    ).all()
    att_by_session = {sid: int(cnt) for sid, cnt in att_rows}

    unit_totals: dict[str, dict[str, object]] = {}
    dish_totals: dict[tuple[int, str], dict[str, object]] = {}
    meal_totals: dict[tuple[str, str], dict[str, object]] = {}

    for r in records:
        smi = r.session_menu_item
        sess = smi.session
        dish = smi.menu_item
        unit = r.unit

        u_bucket = unit_totals.setdefault(
            unit,
            {
                "count": 0,
                "prep": Decimal("0.00"),
                "left": Decimal("0.00"),
                "sessions": set(),
            },
        )
        u_bucket["count"] = int(u_bucket["count"]) + 1  # type: ignore[arg-type]
        u_bucket["prep"] = u_bucket["prep"] + r.quantity_prepared  # type: ignore[operator]
        u_bucket["left"] = u_bucket["left"] + r.leftover_quantity  # type: ignore[operator]
        u_bucket["sessions"].add(sess.id)  # type: ignore[attr-defined]

        d_bucket = dish_totals.setdefault(
            (dish.id, unit),
            {
                "name": dish.name,
                "category": dish.category,
                "count": 0,
                "prep": Decimal("0.00"),
                "left": Decimal("0.00"),
                "sessions": set(),
            },
        )
        d_bucket["count"] = int(d_bucket["count"]) + 1  # type: ignore[arg-type]
        d_bucket["prep"] = d_bucket["prep"] + r.quantity_prepared  # type: ignore[operator]
        d_bucket["left"] = d_bucket["left"] + r.leftover_quantity  # type: ignore[operator]
        d_bucket["sessions"].add(sess.id)  # type: ignore[attr-defined]

        m_bucket = meal_totals.setdefault(
            (sess.meal_type, unit),
            {
                "count": 0,
                "prep": Decimal("0.00"),
                "left": Decimal("0.00"),
                "sessions": set(),
            },
        )
        m_bucket["count"] = int(m_bucket["count"]) + 1  # type: ignore[arg-type]
        m_bucket["prep"] = m_bucket["prep"] + r.quantity_prepared  # type: ignore[operator]
        m_bucket["left"] = m_bucket["left"] + r.leftover_quantity  # type: ignore[operator]
        m_bucket["sessions"].add(sess.id)  # type: ignore[attr-defined]

    by_unit: list[UnitProductionSummary] = []
    for unit in sorted(unit_totals.keys()):
        b = unit_totals[unit]
        prep: Decimal = b["prep"]  # type: ignore[assignment]
        left: Decimal = b["left"]  # type: ignore[assignment]
        s_set: set[int] = b["sessions"]  # type: ignore[assignment]
        tot_att = sum(att_by_session.get(sid, 0) for sid in s_set)
        waste_per_att = (
            (left / Decimal(tot_att)).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
            if tot_att > 0
            else None
        )
        by_unit.append(
            UnitProductionSummary(
                unit=unit,  # type: ignore[arg-type]
                record_count=int(b["count"]),  # type: ignore[arg-type]
                prepared_quantity=prep.quantize(Decimal("0.01")),
                leftover_quantity=left.quantize(Decimal("0.01")),
                estimated_consumed_quantity=(prep - left).quantize(Decimal("0.01")),
                waste_percentage=_calc_waste_pct(prep, left),
                total_session_attendance=tot_att,
                average_waste_per_attendee=waste_per_att,
            )
        )

    by_dish: list[DishWasteItem] = []
    for (dish_id, unit), b in sorted(dish_totals.items(), key=lambda x: (str(x[1]["name"]), x[0][1])):
        prep = b["prep"]  # type: ignore[assignment]
        left = b["left"]  # type: ignore[assignment]
        s_set = b["sessions"]  # type: ignore[assignment]
        att_cnt = sum(att_by_session.get(sid, 0) for sid in s_set)
        wpa = (
            (left / Decimal(att_cnt)).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
            if att_cnt > 0
            else None
        )
        by_dish.append(
            DishWasteItem(
                menu_item_id=dish_id,
                menu_item_name=str(b["name"]),
                category=str(b["category"]),
                unit=unit,  # type: ignore[arg-type]
                record_count=int(b["count"]),  # type: ignore[arg-type]
                prepared_quantity=prep.quantize(Decimal("0.01")),
                leftover_quantity=left.quantize(Decimal("0.01")),
                estimated_consumed_quantity=(prep - left).quantize(Decimal("0.01")),
                waste_percentage=_calc_waste_pct(prep, left),
                attendance_count=att_cnt,
                waste_per_attendee=wpa,
            )
        )

    by_meal: list[MealWasteItem] = []
    for (m_type, unit), b in sorted(meal_totals.items()):
        prep = b["prep"]  # type: ignore[assignment]
        left = b["left"]  # type: ignore[assignment]
        s_set = b["sessions"]  # type: ignore[assignment]
        att_cnt = sum(att_by_session.get(sid, 0) for sid in s_set)
        wpa = (
            (left / Decimal(att_cnt)).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
            if att_cnt > 0
            else None
        )
        by_meal.append(
            MealWasteItem(
                meal_type=m_type,  # type: ignore[arg-type]
                unit=unit,  # type: ignore[arg-type]
                record_count=int(b["count"]),  # type: ignore[arg-type]
                prepared_quantity=prep.quantize(Decimal("0.01")),
                leftover_quantity=left.quantize(Decimal("0.01")),
                estimated_consumed_quantity=(prep - left).quantize(Decimal("0.01")),
                waste_percentage=_calc_waste_pct(prep, left),
                attendance_count=att_cnt,
                waste_per_attendee=wpa,
            )
        )

    return len(records), by_unit, by_dish, by_meal


@router.post(
    "/production",
    response_model=FoodProductionResponse,
    status_code=status.HTTP_201_CREATED,
)
def record_food_production(
    payload: FoodProductionCreate,
    current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> FoodProductionResponse:
    """Record food preparation and leftover quantities for a scheduled dish."""
    smi = db.scalar(
        select(SessionMenuItem).where(SessionMenuItem.id == payload.session_menu_item_id)
    )
    if smi is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Session menu assignment not found",
        )

    existing = db.scalar(
        select(FoodProduction.id).where(
            FoodProduction.session_menu_item_id == payload.session_menu_item_id
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Food production already recorded for this session menu item",
        )

    fp = FoodProduction(
        session_menu_item_id=payload.session_menu_item_id,
        quantity_prepared=payload.prepared_quantity,
        leftover_quantity=payload.leftover_quantity,
        unit=payload.unit,
        recorded_by_id=current_user.id,
    )
    db.add(fp)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Food production constraint conflict",
        ) from exc

    loaded = _load_production_or_404(db, fp.id)
    return _to_production_response(loaded)


@router.get("/production/summary", response_model=ProductionSummaryResponse)
def get_production_summary(
    session_date: date | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    meal_type: MealType | None = Query(default=None),
    menu_item_id: int | None = Query(default=None, ge=1),
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> ProductionSummaryResponse:
    """Return unit-specific food production and waste summary."""
    total, by_unit, by_dish, by_meal = _build_unit_waste_aggregates(
        db,
        session_date=session_date,
        date_from=date_from,
        date_to=date_to,
        meal_type=meal_type,
        menu_item_id=menu_item_id,
    )
    return ProductionSummaryResponse(
        total_records=total,
        by_unit=by_unit,
        by_dish=by_dish,
        by_meal=by_meal,
    )


@router.put("/production/{production_id}", response_model=FoodProductionResponse)
def update_food_production(
    production_id: int,
    payload: FoodProductionUpdate,
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> FoodProductionResponse:
    """Update quantities/unit of an existing food production record without changing attribution."""
    fp = _load_production_or_404(db, production_id)
    updates = payload.model_dump(exclude_unset=True)

    new_prepared = updates.get("prepared_quantity", fp.quantity_prepared)
    new_leftover = updates.get("leftover_quantity", fp.leftover_quantity)
    if new_leftover > new_prepared:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="leftover_quantity cannot exceed prepared_quantity",
        )

    if "prepared_quantity" in updates:
        fp.quantity_prepared = updates["prepared_quantity"]
    if "leftover_quantity" in updates:
        fp.leftover_quantity = updates["leftover_quantity"]
    if "unit" in updates:
        fp.unit = updates["unit"]

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Invalid food production values",
        ) from exc

    loaded = _load_production_or_404(db, fp.id)
    return _to_production_response(loaded)


@router.get("/production", response_model=PaginatedResponse[FoodProductionResponse])
def list_food_production(
    session_id: int | None = Query(default=None, ge=1),
    session_date: date | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    meal_type: MealType | None = Query(default=None),
    menu_item_id: int | None = Query(default=None, ge=1),
    unit: MeasurementUnit | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> PaginatedResponse[FoodProductionResponse]:
    """List food production records with session, dish, and unit filters."""
    stmt = (
        select(FoodProduction)
        .join(SessionMenuItem, FoodProduction.session_menu_item_id == SessionMenuItem.id)
        .join(MealSession, SessionMenuItem.session_id == MealSession.id)
        .options(
            selectinload(FoodProduction.session_menu_item).selectinload(SessionMenuItem.menu_item),
            selectinload(FoodProduction.session_menu_item).selectinload(SessionMenuItem.session),
        )
    )
    count_stmt = (
        select(func.count(FoodProduction.id))
        .join(SessionMenuItem, FoodProduction.session_menu_item_id == SessionMenuItem.id)
        .join(MealSession, SessionMenuItem.session_id == MealSession.id)
    )

    filters = []
    if session_id is not None:
        filters.append(SessionMenuItem.session_id == session_id)
    if session_date is not None:
        filters.append(MealSession.session_date == session_date)
    if date_from is not None:
        filters.append(MealSession.session_date >= date_from)
    if date_to is not None:
        filters.append(MealSession.session_date <= date_to)
    if meal_type is not None:
        filters.append(MealSession.meal_type == meal_type)
    if menu_item_id is not None:
        filters.append(SessionMenuItem.menu_item_id == menu_item_id)
    if unit is not None:
        filters.append(FoodProduction.unit == unit)

    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    total = int(db.scalar(count_stmt) or 0)
    rows = db.scalars(
        stmt.order_by(MealSession.session_date.desc(), FoodProduction.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return PaginatedResponse[FoodProductionResponse].create(
        items=[_to_production_response(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/waste-report", response_model=WasteReportResponse)
def get_waste_report(
    session_date: date | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    meal_type: MealType | None = Query(default=None),
    menu_item_id: int | None = Query(default=None, ge=1),
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> WasteReportResponse:
    """Return unit-specific food waste report with attendance correlation."""
    total, by_unit, by_dish, by_meal = _build_unit_waste_aggregates(
        db,
        session_date=session_date,
        date_from=date_from,
        date_to=date_to,
        meal_type=meal_type,
        menu_item_id=menu_item_id,
    )
    return WasteReportResponse(
        total_records=total,
        by_unit=by_unit,
        by_dish=by_dish,
        by_meal=by_meal,
    )


@router.post(
    "/procurement",
    response_model=ProcurementResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_procurement_record(
    payload: ProcurementCreate,
    current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> ProcurementResponse:
    """Record a new ingredient procurement entry."""
    rec = ProcurementRecord(
        ingredient_name=payload.ingredient_name,
        quantity=payload.quantity,
        unit=payload.unit,
        supplier=payload.supplier or "Unspecified Supplier",
        purchase_date=payload.purchase_date,
        total_cost=payload.total_cost,
        recorded_by_id=current_user.id,
        notes=payload.notes,
    )
    db.add(rec)
    try:
        db.commit()
        db.refresh(rec)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Invalid procurement record",
        ) from exc

    return ProcurementResponse.model_validate(rec)


@router.get("/procurement/summary", response_model=ProcurementSummaryResponse)
def get_procurement_summary(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> ProcurementSummaryResponse:
    """Return unit-safe ingredient, supplier, and date-wise procurement summaries."""
    stmt = select(ProcurementRecord)
    filters = []
    if date_from is not None:
        filters.append(ProcurementRecord.purchase_date >= date_from)
    if date_to is not None:
        filters.append(ProcurementRecord.purchase_date <= date_to)
    if filters:
        stmt = stmt.where(*filters)

    rows = db.scalars(stmt).all()
    if not rows:
        return ProcurementSummaryResponse(
            total_records=0,
            total_cost=None,
            by_ingredient=[],
            by_supplier=[],
            by_date=[],
        )

    has_any_cost = any(r.total_cost is not None for r in rows)
    total_cost = (
        sum((r.total_cost for r in rows if r.total_cost is not None), Decimal("0.00")).quantize(
            Decimal("0.01")
        )
        if has_any_cost
        else None
    )

    ing_map: dict[tuple[str, str], dict[str, object]] = defaultdict(
        lambda: {"count": 0, "qty": Decimal("0.000"), "cost": Decimal("0.00"), "has_cost": False}
    )
    sup_map: dict[str, dict[str, object]] = defaultdict(
        lambda: {"count": 0, "cost": Decimal("0.00"), "has_cost": False}
    )
    date_map: dict[date, dict[str, object]] = defaultdict(
        lambda: {"count": 0, "cost": Decimal("0.00"), "has_cost": False}
    )

    for r in rows:
        ib = ing_map[(r.ingredient_name, r.unit)]
        ib["count"] = int(ib["count"]) + 1  # type: ignore[arg-type]
        ib["qty"] = ib["qty"] + r.quantity  # type: ignore[operator]
        if r.total_cost is not None:
            ib["cost"] = ib["cost"] + r.total_cost  # type: ignore[operator]
            ib["has_cost"] = True

        sb = sup_map[r.supplier]
        sb["count"] = int(sb["count"]) + 1  # type: ignore[arg-type]
        if r.total_cost is not None:
            sb["cost"] = sb["cost"] + r.total_cost  # type: ignore[operator]
            sb["has_cost"] = True

        db_b = date_map[r.purchase_date]
        db_b["count"] = int(db_b["count"]) + 1  # type: ignore[arg-type]
        if r.total_cost is not None:
            db_b["cost"] = db_b["cost"] + r.total_cost  # type: ignore[operator]
            db_b["has_cost"] = True

    by_ingredient = [
        IngredientProcurementSummary(
            ingredient_name=ing,
            unit=unit,
            record_count=int(b["count"]),  # type: ignore[arg-type]
            total_quantity=b["qty"].quantize(Decimal("0.001")),  # type: ignore[union-attr]
            total_cost=b["cost"].quantize(Decimal("0.01")) if b["has_cost"] else None,  # type: ignore[union-attr]
        )
        for (ing, unit), b in sorted(ing_map.items())
    ]
    by_supplier = [
        SupplierProcurementSummary(
            supplier=sup,
            record_count=int(b["count"]),  # type: ignore[arg-type]
            total_cost=b["cost"].quantize(Decimal("0.01")) if b["has_cost"] else None,  # type: ignore[union-attr]
        )
        for sup, b in sorted(sup_map.items())
    ]
    by_date = [
        DateProcurementSummary(
            purchase_date=p_date,
            record_count=int(b["count"]),  # type: ignore[arg-type]
            total_cost=b["cost"].quantize(Decimal("0.01")) if b["has_cost"] else None,  # type: ignore[union-attr]
        )
        for p_date, b in sorted(date_map.items(), reverse=True)
    ]

    return ProcurementSummaryResponse(
        total_records=len(rows),
        total_cost=total_cost,
        by_ingredient=by_ingredient,
        by_supplier=by_supplier,
        by_date=by_date,
    )


@router.get("/procurement", response_model=PaginatedResponse[ProcurementResponse])
def list_procurement_records(
    search: str | None = Query(default=None, description="Search ingredient or supplier"),
    ingredient: str | None = Query(default=None),
    supplier: str | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> PaginatedResponse[ProcurementResponse]:
    """List procurement records with search, date filters, and pagination."""
    stmt = select(ProcurementRecord)
    count_stmt = select(func.count(ProcurementRecord.id))

    filters = []
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        filters.append(
            or_(
                ProcurementRecord.ingredient_name.ilike(pattern),
                ProcurementRecord.supplier.ilike(pattern),
            )
        )
    if ingredient and ingredient.strip():
        filters.append(ProcurementRecord.ingredient_name.ilike(f"%{ingredient.strip()}%"))
    if supplier and supplier.strip():
        filters.append(ProcurementRecord.supplier.ilike(f"%{supplier.strip()}%"))
    if date_from is not None:
        filters.append(ProcurementRecord.purchase_date >= date_from)
    if date_to is not None:
        filters.append(ProcurementRecord.purchase_date <= date_to)

    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    total = int(db.scalar(count_stmt) or 0)
    rows = db.scalars(
        stmt.order_by(ProcurementRecord.purchase_date.desc(), ProcurementRecord.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return PaginatedResponse[ProcurementResponse].create(
        items=[ProcurementResponse.model_validate(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.put("/procurement/{record_id}", response_model=ProcurementResponse)
def update_procurement_record(
    record_id: int,
    payload: ProcurementUpdate,
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> ProcurementResponse:
    """Update permitted procurement fields without changing staff attribution."""
    rec = db.scalar(select(ProcurementRecord).where(ProcurementRecord.id == record_id))
    if rec is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Procurement record not found",
        )

    updates = payload.model_dump(exclude_unset=True)
    if "unit" in updates:
        raw_unit = updates["unit"]
        if raw_unit.strip().lower() == rec.unit.strip().lower():
            updates["unit"] = rec.unit
        else:
            normalized = raw_unit.strip().lower()
            if normalized not in ALLOWED_PROCUREMENT_UNITS:
                allowed = ", ".join(ALLOWED_PROCUREMENT_UNITS)
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail=f"Unit must be one of: {allowed}",
                )
            updates["unit"] = normalized

    for field, value in updates.items():
        setattr(rec, field, value)

    try:
        db.commit()
        db.refresh(rec)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Invalid procurement update",
        ) from exc

    return ProcurementResponse.model_validate(rec)
