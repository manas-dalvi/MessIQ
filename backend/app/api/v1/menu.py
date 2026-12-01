from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import require_admin, require_mess_staff
from app.database import get_db
from app.models.menu import MenuItem
from app.models.users import AdminUser
from app.schemas.common import PaginatedResponse
from app.schemas.menu import (
    MenuItemCreate,
    MenuItemResponse,
    MenuItemStatusUpdate,
    MenuItemUpdate,
)

router = APIRouter(prefix="/menu-items", tags=["Menu"])


def _get_menu_item_or_404(db: Session, item_id: int) -> MenuItem:
    item = db.scalar(select(MenuItem).where(MenuItem.id == item_id))
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Menu item not found")
    return item


@router.get("", response_model=PaginatedResponse[MenuItemResponse])
def list_menu_items(
    search: str | None = Query(default=None, description="Search by dish name"),
    category: str | None = Query(default=None, description="Filter by category"),
    is_active: bool | None = Query(default=None, description="Filter by active status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> PaginatedResponse[MenuItemResponse]:
    """List menu items with search, filtering, and pagination."""
    stmt = select(MenuItem)
    count_stmt = select(func.count(MenuItem.id))

    filters = []
    if search and search.strip():
        filters.append(MenuItem.name.ilike(f"%{search.strip()}%"))
    if category and category.strip():
        filters.append(MenuItem.category.ilike(category.strip()))
    if is_active is not None:
        filters.append(MenuItem.is_active == is_active)

    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    total = int(db.scalar(count_stmt) or 0)
    rows = db.scalars(
        stmt.order_by(MenuItem.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return PaginatedResponse[MenuItemResponse].create(
        items=[MenuItemResponse.model_validate(row) for row in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.post("", response_model=MenuItemResponse, status_code=status.HTTP_201_CREATED)
def create_menu_item(
    payload: MenuItemCreate,
    _current_admin: AdminUser = Depends(require_admin),
    db: Session = Depends(get_db),
) -> MenuItemResponse:
    """Create a new menu item (admin only)."""
    existing = db.scalar(
        select(MenuItem.id).where(func.lower(MenuItem.name) == payload.name.lower())
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Menu item with this name already exists",
        )

    item = MenuItem(
        name=payload.name,
        category=payload.category,
        description=payload.description,
        is_active=payload.is_active,
    )
    db.add(item)
    try:
        db.commit()
        db.refresh(item)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Menu item unique constraint conflict",
        ) from exc

    return MenuItemResponse.model_validate(item)


@router.get("/{item_id}", response_model=MenuItemResponse)
def get_menu_item(
    item_id: int,
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> MenuItemResponse:
    """Retrieve a single menu item by ID."""
    item = _get_menu_item_or_404(db, item_id)
    return MenuItemResponse.model_validate(item)


@router.put("/{item_id}", response_model=MenuItemResponse)
def update_menu_item(
    item_id: int,
    payload: MenuItemUpdate,
    _current_admin: AdminUser = Depends(require_admin),
    db: Session = Depends(get_db),
) -> MenuItemResponse:
    """Update menu item details (admin only)."""
    item = _get_menu_item_or_404(db, item_id)
    updates = payload.model_dump(exclude_unset=True)

    if "name" in updates:
        dup = db.scalar(
            select(MenuItem.id).where(
                func.lower(MenuItem.name) == updates["name"].lower(),
                MenuItem.id != item.id,
            )
        )
        if dup is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Menu item with this name already exists",
            )

    for field, value in updates.items():
        setattr(item, field, value)

    try:
        db.commit()
        db.refresh(item)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Menu item unique constraint conflict",
        ) from exc

    return MenuItemResponse.model_validate(item)


@router.patch("/{item_id}/status", response_model=MenuItemResponse)
def update_menu_item_status(
    item_id: int,
    payload: MenuItemStatusUpdate,
    _current_admin: AdminUser = Depends(require_admin),
    db: Session = Depends(get_db),
) -> MenuItemResponse:
    """Activate or deactivate a menu item without deleting historical records (admin only)."""
    item = _get_menu_item_or_404(db, item_id)
    item.is_active = payload.is_active
    db.commit()
    db.refresh(item)
    return MenuItemResponse.model_validate(item)
