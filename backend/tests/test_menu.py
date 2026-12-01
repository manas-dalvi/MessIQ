from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.database import engine, get_db
from app.main import app
from app.models.menu import MenuItem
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
def menu_headers(db_session: Session) -> dict[str, dict[str, str]]:
    admin = AdminUser(
        name="Menu Test Admin",
        email="menu.admin@example.test",
        password_hash=hash_password("AdminPass!123"),
        role="admin",
        is_active=True,
    )
    staff = AdminUser(
        name="Menu Test Staff",
        email="menu.staff@example.test",
        password_hash=hash_password("StaffPass!123"),
        role="mess_staff",
        is_active=True,
    )
    db_session.add_all([admin, staff])
    db_session.flush()
    admin_tok, _, _ = create_access_token(admin.id, admin.role)
    staff_tok, _, _ = create_access_token(staff.id, staff.role)
    return {
        "admin": {"Authorization": f"Bearer {admin_tok}"},
        "staff": {"Authorization": f"Bearer {staff_tok}"},
    }


@pytest.fixture()
def sample_dish(db_session: Session) -> MenuItem:
    dish = MenuItem(
        name="Test Special Khichdi",
        category="Rice",
        description="Comfort rice and lentil dish",
        is_active=True,
    )
    db_session.add(dish)
    db_session.flush()
    return dish


def test_menu_unauthorized_rejected(client: TestClient) -> None:
    assert client.get("/api/v1/menu-items").status_code == 401
    assert (
        client.post(
            "/api/v1/menu-items",
            json={"name": "X", "category": "Rice"},
        ).status_code
        == 401
    )


def test_admin_can_create_and_staff_can_read_menu_items(
    client: TestClient, menu_headers: dict[str, dict[str, str]]
) -> None:
    r_create = client.post(
        "/api/v1/menu-items",
        headers=menu_headers["admin"],
        json={
            "name": "Test Paneer Tikka",
            "category": "Main course",
            "description": "Grilled cottage cheese",
        },
    )
    assert r_create.status_code == 201
    item_id = r_create.json()["id"]

    # Mess staff can read, but cannot create/update/change status
    assert client.get("/api/v1/menu-items", headers=menu_headers["staff"]).status_code == 200
    assert (
        client.get(f"/api/v1/menu-items/{item_id}", headers=menu_headers["staff"]).status_code
        == 200
    )
    assert (
        client.post(
            "/api/v1/menu-items",
            headers=menu_headers["staff"],
            json={"name": "Blocked Dish", "category": "Rice"},
        ).status_code
        == 403
    )


def test_duplicate_menu_item_name_rejected_409(
    client: TestClient,
    menu_headers: dict[str, dict[str, str]],
    sample_dish: MenuItem,
) -> None:
    resp = client.post(
        "/api/v1/menu-items",
        headers=menu_headers["admin"],
        json={"name": sample_dish.name.lower(), "category": "Rice"},
    )
    assert resp.status_code == 409


def test_menu_item_search_filter_update_and_status(
    client: TestClient,
    menu_headers: dict[str, dict[str, str]],
    sample_dish: MenuItem,
) -> None:
    r_search = client.get(
        "/api/v1/menu-items?search=Khichdi&category=Rice&is_active=true",
        headers=menu_headers["staff"],
    )
    assert r_search.status_code == 200
    assert r_search.json()["total"] == 1

    r_upd = client.put(
        f"/api/v1/menu-items/{sample_dish.id}",
        headers=menu_headers["admin"],
        json={"description": "Updated description"},
    )
    assert r_upd.status_code == 200
    assert r_upd.json()["description"] == "Updated description"

    r_deact = client.patch(
        f"/api/v1/menu-items/{sample_dish.id}/status",
        headers=menu_headers["admin"],
        json={"is_active": False},
    )
    assert r_deact.status_code == 200
    assert r_deact.json()["is_active"] is False

    # Staff cannot update or change status
    assert (
        client.put(
            f"/api/v1/menu-items/{sample_dish.id}",
            headers=menu_headers["staff"],
            json={"name": "Hack"},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/menu-items/{sample_dish.id}/status",
            headers=menu_headers["staff"],
            json={"is_active": True},
        ).status_code
        == 403
    )


def test_unknown_menu_item_404(
    client: TestClient, menu_headers: dict[str, dict[str, str]]
) -> None:
    assert (
        client.get("/api/v1/menu-items/9999999", headers=menu_headers["admin"]).status_code
        == 404
    )
