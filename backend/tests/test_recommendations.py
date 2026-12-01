from collections.abc import Generator
from datetime import date, time
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.database import engine, get_db
from app.main import app
from app.models.attendance import AttendanceRecord
from app.models.menu import MealSession, MenuItem, SessionMenuItem
from app.models.operations import FoodProduction
from app.models.users import AdminUser, Student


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
def rec_context(db_session: Session) -> dict[str, object]:
    admin = AdminUser(
        name="Rec Test Admin",
        email="rec.admin@example.test",
        password_hash=hash_password("AdminPass!123"),
        role="admin",
        is_active=True,
    )
    staff = AdminUser(
        name="Rec Test Staff",
        email="rec.staff@example.test",
        password_hash=hash_password("StaffPass!123"),
        role="mess_staff",
        is_active=True,
    )
    students = [
        Student(
            student_code=f"REC{i:04d}",
            card_uid=f"CARD-REC{i:04d}",
            name=f"Rec Student {i}",
            department="CSE",
            year=2,
            is_active=True,
        )
        for i in range(1, 5)
    ]
    dish_main = MenuItem(name="Rec Test Biryani", category="Rice", is_active=True)
    dish_new = MenuItem(name="Rec New Halwa", category="Dessert", is_active=True)
    dish_zero = MenuItem(name="Rec Zero Dish", category="Dal", is_active=True)
    db_session.add_all([admin, staff, *students, dish_main, dish_new, dish_zero])
    db_session.flush()

    # Two historical Tuesday lunch sessions (2025-01-07 & 2025-01-14)
    # Target Tuesday lunch session (2025-01-21) — isolated before 2026 seeded data
    # Future Tuesday lunch session (2025-01-28) — must be ignored!
    s_hist1 = MealSession(session_date=date(2025, 1, 7), meal_type="lunch", start_time=time(12, 30), end_time=time(14, 30))
    s_hist2 = MealSession(session_date=date(2025, 1, 14), meal_type="lunch", start_time=time(12, 30), end_time=time(14, 30))
    s_target = MealSession(session_date=date(2025, 1, 21), meal_type="lunch", start_time=time(12, 30), end_time=time(14, 30))
    s_future = MealSession(session_date=date(2025, 1, 28), meal_type="lunch", start_time=time(12, 30), end_time=time(14, 30))
    db_session.add_all([s_hist1, s_hist2, s_target, s_future])
    db_session.flush()

    # Attendance:
    # s_hist1: 2 valid (1 verified, 1 pending) + 1 revoked (excluded) -> valid = 2
    # s_hist2: 4 valid -> valid = 4
    # Expected same-weekday attendance = (2 + 4) / 2 = 3.0
    db_session.add_all([
        AttendanceRecord(session_id=s_hist1.id, student_id=students[0].id, source="swipe", verification_status="verified"),
        AttendanceRecord(session_id=s_hist1.id, student_id=students[1].id, source="manual", verification_status="pending"),
        AttendanceRecord(session_id=s_hist1.id, student_id=students[2].id, source="adjusted", verification_status="revoked"),
        AttendanceRecord(session_id=s_hist2.id, student_id=students[0].id, source="swipe", verification_status="verified"),
        AttendanceRecord(session_id=s_hist2.id, student_id=students[1].id, source="swipe", verification_status="verified"),
        AttendanceRecord(session_id=s_hist2.id, student_id=students[2].id, source="swipe", verification_status="verified"),
        AttendanceRecord(session_id=s_hist2.id, student_id=students[3].id, source="swipe", verification_status="verified"),
        # Future session attendance (must not affect 2026-12-22)
        AttendanceRecord(session_id=s_future.id, student_id=students[0].id, source="swipe", verification_status="verified"),
    ])

    smi_h1 = SessionMenuItem(session_id=s_hist1.id, menu_item_id=dish_main.id, display_order=1)
    smi_h2 = SessionMenuItem(session_id=s_hist2.id, menu_item_id=dish_main.id, display_order=1)
    smi_h1_z = SessionMenuItem(session_id=s_hist1.id, menu_item_id=dish_zero.id, display_order=2)
    smi_h2_z = SessionMenuItem(session_id=s_hist2.id, menu_item_id=dish_zero.id, display_order=2)
    smi_fut = SessionMenuItem(session_id=s_future.id, menu_item_id=dish_main.id, display_order=1)

    smi_t_main = SessionMenuItem(session_id=s_target.id, menu_item_id=dish_main.id, display_order=1)
    smi_t_new = SessionMenuItem(session_id=s_target.id, menu_item_id=dish_new.id, display_order=2)
    smi_t_zero = SessionMenuItem(session_id=s_target.id, menu_item_id=dish_zero.id, display_order=3)
    db_session.add_all([smi_h1, smi_h2, smi_h1_z, smi_h2_z, smi_fut, smi_t_main, smi_t_new, smi_t_zero])
    db_session.flush()

    # Production for dish_main:
    # s_hist1 (att=2): prepared 1.20 kg, leftover 0.20 kg -> consumed 1.00 kg -> 0.50 kg/attendee
    # s_hist2 (att=4): prepared 2.60 kg, leftover 0.60 kg -> consumed 2.00 kg -> 0.50 kg/attendee
    # avg_per_att = 0.50 kg; expected_att = 3.0; buffer = 10% -> 3.0 * 0.50 * 1.10 = 1.65 kg
    # Future session has huge outlier (100 kg) which MUST be ignored!
    db_session.add_all([
        FoodProduction(session_menu_item_id=smi_h1.id, quantity_prepared=Decimal("1.20"), leftover_quantity=Decimal("0.20"), unit="kg"),
        FoodProduction(session_menu_item_id=smi_h2.id, quantity_prepared=Decimal("2.60"), leftover_quantity=Decimal("0.60"), unit="kg"),
        FoodProduction(session_menu_item_id=smi_h1_z.id, quantity_prepared=Decimal("0.00"), leftover_quantity=Decimal("0.00"), unit="liters"),
        FoodProduction(session_menu_item_id=smi_h2_z.id, quantity_prepared=Decimal("0.00"), leftover_quantity=Decimal("0.00"), unit="liters"),
        FoodProduction(session_menu_item_id=smi_fut.id, quantity_prepared=Decimal("100.00"), leftover_quantity=Decimal("0.00"), unit="kg"),
    ])
    db_session.flush()

    admin_tok, _, _ = create_access_token(admin.id, admin.role)
    staff_tok, _, _ = create_access_token(staff.id, staff.role)
    return {
        "s_target": s_target,
        "dish_main": dish_main,
        "dish_new": dish_new,
        "dish_zero": dish_zero,
        "admin_headers": {"Authorization": f"Bearer {admin_tok}"},
        "staff_headers": {"Authorization": f"Bearer {staff_tok}"},
    }


def test_unauthenticated_recommendations_401(client: TestClient) -> None:
    assert client.get("/api/v1/recommendations").status_code == 401
    assert client.get("/api/v1/recommendations/1").status_code == 401
    assert client.get("/api/v1/recommendations/sessions/1").status_code == 401
    assert client.post("/api/v1/recommendations/sessions/1/generate").status_code == 401


def test_generate_retrieve_and_update_recommendations(
    client: TestClient, rec_context: dict[str, object]
) -> None:
    s_target: MealSession = rec_context["s_target"]  # type: ignore[assignment]
    dish_main: MenuItem = rec_context["dish_main"]  # type: ignore[assignment]
    dish_new: MenuItem = rec_context["dish_new"]  # type: ignore[assignment]
    dish_zero: MenuItem = rec_context["dish_zero"]  # type: ignore[assignment]
    staff_h: dict[str, str] = rec_context["staff_headers"]  # type: ignore[assignment]
    admin_h: dict[str, str] = rec_context["admin_headers"]  # type: ignore[assignment]

    # Staff generates recommendations with 10% buffer
    r_gen = client.post(
        f"/api/v1/recommendations/sessions/{s_target.id}/generate",
        headers=staff_h,
        json={"buffer_percentage": "10.00"},
    )
    assert r_gen.status_code == 200
    data = r_gen.json()
    assert data["generated_count"] == 2
    assert data["updated_count"] == 0
    assert data["insufficient_history_count"] == 1

    by_dish = {item["menu_item_id"]: item for item in data["items"]}
    assert by_dish[dish_main.id]["status"] == "generated"
    assert by_dish[dish_main.id]["recommended_quantity"] == "1.65"
    assert by_dish[dish_main.id]["unit"] == "kg"
    assert "same-weekday" in by_dish[dish_main.id]["historical_basis"]

    assert by_dish[dish_new.id]["status"] == "insufficient_history"
    assert by_dish[dish_new.id]["recommended_quantity"] is None

    assert by_dish[dish_zero.id]["status"] == "generated"
    assert by_dish[dish_zero.id]["recommended_quantity"] == "0.00"
    assert by_dish[dish_zero.id]["unit"] == "liters"

    rec_id = by_dish[dish_main.id]["recommendation_id"]
    assert rec_id is not None

    # Repeated generation updates existing row with 20% buffer -> 3.0 * 0.50 * 1.20 = 1.80
    r_regen = client.post(
        f"/api/v1/recommendations/sessions/{s_target.id}/generate",
        headers=admin_h,
        json={"buffer_percentage": "20.00"},
    )
    assert r_regen.status_code == 200
    assert r_regen.json()["generated_count"] == 0
    assert r_regen.json()["updated_count"] == 2
    by_dish_2 = {item["menu_item_id"]: item for item in r_regen.json()["items"]}
    assert by_dish_2[dish_main.id]["recommended_quantity"] == "1.80"

    # Session, history, and detail endpoints
    r_sess = client.get(f"/api/v1/recommendations/sessions/{s_target.id}", headers=staff_h)
    assert r_sess.status_code == 200
    assert len(r_sess.json()) == 2

    r_hist = client.get(f"/api/v1/recommendations?session_id={s_target.id}", headers=admin_h)
    assert r_hist.status_code == 200
    assert r_hist.json()["total"] == 2

    r_det = client.get(f"/api/v1/recommendations/{rec_id}", headers=staff_h)
    assert r_det.status_code == 200
    assert r_det.json()["recommended_quantity"] == "1.80"

    assert client.get("/api/v1/recommendations/9999999", headers=staff_h).status_code == 404
    assert client.post("/api/v1/recommendations/sessions/9999999/generate", headers=staff_h).status_code == 404


def test_meal_type_aware_history_and_fallback(
    client: TestClient,
    db_session: Session,
    rec_context: dict[str, object],
) -> None:
    staff_h: dict[str, str] = rec_context["staff_headers"]  # type: ignore[assignment]

    students = [
        Student(
            student_code=f"RECM-{i}",
            card_uid=f"RECM-CARD-{i}",
            name=f"Rec Meal Student {i}",
            department="CSE",
            year=2,
            is_active=True,
        )
        for i in range(1, 3)
    ]
    db_session.add_all(students)
    db_session.flush()

    dish_same_meal = MenuItem(name="Rec MealAware Dal", category="main", is_active=True)
    dish_fallback = MenuItem(name="Rec Fallback Khichdi", category="main", is_active=True)
    dish_unit_split = MenuItem(name="Rec UnitSplit Salad", category="side", is_active=True)
    dish_future_only = MenuItem(name="Rec FutureOnly Soup", category="side", is_active=True)
    db_session.add_all([dish_same_meal, dish_fallback, dish_unit_split, dish_future_only])
    db_session.flush()

    def _mk_session(d: date, mtype: str) -> MealSession:
        s = MealSession(
            session_date=d,
            meal_type=mtype,
            start_time=time(12, 30) if mtype == "lunch" else time(19, 30),
            end_time=time(14, 30) if mtype == "lunch" else time(21, 30),
        )
        db_session.add(s)
        db_session.flush()
        for stu in students[:2]:
            db_session.add(
                AttendanceRecord(
                    student_id=stu.id,
                    session_id=s.id,
                    source="manual",
                    verification_status="verified",
                )
            )
        db_session.flush()
        return s

    # Target: lunch on 2020-02-10 (strictly before seeded DB dates)
    l1 = _mk_session(date(2020, 2, 1), "lunch")
    l2 = _mk_session(date(2020, 2, 3), "lunch")
    d1 = _mk_session(date(2020, 2, 2), "dinner")
    d2 = _mk_session(date(2020, 2, 4), "dinner")
    l_future1 = _mk_session(date(2020, 2, 12), "lunch")
    l_future2 = _mk_session(date(2020, 2, 14), "lunch")
    s_target = _mk_session(date(2020, 2, 10), "lunch")

    def _add_prod(sess: MealSession, dish: MenuItem, qty: Decimal, leftover: Decimal, unit: str) -> None:
        smi = SessionMenuItem(session_id=sess.id, menu_item_id=dish.id, display_order=1)
        db_session.add(smi)
        db_session.flush()
        db_session.add(
            FoodProduction(
                session_menu_item_id=smi.id,
                quantity_prepared=qty,
                leftover_quantity=leftover,
                unit=unit,
            )
        )

    # 1) dish_same_meal: 2 lunch obs @ 0.50 kg/att, 2 dinner obs @ 2.00 kg/att, future lunch @ 50 kg/att
    _add_prod(l1, dish_same_meal, Decimal("1.50"), Decimal("0.50"), "kg")
    _add_prod(l2, dish_same_meal, Decimal("1.20"), Decimal("0.20"), "kg")
    _add_prod(d1, dish_same_meal, Decimal("4.00"), Decimal("0.00"), "kg")
    _add_prod(d2, dish_same_meal, Decimal("4.50"), Decimal("0.50"), "kg")
    _add_prod(l_future1, dish_same_meal, Decimal("100.00"), Decimal("0.00"), "kg")

    # 2) dish_fallback: only 1 lunch obs (0.50 kg/att) + 2 dinner obs (1.00 kg/att each)
    _add_prod(l1, dish_fallback, Decimal("1.00"), Decimal("0.00"), "kg")
    _add_prod(d1, dish_fallback, Decimal("2.00"), Decimal("0.00"), "kg")
    _add_prod(d2, dish_fallback, Decimal("2.00"), Decimal("0.00"), "kg")

    # 3) dish_unit_split: 3 valid obs in 3 different units -> insufficient_history
    _add_prod(l1, dish_unit_split, Decimal("2.00"), Decimal("0.00"), "kg")
    _add_prod(l2, dish_unit_split, Decimal("10.00"), Decimal("0.00"), "portions")
    _add_prod(d1, dish_unit_split, Decimal("3.00"), Decimal("0.00"), "liters")

    # 4) dish_future_only: only future observations -> insufficient_history
    _add_prod(l_future1, dish_future_only, Decimal("2.00"), Decimal("0.00"), "liters")
    _add_prod(l_future2, dish_future_only, Decimal("2.00"), Decimal("0.00"), "liters")

    for order, d in enumerate([dish_same_meal, dish_fallback, dish_unit_split, dish_future_only], start=1):
        db_session.add(SessionMenuItem(session_id=s_target.id, menu_item_id=d.id, display_order=order))
    db_session.flush()

    resp = client.post(
        f"/api/v1/recommendations/sessions/{s_target.id}/generate",
        headers=staff_h,
        json={"buffer_percentage": "10.00"},
    )
    assert resp.status_code == 200
    by_dish = {item["menu_item_id"]: item for item in resp.json()["items"]}

    # Expected attendance = 2.0 (from l1, l2). Same-meal avg = 0.50 -> 2.0 * 0.50 * 1.10 = 1.10
    same_res = by_dish[dish_same_meal.id]
    assert same_res["status"] == "generated"
    assert same_res["recommended_quantity"] == "1.10"
    assert same_res["unit"] == "kg"
    assert "same-meal-type (lunch)" in same_res["historical_basis"]

    # Fallback avg = (0.50 + 1.00 + 1.00) / 3 = 0.833333... -> 2.0 * avg * 1.10 = 1.83
    fb_res = by_dish[dish_fallback.id]
    assert fb_res["status"] == "generated"
    assert fb_res["recommended_quantity"] == "1.83"
    assert fb_res["unit"] == "kg"
    assert "cross-meal fallback (only 1 valid lunch observation(s))" in fb_res["historical_basis"]

    assert by_dish[dish_unit_split.id]["status"] == "insufficient_history"
    assert by_dish[dish_future_only.id]["status"] == "insufficient_history"


def test_recommendation_detail_includes_actual_prepared_or_null(
    client: TestClient,
    db_session: Session,
    rec_context: dict[str, object],
) -> None:
    staff_h: dict[str, str] = rec_context["staff_headers"]  # type: ignore[assignment]

    stu = Student(
        student_code="RECA-1",
        card_uid="RECA-CARD-1",
        name="Rec Actual Student",
        department="CSE",
        year=2,
        is_active=True,
    )
    db_session.add(stu)
    db_session.flush()

    dish_recorded = MenuItem(name="Rec Actual Recorded", category="main", is_active=True)
    dish_unrecorded = MenuItem(name="Rec Actual Unrecorded", category="side", is_active=True)
    db_session.add_all([dish_recorded, dish_unrecorded])
    db_session.flush()

    hist1 = MealSession(
        session_date=date(2028, 3, 1),
        meal_type="dinner",
        start_time=time(19, 30),
        end_time=time(21, 30),
    )
    hist2 = MealSession(
        session_date=date(2028, 3, 2),
        meal_type="dinner",
        start_time=time(19, 30),
        end_time=time(21, 30),
    )
    target = MealSession(
        session_date=date(2028, 3, 5),
        meal_type="dinner",
        start_time=time(19, 30),
        end_time=time(21, 30),
    )
    db_session.add_all([hist1, hist2, target])
    db_session.flush()

    for sess in (hist1, hist2):
        db_session.add(
            AttendanceRecord(
                student_id=stu.id,
                session_id=sess.id,
                source="manual",
                verification_status="verified",
            )
        )
        for dish in (dish_recorded, dish_unrecorded):
            smi = SessionMenuItem(session_id=sess.id, menu_item_id=dish.id, display_order=1)
            db_session.add(smi)
            db_session.flush()
            db_session.add(
                FoodProduction(
                    session_menu_item_id=smi.id,
                    quantity_prepared=Decimal("2.00"),
                    leftover_quantity=Decimal("0.00"),
                    unit="kg",
                )
            )

    smi_rec = SessionMenuItem(session_id=target.id, menu_item_id=dish_recorded.id, display_order=1)
    smi_unrec = SessionMenuItem(session_id=target.id, menu_item_id=dish_unrecorded.id, display_order=2)
    db_session.add_all([smi_rec, smi_unrec])
    db_session.flush()
    db_session.add(
        FoodProduction(
            session_menu_item_id=smi_rec.id,
            quantity_prepared=Decimal("3.50"),
            leftover_quantity=Decimal("0.25"),
            unit="kg",
        )
    )
    db_session.flush()

    gen_resp = client.post(
        f"/api/v1/recommendations/sessions/{target.id}/generate",
        headers=staff_h,
        json={"buffer_percentage": "10.00"},
    )
    assert gen_resp.status_code == 200

    sess_resp = client.get(f"/api/v1/recommendations/sessions/{target.id}", headers=staff_h)
    assert sess_resp.status_code == 200
    by_dish = {row["menu_item_id"]: row for row in sess_resp.json()}
    assert by_dish[dish_recorded.id]["actual_prepared_quantity"] == "3.50"
    assert by_dish[dish_recorded.id]["actual_unit"] == "kg"
    assert by_dish[dish_unrecorded.id]["actual_prepared_quantity"] is None
    assert by_dish[dish_unrecorded.id]["actual_unit"] is None

    hist_resp = client.get(f"/api/v1/recommendations?session_id={target.id}", headers=staff_h)
    assert hist_resp.status_code == 200
    hist_by_dish = {row["menu_item_id"]: row for row in hist_resp.json()["items"]}
    assert hist_by_dish[dish_recorded.id]["actual_prepared_quantity"] == "3.50"
    assert hist_by_dish[dish_unrecorded.id]["actual_prepared_quantity"] is None
