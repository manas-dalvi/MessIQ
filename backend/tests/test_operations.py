from collections.abc import Generator
from datetime import date, time

import pytest
from fastapi.testclient import TestClient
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
def ops_context(db_session: Session) -> dict[str, object]:
    admin = AdminUser(
        name="Ops Test Admin",
        email="ops.admin@example.test",
        password_hash=hash_password("AdminPass!123"),
        role="admin",
        is_active=True,
    )
    staff = AdminUser(
        name="Ops Test Staff",
        email="ops.staff@example.test",
        password_hash=hash_password("StaffPass!123"),
        role="mess_staff",
        is_active=True,
    )
    sess = MealSession(
        session_date=date(2026, 12, 15),
        meal_type="lunch",
        start_time=time(12, 30),
        end_time=time(14, 30),
    )
    dish_kg = MenuItem(name="Ops Test Rice", category="Rice", is_active=True)
    dish_l = MenuItem(name="Ops Test Dal", category="Dal", is_active=True)
    dish_p = MenuItem(name="Ops Test Roti", category="Bread", is_active=True)
    db_session.add_all([admin, staff, sess, dish_kg, dish_l, dish_p])
    db_session.flush()

    smi_kg = SessionMenuItem(session_id=sess.id, menu_item_id=dish_kg.id, display_order=1)
    smi_l = SessionMenuItem(session_id=sess.id, menu_item_id=dish_l.id, display_order=2)
    smi_p = SessionMenuItem(session_id=sess.id, menu_item_id=dish_p.id, display_order=3)
    db_session.add_all([smi_kg, smi_l, smi_p])
    db_session.flush()

    admin_tok, _, _ = create_access_token(admin.id, admin.role)
    staff_tok, _, _ = create_access_token(staff.id, staff.role)
    return {
        "admin": admin,
        "staff": staff,
        "session": sess,
        "smi_kg": smi_kg,
        "smi_l": smi_l,
        "smi_p": smi_p,
        "admin_headers": {"Authorization": f"Bearer {admin_tok}"},
        "staff_headers": {"Authorization": f"Bearer {staff_tok}"},
    }


def test_unauthenticated_operations_rejected_401(client: TestClient) -> None:
    assert client.get("/api/v1/operations/production").status_code == 401
    assert client.get("/api/v1/operations/production/summary").status_code == 401
    assert client.get("/api/v1/operations/waste-report").status_code == 401
    assert client.get("/api/v1/operations/procurement").status_code == 401
    assert client.get("/api/v1/operations/procurement/summary").status_code == 401
    assert (
        client.post(
            "/api/v1/operations/production",
            json={
                "session_menu_item_id": 1,
                "prepared_quantity": "10.00",
                "leftover_quantity": "1.00",
                "unit": "kg",
            },
        ).status_code
        == 401
    )


def test_production_crud_validation_and_zero_cases(
    client: TestClient, ops_context: dict[str, object]
) -> None:
    staff_h: dict[str, str] = ops_context["staff_headers"]  # type: ignore[assignment]
    admin_h: dict[str, str] = ops_context["admin_headers"]  # type: ignore[assignment]
    staff: AdminUser = ops_context["staff"]  # type: ignore[assignment]
    smi_kg: SessionMenuItem = ops_context["smi_kg"]  # type: ignore[assignment]
    smi_l: SessionMenuItem = ops_context["smi_l"]  # type: ignore[assignment]
    smi_p: SessionMenuItem = ops_context["smi_p"]  # type: ignore[assignment]

    # Missing session_menu_item -> 404
    assert (
        client.post(
            "/api/v1/operations/production",
            headers=staff_h,
            json={
                "session_menu_item_id": 9999999,
                "prepared_quantity": "10.00",
                "leftover_quantity": "1.00",
                "unit": "kg",
            },
        ).status_code
        == 404
    )

    # Negative prepared, negative leftover, leftover > prepared -> 422
    assert (
        client.post(
            "/api/v1/operations/production",
            headers=staff_h,
            json={
                "session_menu_item_id": smi_kg.id,
                "prepared_quantity": "-1.00",
                "leftover_quantity": "0.00",
                "unit": "kg",
            },
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/operations/production",
            headers=staff_h,
            json={
                "session_menu_item_id": smi_kg.id,
                "prepared_quantity": "10.00",
                "leftover_quantity": "-0.50",
                "unit": "kg",
            },
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/operations/production",
            headers=staff_h,
            json={
                "session_menu_item_id": smi_kg.id,
                "prepared_quantity": "10.00",
                "leftover_quantity": "12.00",
                "unit": "kg",
            },
        ).status_code
        == 422
    )

    # Create kg production (staff)
    r_kg = client.post(
        "/api/v1/operations/production",
        headers=staff_h,
        json={
            "session_menu_item_id": smi_kg.id,
            "prepared_quantity": "50.00",
            "leftover_quantity": "5.00",
            "unit": "kg",
        },
    )
    assert r_kg.status_code == 201
    prod_id = r_kg.json()["id"]
    assert r_kg.json()["recorded_by_id"] == staff.id
    assert r_kg.json()["estimated_consumed_quantity"] == "45.00"
    assert r_kg.json()["waste_percentage"] == "10.00"

    # Duplicate production rejected -> 409
    assert (
        client.post(
            "/api/v1/operations/production",
            headers=admin_h,
            json={
                "session_menu_item_id": smi_kg.id,
                "prepared_quantity": "20.00",
                "leftover_quantity": "0.00",
                "unit": "kg",
            },
        ).status_code
        == 409
    )

    # Update production (admin), preserving recorded_by_id
    r_upd = client.put(
        f"/api/v1/operations/production/{prod_id}",
        headers=admin_h,
        json={"leftover_quantity": "10.00"},
    )
    assert r_upd.status_code == 200
    assert r_upd.json()["waste_percentage"] == "20.00"
    assert r_upd.json()["recorded_by_id"] == staff.id

    # Zero prepared quantity & multiple units (liters + portions) handled safely
    assert (
        client.post(
            "/api/v1/operations/production",
            headers=staff_h,
            json={
                "session_menu_item_id": smi_l.id,
                "prepared_quantity": "0.00",
                "leftover_quantity": "0.00",
                "unit": "liters",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/v1/operations/production",
            headers=staff_h,
            json={
                "session_menu_item_id": smi_p.id,
                "prepared_quantity": "200.00",
                "leftover_quantity": "20.00",
                "unit": "portions",
            },
        ).status_code
        == 201
    )

    # Waste report & summary keep kg, liters, and portions strictly separate and handle zero attendance
    r_waste = client.get(
        "/api/v1/operations/waste-report?session_date=2026-12-15",
        headers=admin_h,
    )
    assert r_waste.status_code == 200
    units = {u["unit"]: u for u in r_waste.json()["by_unit"]}
    assert set(units.keys()) == {"kg", "liters", "portions"}
    assert units["kg"]["prepared_quantity"] == "50.00"
    assert units["kg"]["waste_percentage"] == "20.00"
    assert units["kg"]["average_waste_per_attendee"] is None  # zero attendance handled safely
    assert units["liters"]["waste_percentage"] == "0.00"
    assert units["portions"]["prepared_quantity"] == "200.00"


def test_procurement_crud_filters_and_summary(
    client: TestClient, ops_context: dict[str, object]
) -> None:
    staff_h: dict[str, str] = ops_context["staff_headers"]  # type: ignore[assignment]
    admin_h: dict[str, str] = ops_context["admin_headers"]  # type: ignore[assignment]

    # Invalid quantity <= 0 or negative cost -> 422
    assert (
        client.post(
            "/api/v1/operations/procurement",
            headers=staff_h,
            json={
                "ingredient_name": "Test Sugar",
                "quantity": "0.000",
                "unit": "kg",
                "purchase_date": "2026-12-15",
            },
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/operations/procurement",
            headers=staff_h,
            json={
                "ingredient_name": "Test Sugar",
                "quantity": "10.000",
                "unit": "kg",
                "purchase_date": "2026-12-15",
                "total_cost": "-5.00",
            },
        ).status_code
        == 422
    )

    # Invalid unit -> 422 on create
    assert (
        client.post(
            "/api/v1/operations/procurement",
            headers=staff_h,
            json={
                "ingredient_name": "Test Sugar",
                "quantity": "10.000",
                "unit": "buckets",
                "purchase_date": "2026-12-15",
            },
        ).status_code
        == 422
    )

    # Create & update procurement (uppercase unit normalized to lowercase)
    r_create = client.post(
        "/api/v1/operations/procurement",
        headers=staff_h,
        json={
            "ingredient_name": "Test Saffron",
            "quantity": "1.500",
            "unit": "KG",
            "supplier": "Test Spice Co",
            "purchase_date": "2026-12-15",
            "total_cost": "1500.00",
        },
    )
    assert r_create.status_code == 201
    assert r_create.json()["unit"] == "kg"
    rec_id = r_create.json()["id"]

    # Invalid unit -> 422 on update
    assert (
        client.put(
            f"/api/v1/operations/procurement/{rec_id}",
            headers=admin_h,
            json={"unit": "invalid_unit"},
        ).status_code
        == 422
    )

    r_list = client.get(
        "/api/v1/operations/procurement?ingredient=Saffron&date_from=2026-12-15&date_to=2026-12-15",
        headers=admin_h,
    )
    assert r_list.status_code == 200
    assert r_list.json()["total"] == 1

    r_upd = client.put(
        f"/api/v1/operations/procurement/{rec_id}",
        headers=admin_h,
        json={"total_cost": "1600.00"},
    )
    assert r_upd.status_code == 200
    assert r_upd.json()["total_cost"] == "1600.00"

    r_sum = client.get(
        "/api/v1/operations/procurement/summary?date_from=2026-12-15&date_to=2026-12-15",
        headers=admin_h,
    )
    assert r_sum.status_code == 200
    assert r_sum.json()["total_records"] == 1
    assert r_sum.json()["total_cost"] == "1600.00"


def test_legacy_procurement_unit_update_compatibility(
    client: TestClient,
    db_session: Session,
    ops_context: dict[str, object],
) -> None:
    from decimal import Decimal
    from app.models.operations import ProcurementRecord

    staff_h: dict[str, str] = ops_context["staff_headers"]  # type: ignore[assignment]
    legacy = ProcurementRecord(
        ingredient_name="Legacy Tomatoes",
        quantity=Decimal("5.000"),
        unit="crates",
        supplier="Old Vendor",
        purchase_date=date(2026, 12, 16),
        total_cost=Decimal("500.00"),
        notes="Initial note",
    )
    db_session.add(legacy)
    db_session.flush()

    # Updating supplier, notes, quantity, cost while omitting unit or keeping unchanged legacy unit succeeds
    r_omit = client.put(
        f"/api/v1/operations/procurement/{legacy.id}",
        headers=staff_h,
        json={"supplier": "Updated Vendor", "notes": "Updated note", "total_cost": "550.00"},
    )
    assert r_omit.status_code == 200
    assert r_omit.json()["unit"] == "crates"
    assert r_omit.json()["supplier"] == "Updated Vendor"

    r_same = client.put(
        f"/api/v1/operations/procurement/{legacy.id}",
        headers=staff_h,
        json={"unit": "crates", "quantity": "6.000"},
    )
    assert r_same.status_code == 200
    assert r_same.json()["unit"] == "crates"
    assert r_same.json()["quantity"] == "6.000"

    # Changing unit to another unsupported unit is rejected with 422
    assert (
        client.put(
            f"/api/v1/operations/procurement/{legacy.id}",
            headers=staff_h,
            json={"unit": "buckets"},
        ).status_code
        == 422
    )

    # Migrating legacy unit to a valid controlled unit succeeds
    r_mig = client.put(
        f"/api/v1/operations/procurement/{legacy.id}",
        headers=staff_h,
        json={"unit": "boxes"},
    )
    assert r_mig.status_code == 200
    assert r_mig.json()["unit"] == "boxes"


def test_waste_report_with_attendance_and_filters(
    client: TestClient, db_session: Session, ops_context: dict[str, object]
) -> None:
    from app.models.attendance import AttendanceRecord
    from app.models.users import Student

    staff_h: dict[str, str] = ops_context["staff_headers"]  # type: ignore[assignment]
    sess: MealSession = ops_context["session"]  # type: ignore[assignment]
    smi_kg: SessionMenuItem = ops_context["smi_kg"]  # type: ignore[assignment]

    s1 = Student(student_code="OPS-S1", card_uid="CARD-OPS-S1", name="Ops S1", department="CSE", year=1, is_active=True)
    s2 = Student(student_code="OPS-S2", card_uid="CARD-OPS-S2", name="Ops S2", department="CSE", year=1, is_active=True)
    s_rev = Student(student_code="OPS-S3", card_uid="CARD-OPS-S3", name="Ops S3", department="CSE", year=1, is_active=True)
    db_session.add_all([s1, s2, s_rev])
    db_session.flush()

    db_session.add_all([
        AttendanceRecord(session_id=sess.id, student_id=s1.id, source="swipe", verification_status="verified"),
        AttendanceRecord(session_id=sess.id, student_id=s2.id, source="manual", verification_status="pending"),
        AttendanceRecord(session_id=sess.id, student_id=s_rev.id, source="adjusted", verification_status="revoked"),
    ])
    db_session.flush()

    assert client.post(
        "/api/v1/operations/production",
        headers=staff_h,
        json={
            "session_menu_item_id": smi_kg.id,
            "prepared_quantity": "40.00",
            "leftover_quantity": "5.00",
            "unit": "kg",
        },
    ).status_code == 201

    r_waste = client.get(
        "/api/v1/operations/waste-report?date_from=2026-12-15&date_to=2026-12-15&meal_type=lunch",
        headers=staff_h,
    )
    assert r_waste.status_code == 200
    payload = r_waste.json()
    assert payload["total_records"] == 1
    assert payload["by_unit"][0]["total_session_attendance"] == 2
    assert payload["by_unit"][0]["average_waste_per_attendee"] == "2.5000"
    assert payload["by_meal"][0]["attendance_count"] == 2
    assert payload["by_meal"][0]["waste_per_attendee"] == "2.5000"
    assert payload["by_dish"][0]["estimated_consumed_quantity"] == "35.00"
    assert payload["by_dish"][0]["attendance_count"] == 2
    assert payload["by_dish"][0]["waste_per_attendee"] == "2.5000"


def test_dish_waste_multi_session_multi_unit_and_missing_production(
    client: TestClient, db_session: Session, ops_context: dict[str, object]
) -> None:
    from app.models.attendance import AttendanceRecord
    from app.models.users import Student

    staff_h: dict[str, str] = ops_context["staff_headers"]  # type: ignore[assignment]
    sess1: MealSession = ops_context["session"]  # type: ignore[assignment]
    smi_kg: SessionMenuItem = ops_context["smi_kg"]  # type: ignore[assignment]
    smi_l: SessionMenuItem = ops_context["smi_l"]  # type: ignore[assignment]

    # Second session on 2026-12-16 with same rice dish (kg) and a third empty session (no production)
    sess2 = MealSession(session_date=date(2026, 12, 16), meal_type="dinner", start_time=time(19, 30), end_time=time(21, 30))
    sess_empty = MealSession(session_date=date(2026, 12, 17), meal_type="breakfast", start_time=time(7, 30), end_time=time(9, 30))
    db_session.add_all([sess2, sess_empty])
    db_session.flush()

    smi_kg_s2 = SessionMenuItem(session_id=sess2.id, menu_item_id=smi_kg.menu_item_id, display_order=1)
    s1 = Student(student_code="WST-S1", card_uid="CARD-WST-S1", name="Wst S1", department="CSE", year=1, is_active=True)
    s2 = Student(student_code="WST-S2", card_uid="CARD-WST-S2", name="Wst S2", department="CSE", year=1, is_active=True)
    db_session.add_all([smi_kg_s2, s1, s2])
    db_session.flush()

    # sess1 has 2 attendees; sess2 has 1 attendee => total distinct session attendance for Rice = 3
    db_session.add_all([
        AttendanceRecord(session_id=sess1.id, student_id=s1.id, source="swipe", verification_status="verified"),
        AttendanceRecord(session_id=sess1.id, student_id=s2.id, source="swipe", verification_status="verified"),
        AttendanceRecord(session_id=sess2.id, student_id=s1.id, source="manual", verification_status="verified"),
    ])
    db_session.flush()

    # Multiple dishes in sess1 (kg + liters) + same dish (kg) in sess2
    assert client.post("/api/v1/operations/production", headers=staff_h, json={"session_menu_item_id": smi_kg.id, "prepared_quantity": "30.00", "leftover_quantity": "3.00", "unit": "kg"}).status_code == 201
    assert client.post("/api/v1/operations/production", headers=staff_h, json={"session_menu_item_id": smi_l.id, "prepared_quantity": "20.00", "leftover_quantity": "2.00", "unit": "liters"}).status_code == 201
    assert client.post("/api/v1/operations/production", headers=staff_h, json={"session_menu_item_id": smi_kg_s2.id, "prepared_quantity": "15.00", "leftover_quantity": "3.00", "unit": "kg"}).status_code == 201

    r = client.get("/api/v1/operations/waste-report?date_from=2026-12-15&date_to=2026-12-16", headers=staff_h)
    assert r.status_code == 200
    data = r.json()
    by_dish = {(d["menu_item_name"], d["unit"]): d for d in data["by_dish"]}

    # Rice (kg): 6.00 leftover across 2 sessions (2 + 1 = 3 attendance) -> 2.0000 kg/attendee
    rice = by_dish[("Ops Test Rice", "kg")]
    assert rice["attendance_count"] == 3
    assert rice["waste_per_attendee"] == "2.0000"

    # Dal (liters): 2.00 leftover in sess1 (2 attendance) -> 1.0000 liters/attendee (units kept separate)
    dal = by_dish[("Ops Test Dal", "liters")]
    assert dal["attendance_count"] == 2
    assert dal["waste_per_attendee"] == "1.0000"

    # Missing production records on 2026-12-17 returns clean empty report
    r_empty = client.get("/api/v1/operations/waste-report?date_from=2026-12-17&date_to=2026-12-17", headers=staff_h)
    assert r_empty.status_code == 200
    assert r_empty.json()["total_records"] == 0
    assert r_empty.json()["by_dish"] == []
