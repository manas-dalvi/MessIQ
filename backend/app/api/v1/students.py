from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import require_admin, require_mess_staff
from app.database import get_db
from app.models.users import AdminUser, Student
from app.schemas.common import PaginatedResponse
from app.schemas.students import (
    StudentCardUpdate,
    StudentCreate,
    StudentResponse,
    StudentStatusUpdate,
    StudentUpdate,
)

router = APIRouter(prefix="/students", tags=["Students"])


def _get_student_or_404(db: Session, student_id: int) -> Student:
    student = db.scalar(select(Student).where(Student.id == student_id))
    if student is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found")
    return student


def _check_student_uniqueness(
    db: Session,
    *,
    student_code: str | None = None,
    email: str | None = None,
    card_uid: str | None = None,
    exclude_id: int | None = None,
) -> None:
    if student_code is not None:
        stmt = select(Student.id).where(Student.student_code == student_code)
        if exclude_id is not None:
            stmt = stmt.where(Student.id != exclude_id)
        if db.scalar(stmt) is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Student code already exists",
            )

    if email is not None:
        stmt = select(Student.id).where(Student.email == email)
        if exclude_id is not None:
            stmt = stmt.where(Student.id != exclude_id)
        if db.scalar(stmt) is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Student email already exists",
            )

    if card_uid is not None:
        stmt = select(Student.id).where(Student.card_uid == card_uid)
        if exclude_id is not None:
            stmt = stmt.where(Student.id != exclude_id)
        if db.scalar(stmt) is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="RFID card UID is already assigned to another student",
            )


@router.get("", response_model=PaginatedResponse[StudentResponse])
def list_students(
    search: str | None = Query(default=None, description="Search by name, student_code, or email"),
    year: int | None = Query(default=None, ge=1, le=6, description="Filter by academic year"),
    department: str | None = Query(default=None, description="Filter by department"),
    is_active: bool | None = Query(default=None, description="Filter by active status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> PaginatedResponse[StudentResponse]:
    """List students with search, filtering, and pagination."""
    stmt = select(Student)
    count_stmt = select(func.count(Student.id))

    filters = []
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        filters.append(
            or_(
                Student.name.ilike(pattern),
                Student.student_code.ilike(pattern),
                Student.email.ilike(pattern),
            )
        )
    if year is not None:
        filters.append(Student.year == year)
    if department and department.strip():
        filters.append(Student.department.ilike(department.strip()))
    if is_active is not None:
        filters.append(Student.is_active == is_active)

    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    total = int(db.scalar(count_stmt) or 0)
    rows = db.scalars(
        stmt.order_by(Student.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return PaginatedResponse[StudentResponse].create(
        items=[StudentResponse.model_validate(row) for row in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/{student_id}", response_model=StudentResponse)
def get_student(
    student_id: int,
    _current_user: AdminUser = Depends(require_mess_staff),
    db: Session = Depends(get_db),
) -> StudentResponse:
    """Retrieve a single student record by ID."""
    student = _get_student_or_404(db, student_id)
    return StudentResponse.model_validate(student)


@router.post("", response_model=StudentResponse, status_code=status.HTTP_201_CREATED)
def create_student(
    payload: StudentCreate,
    _current_user: AdminUser = Depends(require_admin),
    db: Session = Depends(get_db),
) -> StudentResponse:
    """Create a new student (admin only)."""
    _check_student_uniqueness(
        db,
        student_code=payload.student_code,
        email=payload.email,
        card_uid=payload.card_uid,
    )

    student = Student(
        student_code=payload.student_code,
        card_uid=payload.card_uid,
        name=payload.name,
        department=payload.department,
        year=payload.year,
        email=payload.email,
        phone=payload.phone,
        is_active=payload.is_active,
    )
    db.add(student)
    try:
        db.commit()
        db.refresh(student)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Student unique constraint conflict",
        ) from exc

    return StudentResponse.model_validate(student)


@router.put("/{student_id}", response_model=StudentResponse)
def update_student(
    student_id: int,
    payload: StudentUpdate,
    _current_user: AdminUser = Depends(require_admin),
    db: Session = Depends(get_db),
) -> StudentResponse:
    """Update permitted student fields (admin only)."""
    student = _get_student_or_404(db, student_id)
    updates = payload.model_dump(exclude_unset=True)

    _check_student_uniqueness(
        db,
        student_code=updates.get("student_code"),
        email=updates.get("email"),
        card_uid=updates.get("card_uid"),
        exclude_id=student.id,
    )

    for field, value in updates.items():
        setattr(student, field, value)

    try:
        db.commit()
        db.refresh(student)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Student unique constraint conflict",
        ) from exc

    return StudentResponse.model_validate(student)


@router.patch("/{student_id}/status", response_model=StudentResponse)
def update_student_status(
    student_id: int,
    payload: StudentStatusUpdate,
    _current_user: AdminUser = Depends(require_admin),
    db: Session = Depends(get_db),
) -> StudentResponse:
    """Activate or deactivate a student without deleting historical records (admin only)."""
    student = _get_student_or_404(db, student_id)
    student.is_active = payload.is_active
    db.commit()
    db.refresh(student)
    return StudentResponse.model_validate(student)


@router.patch("/{student_id}/card", response_model=StudentResponse)
def update_student_card(
    student_id: int,
    payload: StudentCardUpdate,
    _current_user: AdminUser = Depends(require_admin),
    db: Session = Depends(get_db),
) -> StudentResponse:
    """Register, replace, or clear a student's RFID card UID (admin only)."""
    student = _get_student_or_404(db, student_id)
    _check_student_uniqueness(db, card_uid=payload.card_uid, exclude_id=student.id)

    student.card_uid = payload.card_uid
    try:
        db.commit()
        db.refresh(student)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="RFID card UID is already assigned to another student",
        ) from exc

    return StudentResponse.model_validate(student)
