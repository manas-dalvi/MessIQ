from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import require_admin
from app.core.security import hash_password
from app.database import get_db
from app.models.users import AdminUser
from app.schemas.common import PaginatedResponse
from app.schemas.staff import (
    StaffCreate,
    StaffResponse,
    StaffRoleUpdate,
    StaffStatusUpdate,
    StaffUpdate,
)

router = APIRouter(prefix="/staff", tags=["Staff"])


def _get_staff_or_404(db: Session, staff_id: int) -> AdminUser:
    staff = db.scalar(select(AdminUser).where(AdminUser.id == staff_id))
    if staff is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Staff account not found")
    return staff


def _count_other_active_admins(db: Session, exclude_id: int) -> int:
    count = db.scalar(
        select(func.count(AdminUser.id)).where(
            AdminUser.role == "admin",
            AdminUser.is_active.is_(True),
            AdminUser.id != exclude_id,
        )
    )
    return int(count or 0)


@router.get("", response_model=PaginatedResponse[StaffResponse])
def list_staff(
    search: str | None = Query(default=None, description="Search by name or email"),
    role: Literal["admin", "mess_staff"] | None = Query(default=None, description="Filter by role"),
    is_active: bool | None = Query(default=None, description="Filter by active status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _current_admin: AdminUser = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PaginatedResponse[StaffResponse]:
    """List staff accounts with search, filtering, and pagination (admin only)."""
    stmt = select(AdminUser)
    count_stmt = select(func.count(AdminUser.id))

    filters = []
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        filters.append(or_(AdminUser.name.ilike(pattern), AdminUser.email.ilike(pattern)))
    if role is not None:
        filters.append(AdminUser.role == role)
    if is_active is not None:
        filters.append(AdminUser.is_active == is_active)

    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    total = int(db.scalar(count_stmt) or 0)
    rows = db.scalars(
        stmt.order_by(AdminUser.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return PaginatedResponse[StaffResponse].create(
        items=[StaffResponse.model_validate(row) for row in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/{staff_id}", response_model=StaffResponse)
def get_staff(
    staff_id: int,
    _current_admin: AdminUser = Depends(require_admin),
    db: Session = Depends(get_db),
) -> StaffResponse:
    """Retrieve a single staff account without password hash (admin only)."""
    staff = _get_staff_or_404(db, staff_id)
    return StaffResponse.model_validate(staff)


@router.post("", response_model=StaffResponse, status_code=status.HTTP_201_CREATED)
def create_staff(
    payload: StaffCreate,
    _current_admin: AdminUser = Depends(require_admin),
    db: Session = Depends(get_db),
) -> StaffResponse:
    """Create a new mess_staff account with Argon2id password hashing (admin only)."""
    if db.scalar(select(AdminUser.id).where(AdminUser.email == payload.email)) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Staff email already exists",
        )

    staff = AdminUser(
        name=payload.name,
        email=payload.email,
        password_hash=hash_password(payload.password),
        role=payload.role,
        is_active=payload.is_active,
    )
    db.add(staff)
    try:
        db.commit()
        db.refresh(staff)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Staff email already exists",
        ) from exc

    return StaffResponse.model_validate(staff)


@router.put("/{staff_id}", response_model=StaffResponse)
def update_staff(
    staff_id: int,
    payload: StaffUpdate,
    _current_admin: AdminUser = Depends(require_admin),
    db: Session = Depends(get_db),
) -> StaffResponse:
    """Update permitted staff profile details (admin only)."""
    staff = _get_staff_or_404(db, staff_id)
    updates = payload.model_dump(exclude_unset=True)

    if "email" in updates:
        existing = db.scalar(
            select(AdminUser.id).where(
                AdminUser.email == updates["email"],
                AdminUser.id != staff.id,
            )
        )
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Staff email already exists",
            )

    for field, value in updates.items():
        setattr(staff, field, value)

    try:
        db.commit()
        db.refresh(staff)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Staff email already exists",
        ) from exc

    return StaffResponse.model_validate(staff)


@router.patch("/{staff_id}/status", response_model=StaffResponse)
def update_staff_status(
    staff_id: int,
    payload: StaffStatusUpdate,
    _current_admin: AdminUser = Depends(require_admin),
    db: Session = Depends(get_db),
) -> StaffResponse:
    """Activate or deactivate a staff account while protecting the last active admin."""
    staff = _get_staff_or_404(db, staff_id)

    if staff.role == "admin" and staff.is_active and not payload.is_active:
        if _count_other_active_admins(db, staff.id) == 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot deactivate the last active administrator",
            )

    staff.is_active = payload.is_active
    db.commit()
    db.refresh(staff)
    return StaffResponse.model_validate(staff)


@router.patch("/{staff_id}/role", response_model=StaffResponse)
def update_staff_role(
    staff_id: int,
    payload: StaffRoleUpdate,
    _current_admin: AdminUser = Depends(require_admin),
    db: Session = Depends(get_db),
) -> StaffResponse:
    """Change a staff account's role while protecting the last active admin."""
    staff = _get_staff_or_404(db, staff_id)

    if staff.role == "admin" and payload.role != "admin" and staff.is_active:
        if _count_other_active_admins(db, staff.id) == 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot demote the last active administrator",
            )

    staff.role = payload.role
    db.commit()
    db.refresh(staff)
    return StaffResponse.model_validate(staff)
