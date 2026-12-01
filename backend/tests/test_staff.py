from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.database import engine, get_db
from app.main import app
from app.models.users import AdminUser


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    connection = engine.connect()
    transaction = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    try:
        yield session
    finally:
        session.close()
        transaction.rollback()
        connection.close()


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()


@pytest.fixture()
def staff_context(db_session: Session) -> dict[str, object]:
    admin = AdminUser(
        name="Staff Test Admin",
        email="stf.admin@example.test",
        password_hash=hash_password("AdminPass!123"),
        role="admin",
        is_active=True,
    )
    staff = AdminUser(
        name="Staff Test Worker",
        email="stf.worker@example.test",
        password_hash=hash_password("WorkerPass!123"),
        role="mess_staff",
        is_active=True,
    )
    db_session.add_all([admin, staff])
    db_session.flush()
    admin_tok, _, _ = create_access_token(admin.id, admin.role)
    staff_tok, _, _ = create_access_token(staff.id, staff.role)
    return {
        "admin": admin,
        "staff": staff,
        "admin_headers": {"Authorization": f"Bearer {admin_tok}"},
        "staff_headers": {"Authorization": f"Bearer {staff_tok}"},
    }


def test_admin_can_list_staff(client: TestClient, staff_context: dict[str, object]) -> None:
    resp = client.get("/api/v1/staff", headers=staff_context["admin_headers"])  # type: ignore[arg-type]
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] >= 5
    for item in data["items"]:
        assert "password_hash" not in item


def test_mess_staff_cannot_list_staff(
    client: TestClient, staff_context: dict[str, object]
) -> None:
    resp = client.get("/api/v1/staff", headers=staff_context["staff_headers"])  # type: ignore[arg-type]
    assert resp.status_code == 403


def test_admin_can_create_mess_staff_argon2(
    client: TestClient,
    db_session: Session,
    staff_context: dict[str, object],
) -> None:
    resp = client.post(
        "/api/v1/staff",
        headers=staff_context["admin_headers"],  # type: ignore[arg-type]
        json={
            "name": "New Mess Staff",
            "email": "new.staff@example.test",
            "password": "StrongPassword!1",
            "role": "mess_staff",
        },
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["role"] == "mess_staff"
    assert "password_hash" not in body

    created = db_session.scalar(select(AdminUser).where(AdminUser.id == body["id"]))
    assert created is not None
    assert created.password_hash.startswith("$argon2id$")


def test_mess_staff_cannot_create_staff(
    client: TestClient, staff_context: dict[str, object]
) -> None:
    resp = client.post(
        "/api/v1/staff",
        headers=staff_context["staff_headers"],  # type: ignore[arg-type]
        json={
            "name": "Unauthorized Staff",
            "email": "unauth.staff@example.test",
            "password": "StrongPassword!1",
        },
    )
    assert resp.status_code == 403


def test_cannot_create_admin_via_staff_post(
    client: TestClient, staff_context: dict[str, object]
) -> None:
    resp = client.post(
        "/api/v1/staff",
        headers=staff_context["admin_headers"],  # type: ignore[arg-type]
        json={
            "name": "Sneaky Admin",
            "email": "sneaky.admin@example.test",
            "password": "StrongPassword!1",
            "role": "admin",
        },
    )
    assert resp.status_code == 422


def test_duplicate_staff_email_rejected(
    client: TestClient, staff_context: dict[str, object]
) -> None:
    staff: AdminUser = staff_context["staff"]  # type: ignore[assignment]
    resp = client.post(
        "/api/v1/staff",
        headers=staff_context["admin_headers"],  # type: ignore[arg-type]
        json={
            "name": "Dup Email Staff",
            "email": staff.email,
            "password": "StrongPassword!1",
        },
    )
    assert resp.status_code == 409


def test_admin_can_update_permitted_staff_details(
    client: TestClient, staff_context: dict[str, object]
) -> None:
    staff: AdminUser = staff_context["staff"]  # type: ignore[assignment]
    resp = client.put(
        f"/api/v1/staff/{staff.id}",
        headers=staff_context["admin_headers"],  # type: ignore[arg-type]
        json={"name": "Updated Staff Name"},
    )
    assert resp.status_code == 200
    assert resp.json()["name"] == "Updated Staff Name"


def test_invalid_role_change_rejected(
    client: TestClient, staff_context: dict[str, object]
) -> None:
    staff: AdminUser = staff_context["staff"]  # type: ignore[assignment]
    resp = client.patch(
        f"/api/v1/staff/{staff.id}/role",
        headers=staff_context["admin_headers"],  # type: ignore[arg-type]
        json={"role": "superadmin"},
    )
    assert resp.status_code == 422


def test_valid_role_change_works(
    client: TestClient, staff_context: dict[str, object]
) -> None:
    staff: AdminUser = staff_context["staff"]  # type: ignore[assignment]
    resp = client.patch(
        f"/api/v1/staff/{staff.id}/role",
        headers=staff_context["admin_headers"],  # type: ignore[arg-type]
        json={"role": "admin"},
    )
    assert resp.status_code == 200
    assert resp.json()["role"] == "admin"


def test_staff_deactivation_and_auth_rejection(
    client: TestClient, staff_context: dict[str, object]
) -> None:
    staff: AdminUser = staff_context["staff"]  # type: ignore[assignment]
    resp = client.patch(
        f"/api/v1/staff/{staff.id}/status",
        headers=staff_context["admin_headers"],  # type: ignore[arg-type]
        json={"is_active": False},
    )
    assert resp.status_code == 200
    assert resp.json()["is_active"] is False

    # Existing JWT and fresh login must both be rejected
    me_resp = client.get("/api/v1/auth/me", headers=staff_context["staff_headers"])  # type: ignore[arg-type]
    assert me_resp.status_code == 401
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": staff.email, "password": "WorkerPass!123"},
    )
    assert login_resp.status_code == 401


def test_unknown_staff_returns_404(
    client: TestClient, staff_context: dict[str, object]
) -> None:
    resp = client.get("/api/v1/staff/9999999", headers=staff_context["admin_headers"])  # type: ignore[arg-type]
    assert resp.status_code == 404


def test_last_active_admin_protection(
    client: TestClient,
    db_session: Session,
    staff_context: dict[str, object],
) -> None:
    # Deactivate any other admins within this rolled-back test transaction
    current_admin: AdminUser = staff_context["admin"]  # type: ignore[assignment]
    other_admins = db_session.scalars(
        select(AdminUser).where(AdminUser.role == "admin", AdminUser.id != current_admin.id)
    ).all()
    for a in other_admins:
        a.is_active = False
    db_session.flush()

    r_deact = client.patch(
        f"/api/v1/staff/{current_admin.id}/status",
        headers=staff_context["admin_headers"],  # type: ignore[arg-type]
        json={"is_active": False},
    )
    assert r_deact.status_code == 409

    r_demote = client.patch(
        f"/api/v1/staff/{current_admin.id}/role",
        headers=staff_context["admin_headers"],  # type: ignore[arg-type]
        json={"role": "mess_staff"},
    )
    assert r_demote.status_code == 409
