from collections.abc import Generator
from datetime import date, time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.database import engine, get_db
from app.main import app
from app.models.menu import MealSession, MenuItem, SessionMenuItem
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
def meal_headers(db_session: Session) -> dict[str, dict[str, str]]:
    admin = AdminUser(
        name="Meal Test Admin",
        email="meal.admin@example.test",
        password_hash=hash_password("AdminPass!123"),
        role="admin",
        is_active=True,
    )
    staff = AdminUser(
        name="Meal Test Staff",
        email="meal.staff@example.test",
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


def test_meal_session_crud_and_permissions(
    client: TestClient, meal_headers: dict[str, dict[str, str]]
) -> None:
    # Unauthenticated
    assert client.get("/api/v1/meals").status_code == 401

    # Admin creates future session
    r_create = client.post(
        "/api/v1/meals",
        headers=meal_headers["admin"],
        json={
            "session_date": "2026-12-01",
            "meal_type": "lunch",
            "start_time": "12:30:00",
            "end_time": "14:30:00",
            "notes": "Test lunch session",
        },
    )
    assert r_create.status_code == 201
    sid = r_create.json()["id"]

    # Staff can read, cannot create/update
    assert client.get("/api/v1/meals", headers=meal_headers["staff"]).status_code == 200
    assert client.get(f"/api/v1/meals/{sid}", headers=meal_headers["staff"]).status_code == 200
    assert (
        client.post(
            "/api/v1/meals",
            headers=meal_headers["staff"],
            json={"session_date": "2026-12-02", "meal_type": "dinner"},
        ).status_code
        == 403
    )

    # Duplicate (session_date, meal_type) rejected with 409
    r_dup = client.post(
        "/api/v1/meals",
        headers=meal_headers["admin"],
        json={"session_date": "2026-12-01", "meal_type": "lunch"},
    )
    assert r_dup.status_code == 409

    # Invalid meal_type rejected with 422
    r_bad = client.post(
        "/api/v1/meals",
        headers=meal_headers["admin"],
        json={"session_date": "2026-12-01", "meal_type": "brunch"},
    )
    assert r_bad.status_code == 422

    # Admin updates session notes
    r_upd = client.put(
        f"/api/v1/meals/{sid}",
        headers=meal_headers["admin"],
        json={"notes": "Updated lunch notes"},
    )
    assert r_upd.status_code == 200
    assert r_upd.json()["notes"] == "Updated lunch notes"


def test_session_menu_assignment_and_removal(
    client: TestClient,
    db_session: Session,
    meal_headers: dict[str, dict[str, str]],
) -> None:
    session_obj = MealSession(
        session_date=date(2026, 12, 2),
        meal_type="dinner",
        start_time=time(19, 30),
        end_time=time(21, 30),
    )
    active_dish = MenuItem(name="Test Dal", category="Dal", is_active=True)
    inactive_dish = MenuItem(name="Test Old Dish", category="Dal", is_active=False)
    db_session.add_all([session_obj, active_dish, inactive_dish])
    db_session.flush()

    # Inactive menu item cannot be scheduled
    r_inact = client.post(
        f"/api/v1/meals/{session_obj.id}/menu",
        headers=meal_headers["admin"],
        json={"items": [{"menu_item_id": inactive_dish.id, "display_order": 1}]},
    )
    assert r_inact.status_code == 422

    # Nonexistent menu item returns 404
    r_missing = client.post(
        f"/api/v1/meals/{session_obj.id}/menu",
        headers=meal_headers["admin"],
        json={"items": [{"menu_item_id": 9999999, "display_order": 1}]},
    )
    assert r_missing.status_code == 404

    # Assign active dish
    r_assign = client.post(
        f"/api/v1/meals/{session_obj.id}/menu",
        headers=meal_headers["admin"],
        json={"items": [{"menu_item_id": active_dish.id, "display_order": 1}]},
    )
    assert r_assign.status_code == 201
    assert len(r_assign.json()) == 1

    # Duplicate assignment rejected with 409
    r_dup = client.post(
        f"/api/v1/meals/{session_obj.id}/menu",
        headers=meal_headers["admin"],
        json={"items": [{"menu_item_id": active_dish.id, "display_order": 2}]},
    )
    assert r_dup.status_code == 409

    # Staff can read session menu, cannot assign or remove
    assert (
        client.get(f"/api/v1/meals/{session_obj.id}/menu", headers=meal_headers["staff"]).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/v1/meals/{session_obj.id}/menu/{active_dish.id}/remove",
            headers=meal_headers["staff"],
        ).status_code
        == 403
    )

    # Admin can remove dish with no historical dependencies
    r_rem = client.post(
        f"/api/v1/meals/{session_obj.id}/menu/{active_dish.id}/remove",
        headers=meal_headers["admin"],
    )
    assert r_rem.status_code == 200


def test_historical_session_menu_removal_blocked_409(
    client: TestClient,
    db_session: Session,
    meal_headers: dict[str, dict[str, str]],
) -> None:
    # Pick an existing seeded session_menu_item that has food_production/feedback
    smi = db_session.scalar(select(SessionMenuItem).limit(1))
    assert smi is not None

    resp = client.post(
        f"/api/v1/meals/{smi.session_id}/menu/{smi.menu_item_id}/remove",
        headers=meal_headers["admin"],
    )
    assert resp.status_code == 409
