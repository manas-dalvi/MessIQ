import hashlib
from collections.abc import Generator
from datetime import timedelta

import pytest
from fastapi import APIRouter, Depends
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.api.deps import (
    require_admin,
    require_authenticated_user,
    require_mess_staff,
)
from app.core.security import create_access_token, hash_password
from app.database import engine, get_db
from app.main import app
from app.models.users import AdminUser

# Temporary test-only router to exercise RBAC dependencies end-to-end
_rbac_test_router = APIRouter(prefix="/_test_rbac")


@_rbac_test_router.get("/admin-only")
def _admin_only(user: AdminUser = Depends(require_admin)) -> dict[str, str]:
    return {"role": user.role, "email": user.email}


@_rbac_test_router.get("/mess-staff")
def _mess_staff(user: AdminUser = Depends(require_mess_staff)) -> dict[str, str]:
    return {"role": user.role, "email": user.email}


@_rbac_test_router.get("/any-auth")
def _any_auth(user: AdminUser = Depends(require_authenticated_user)) -> dict[str, str]:
    return {"role": user.role, "email": user.email}


app.include_router(_rbac_test_router)


def _legacy_pbkdf2_hash(password: str, salt_hex: str = "aa" * 16) -> str:
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), 120_000)
    return f"pbkdf2_sha256$120000${salt_hex}${dk.hex()}"


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    """Isolated, rollback-safe database session that preserves all existing synthetic data."""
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
def isolated_users(db_session: Session) -> dict[str, AdminUser]:
    admin = AdminUser(
        name="Test Admin",
        email="test.admin@example.test",
        password_hash=hash_password("AdminPass!123"),
        role="admin",
        is_active=True,
    )
    staff = AdminUser(
        name="Test Staff",
        email="test.staff@example.test",
        password_hash=hash_password("StaffPass!123"),
        role="mess_staff",
        is_active=True,
    )
    inactive = AdminUser(
        name="Inactive Staff",
        email="test.inactive@example.test",
        password_hash=hash_password("InactivePass!123"),
        role="mess_staff",
        is_active=False,
    )
    legacy = AdminUser(
        name="Legacy PBKDF2 Staff",
        email="test.legacy@example.test",
        password_hash=_legacy_pbkdf2_hash("LegacyPass!123"),
        role="mess_staff",
        is_active=True,
    )
    db_session.add_all([admin, staff, inactive, legacy])
    db_session.flush()
    return {"admin": admin, "staff": staff, "inactive": inactive, "legacy": legacy}


def test_admin_login_success(client: TestClient, isolated_users: dict[str, AdminUser]) -> None:
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": "test.admin@example.test", "password": "AdminPass!123"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["token_type"] == "bearer"
    assert body["access_token"]
    assert body["expires_in"] > 0
    assert body["user"]["email"] == "test.admin@example.test"
    assert body["user"]["role"] == "admin"
    assert "password_hash" not in body["user"]


def test_mess_staff_login_success(
    client: TestClient, isolated_users: dict[str, AdminUser]
) -> None:
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": "test.staff@example.test", "password": "StaffPass!123"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["user"]["role"] == "mess_staff"
    assert "password_hash" not in body["user"]


def test_login_incorrect_password(
    client: TestClient, isolated_users: dict[str, AdminUser]
) -> None:
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": "test.admin@example.test", "password": "WrongPassword!"},
    )
    assert resp.status_code == 401
    assert resp.json()["detail"] == "Invalid email or password"


def test_login_unknown_email(client: TestClient, isolated_users: dict[str, AdminUser]) -> None:
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": "nobody@example.test", "password": "AnyPassword!1"},
    )
    assert resp.status_code == 401
    assert resp.json()["detail"] == "Invalid email or password"


def test_login_inactive_user_rejected(
    client: TestClient, isolated_users: dict[str, AdminUser]
) -> None:
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": "test.inactive@example.test", "password": "InactivePass!123"},
    )
    assert resp.status_code == 401


def test_login_invalid_payload_422(client: TestClient) -> None:
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": "not-an-email", "password": ""},
    )
    assert resp.status_code == 422


def test_me_missing_bearer_token(client: TestClient) -> None:
    resp = client.get("/api/v1/auth/me")
    assert resp.status_code == 401


def test_me_invalid_token(client: TestClient) -> None:
    resp = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer not.a.valid.jwt"},
    )
    assert resp.status_code == 401


def test_me_expired_token(
    client: TestClient, isolated_users: dict[str, AdminUser]
) -> None:
    admin = isolated_users["admin"]
    expired_token, _, _ = create_access_token(
        user_id=admin.id,
        role=admin.role,
        expires_delta=timedelta(seconds=-10),
    )
    resp = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert resp.status_code == 401


def test_me_valid_token_and_no_password_hash(
    client: TestClient, isolated_users: dict[str, AdminUser]
) -> None:
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "test.admin@example.test", "password": "AdminPass!123"},
    )
    token = login_resp.json()["access_token"]
    me_resp = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_resp.status_code == 200
    data = me_resp.json()
    assert data["email"] == "test.admin@example.test"
    assert data["name"] == "Test Admin"
    assert data["role"] == "admin"
    assert data["is_active"] is True
    assert "password_hash" not in data


def test_logout_stateless_endpoint(
    client: TestClient, isolated_users: dict[str, AdminUser]
) -> None:
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "test.staff@example.test", "password": "StaffPass!123"},
    )
    token = login_resp.json()["access_token"]
    resp = client.post("/api/v1/auth/logout", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    assert "not revoked server-side" in resp.json()["detail"]


def test_admin_role_authorization(
    client: TestClient, isolated_users: dict[str, AdminUser]
) -> None:
    token = client.post(
        "/api/v1/auth/login",
        json={"email": "test.admin@example.test", "password": "AdminPass!123"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    assert client.get("/_test_rbac/admin-only", headers=headers).status_code == 200
    assert client.get("/_test_rbac/mess-staff", headers=headers).status_code == 200
    assert client.get("/_test_rbac/any-auth", headers=headers).status_code == 200


def test_mess_staff_role_authorization(
    client: TestClient, isolated_users: dict[str, AdminUser]
) -> None:
    token = client.post(
        "/api/v1/auth/login",
        json={"email": "test.staff@example.test", "password": "StaffPass!123"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # mess_staff cannot access admin-only endpoints
    assert client.get("/_test_rbac/admin-only", headers=headers).status_code == 403
    # mess_staff can access mess_staff and general authenticated endpoints
    assert client.get("/_test_rbac/mess-staff", headers=headers).status_code == 200
    assert client.get("/_test_rbac/any-auth", headers=headers).status_code == 200


def test_legacy_pbkdf2_verification_and_argon2_rehash(
    client: TestClient,
    db_session: Session,
    isolated_users: dict[str, AdminUser],
) -> None:
    legacy_user = isolated_users["legacy"]
    assert legacy_user.password_hash.startswith("pbkdf2_sha256$")

    resp = client.post(
        "/api/v1/auth/login",
        json={"email": "test.legacy@example.test", "password": "LegacyPass!123"},
    )
    assert resp.status_code == 200

    db_session.refresh(legacy_user)
    assert legacy_user.password_hash.startswith("$argon2id$")

    # Verify subsequent login succeeds with the upgraded Argon2id hash
    resp2 = client.post(
        "/api/v1/auth/login",
        json={"email": "test.legacy@example.test", "password": "LegacyPass!123"},
    )
    assert resp2.status_code == 200
