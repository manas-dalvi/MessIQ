from collections.abc import Generator
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.v1.feedback import PUBLIC_ELIGIBILITY_ERROR
from app.config import settings
from app.core.rate_limit import reset_rate_limiters
from app.core.security import create_access_token, hash_password
from app.database import engine, get_db
from app.main import app
from app.models.attendance import AttendanceRecord
from app.models.menu import MealSession, MenuItem, SessionMenuItem
from app.models.users import AdminUser, Student


@pytest.fixture(autouse=True)
def _clear_rate_limiters() -> Generator[None, None, None]:
    reset_rate_limiters()
    try:
        yield
    finally:
        reset_rate_limiters()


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
def fb_context(db_session: Session) -> dict[str, object]:
    admin = AdminUser(
        name="FB Test Admin",
        email="fb.admin@example.test",
        password_hash=hash_password("AdminPass!123"),
        role="admin",
        is_active=True,
    )
    staff = AdminUser(
        name="FB Test Staff",
        email="fb.staff@example.test",
        password_hash=hash_password("StaffPass!123"),
        role="mess_staff",
        is_active=True,
    )
    s_eligible = Student(
        student_code="FB0001",
        card_uid="CARD-FB0001",
        name="Eligible Student",
        department="CSE",
        year=2,
        email="fb0001@example.test",
        phone="+91-9000000101",
        is_active=True,
    )
    s_no_att = Student(
        student_code="FB0002",
        card_uid="CARD-FB0002",
        name="No Attendance Student",
        department="ECE",
        year=2,
        is_active=True,
    )
    s_revoked = Student(
        student_code="FB0003",
        card_uid="CARD-FB0003",
        name="Revoked Attendance Student",
        department="ME",
        year=1,
        is_active=True,
    )
    s_inactive = Student(
        student_code="FB0004",
        card_uid="CARD-FB0004",
        name="Inactive Student",
        department="CE",
        year=3,
        is_active=False,
    )
    today_local = datetime.now(ZoneInfo(settings.APP_TIMEZONE)).date()
    sess = db_session.scalar(
        select(MealSession).where(
            MealSession.session_date == today_local,
            MealSession.meal_type == "lunch",
        )
    )
    if sess is None:
        sess = MealSession(
            session_date=today_local,
            meal_type="lunch",
            start_time=time(12, 30),
            end_time=time(14, 30),
        )
        db_session.add(sess)

    dish_sched = MenuItem(name="FB Test Paneer", category="Main course", is_active=True)
    dish_sched_2 = MenuItem(name="FB Test Rice", category="Rice", is_active=True)
    dish_unsched = MenuItem(name="FB Unscheduled Soup", category="Beverages", is_active=True)
    db_session.add_all(
        [
            admin,
            staff,
            s_eligible,
            s_no_att,
            s_revoked,
            s_inactive,
            dish_sched,
            dish_sched_2,
            dish_unsched,
        ]
    )
    db_session.flush()

    smi1 = SessionMenuItem(session_id=sess.id, menu_item_id=dish_sched.id, display_order=1)
    smi2 = SessionMenuItem(session_id=sess.id, menu_item_id=dish_sched_2.id, display_order=2)
    att_ok = AttendanceRecord(
        session_id=sess.id,
        student_id=s_eligible.id,
        source="swipe",
        verification_status="verified",
    )
    att_rev = AttendanceRecord(
        session_id=sess.id,
        student_id=s_revoked.id,
        source="adjusted",
        verification_status="revoked",
    )
    db_session.add_all([smi1, smi2, att_ok, att_rev])
    db_session.flush()

    admin_tok, _, _ = create_access_token(admin.id, admin.role)
    staff_tok, _, _ = create_access_token(staff.id, staff.role)
    return {
        "s_eligible": s_eligible,
        "s_no_att": s_no_att,
        "s_revoked": s_revoked,
        "s_inactive": s_inactive,
        "sess": sess,
        "dish_sched": dish_sched,
        "dish_sched_2": dish_sched_2,
        "dish_unsched": dish_unsched,
        "admin_headers": {"Authorization": f"Bearer {admin_tok}"},
        "staff_headers": {"Authorization": f"Bearer {staff_tok}"},
    }


def test_public_cannot_read_feedback_401(client: TestClient) -> None:
    assert client.get("/api/v1/feedback").status_code == 401
    assert client.get("/api/v1/feedback/summary").status_code == 401


def test_feedback_submission_validation_and_eligibility(
    client: TestClient, fb_context: dict[str, object]
) -> None:
    s_ok: Student = fb_context["s_eligible"]  # type: ignore[assignment]
    s_no_att: Student = fb_context["s_no_att"]  # type: ignore[assignment]
    s_rev: Student = fb_context["s_revoked"]  # type: ignore[assignment]
    s_inact: Student = fb_context["s_inactive"]  # type: ignore[assignment]
    sess: MealSession = fb_context["sess"]  # type: ignore[assignment]
    dish: MenuItem = fb_context["dish_sched"]  # type: ignore[assignment]
    unsched: MenuItem = fb_context["dish_unsched"]  # type: ignore[assignment]

    # Invalid rating (0 or 6) & overly long comment -> 422
    assert (
        client.post(
            "/api/v1/feedback",
            json={
                "student_code": s_ok.student_code,
                "session_id": sess.id,
                "menu_item_id": dish.id,
                "rating": 6,
            },
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/feedback",
            json={
                "student_code": s_ok.student_code,
                "session_id": sess.id,
                "menu_item_id": dish.id,
                "rating": 4,
                "comment": "x" * 1001,
            },
        ).status_code
        == 422
    )

    # Unknown student -> generic 403
    r_unknown = client.post(
        "/api/v1/feedback",
        json={
            "student_code": "UNKNOWN999",
            "session_id": sess.id,
            "menu_item_id": dish.id,
            "rating": 5,
        },
    )
    assert r_unknown.status_code == 403
    assert r_unknown.json()["detail"] == PUBLIC_ELIGIBILITY_ERROR

    # Inactive student -> identical generic 403
    r_inact = client.post(
        "/api/v1/feedback",
        json={
            "student_code": s_inact.student_code,
            "session_id": sess.id,
            "menu_item_id": dish.id,
            "rating": 5,
        },
    )
    assert r_inact.status_code == 403
    assert r_inact.json()["detail"] == PUBLIC_ELIGIBILITY_ERROR

    # Unknown meal session -> 404
    assert (
        client.post(
            "/api/v1/feedback",
            json={
                "student_code": s_ok.student_code,
                "session_id": 9999999,
                "menu_item_id": dish.id,
                "rating": 5,
            },
        ).status_code
        == 404
    )

    # Unscheduled dish -> 422
    assert (
        client.post(
            "/api/v1/feedback",
            json={
                "student_code": s_ok.student_code,
                "session_id": sess.id,
                "menu_item_id": unsched.id,
                "rating": 5,
            },
        ).status_code
        == 422
    )

    # Missing attendance -> identical generic 403
    r_no_att = client.post(
        "/api/v1/feedback",
        json={
            "student_code": s_no_att.student_code,
            "session_id": sess.id,
            "menu_item_id": dish.id,
            "rating": 5,
        },
    )
    assert r_no_att.status_code == 403
    assert r_no_att.json()["detail"] == PUBLIC_ELIGIBILITY_ERROR

    # Revoked attendance -> identical generic 403
    r_rev = client.post(
        "/api/v1/feedback",
        json={
            "student_code": s_rev.student_code,
            "session_id": sess.id,
            "menu_item_id": dish.id,
            "rating": 5,
        },
    )
    assert r_rev.status_code == 403
    assert r_rev.json()["detail"] == PUBLIC_ELIGIBILITY_ERROR

    # Valid submission (public, no auth token) -> 201
    r_ok = client.post(
        "/api/v1/feedback",
        json={
            "student_code": s_ok.student_code,
            "session_id": sess.id,
            "menu_item_id": dish.id,
            "rating": 5,
            "comment": "  Delicious and hot!  ",
        },
    )
    assert r_ok.status_code == 201
    assert r_ok.json()["comment"] == "Delicious and hot!"

    # Duplicate submission -> 409
    r_dup = client.post(
        "/api/v1/feedback",
        json={
            "student_code": s_ok.student_code,
            "session_id": sess.id,
            "menu_item_id": dish.id,
            "rating": 4,
        },
    )
    assert r_dup.status_code == 409


def test_feedback_listing_and_analytics(
    client: TestClient, fb_context: dict[str, object]
) -> None:
    s_ok: Student = fb_context["s_eligible"]  # type: ignore[assignment]
    sess: MealSession = fb_context["sess"]  # type: ignore[assignment]
    dish1: MenuItem = fb_context["dish_sched"]  # type: ignore[assignment]
    dish2: MenuItem = fb_context["dish_sched_2"]  # type: ignore[assignment]
    staff_h: dict[str, str] = fb_context["staff_headers"]  # type: ignore[assignment]
    admin_h: dict[str, str] = fb_context["admin_headers"]  # type: ignore[assignment]

    assert (
        client.post(
            "/api/v1/feedback",
            json={
                "student_code": s_ok.student_code,
                "session_id": sess.id,
                "menu_item_id": dish1.id,
                "rating": 5,
                "comment": "Great paneer",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/v1/feedback",
            json={
                "student_code": s_ok.student_code,
                "session_id": sess.id,
                "menu_item_id": dish2.id,
                "rating": 3,
                "comment": "Average rice",
            },
        ).status_code
        == 201
    )

    # Staff & admin can list feedback without exposing student email/phone/card_uid
    r_list = client.get(f"/api/v1/feedback?session_id={sess.id}", headers=staff_h)
    assert r_list.status_code == 200
    assert r_list.json()["total"] == 2
    for item in r_list.json()["items"]:
        assert "email" not in item["student"]
        assert "phone" not in item["student"]
        assert "card_uid" not in item["student"]

    # Summary analytics (exact averages & distribution without join duplication)
    r_sum = client.get(f"/api/v1/feedback/summary?session_id={sess.id}", headers=admin_h)
    assert r_sum.status_code == 200
    sdata = r_sum.json()
    assert sdata["total_responses"] == 2
    assert sdata["average_rating"] == "4.00"
    assert sdata["unique_students_responded"] == 1
    assert sdata["unique_sessions_covered"] == 1

    dist = {b["rating"]: b for b in sdata["rating_distribution"]}
    assert dist[5]["count"] == 1 and dist[5]["percentage"] == "50.00"
    assert dist[3]["count"] == 1 and dist[3]["percentage"] == "50.00"
    assert len(sdata["by_dish"]) == 2
    assert sdata["by_meal"][0]["meal_type"] == "lunch"
    assert sdata["by_meal"][0]["average_rating"] == "4.00"


def test_eligible_sessions_lookup_and_privacy(
    client: TestClient, fb_context: dict[str, object]
) -> None:
    s_ok: Student = fb_context["s_eligible"]  # type: ignore[assignment]
    s_no_att: Student = fb_context["s_no_att"]  # type: ignore[assignment]
    s_inactive: Student = fb_context["s_inactive"]  # type: ignore[assignment]
    sess: MealSession = fb_context["sess"]  # type: ignore[assignment]
    dish1: MenuItem = fb_context["dish_sched"]  # type: ignore[assignment]

    # Unknown or inactive student -> identical generic 403
    r_unk = client.get("/api/v1/feedback/eligible-sessions?student_code=UNKNOWN99")
    r_ina = client.get(
        f"/api/v1/feedback/eligible-sessions?student_code={s_inactive.student_code}"
    )
    assert r_unk.status_code == 403
    assert r_ina.status_code == 403
    assert r_unk.json()["detail"] == PUBLIC_ELIGIBILITY_ERROR
    assert r_ina.json()["detail"] == PUBLIC_ELIGIBILITY_ERROR

    # Student without attendance gets empty eligible sessions list
    r_no_att = client.get(
        f"/api/v1/feedback/eligible-sessions?student_code={s_no_att.student_code}"
    )
    assert r_no_att.status_code == 200
    assert r_no_att.json()["sessions"] == []

    # Eligible student receives session + scheduled dishes without any PII
    r_ok = client.get(
        f"/api/v1/feedback/eligible-sessions?student_code={s_ok.student_code}"
    )
    assert r_ok.status_code == 200
    payload = r_ok.json()
    assert payload["student_code"] == s_ok.student_code
    assert "email" not in payload and "phone" not in payload and "card_uid" not in payload
    assert len(payload["sessions"]) == 1
    assert payload["sessions"][0]["session_id"] == sess.id
    assert len(payload["sessions"][0]["dishes"]) >= 2
    assert all(not d["already_submitted"] for d in payload["sessions"][0]["dishes"])

    # After submitting feedback for dish1, already_submitted flips to True only for dish1
    assert (
        client.post(
            "/api/v1/feedback",
            json={
                "student_code": s_ok.student_code,
                "session_id": sess.id,
                "menu_item_id": dish1.id,
                "rating": 5,
            },
        ).status_code
        == 201
    )
    r_after = client.get(
        f"/api/v1/feedback/eligible-sessions?student_code={s_ok.student_code}"
    )
    dishes_after = {d["menu_item_id"]: d for d in r_after.json()["sessions"][0]["dishes"]}
    assert dishes_after[dish1.id]["already_submitted"] is True


def test_eligible_sessions_window_and_max_limit(
    client: TestClient, db_session: Session, fb_context: dict[str, object]
) -> None:
    s_ok: Student = fb_context["s_eligible"]  # type: ignore[assignment]
    from sqlalchemy import select as sa_select

    def _get_or_create_session(
        s_date: date, m_type: str, start_t: time | None = None, end_t: time | None = None
    ) -> MealSession:
        existing = db_session.scalar(
            sa_select(MealSession).where(
                MealSession.session_date == s_date,
                MealSession.meal_type == m_type,
            )
        )
        if existing is not None:
            return existing
        created = MealSession(
            session_date=s_date,
            meal_type=m_type,
            start_time=start_t,
            end_time=end_t,
        )
        db_session.add(created)
        db_session.flush()
        return created

    today_local = datetime.now(ZoneInfo(settings.APP_TIMEZONE)).date()

    # Old historical session (365 days ago) and future session (365 days ahead) must be excluded
    old_sess = _get_or_create_session(today_local - timedelta(days=365), "breakfast")
    future_sess = _get_or_create_session(today_local + timedelta(days=365), "dinner")
    db_session.add_all(
        [
            AttendanceRecord(
                session_id=old_sess.id,
                student_id=s_ok.id,
                source="swipe",
                verification_status="verified",
            ),
            AttendanceRecord(
                session_id=future_sess.id,
                student_id=s_ok.id,
                source="swipe",
                verification_status="verified",
            ),
        ]
    )

    # Ensure 5 more recent sessions (within 48h) so total recent eligible sessions = 6 (> max 5)
    recent_sessions = [
        _get_or_create_session(today_local, "breakfast"),
        _get_or_create_session(today_local, "dinner"),
        _get_or_create_session(today_local - timedelta(days=1), "breakfast"),
        _get_or_create_session(today_local - timedelta(days=1), "lunch"),
        _get_or_create_session(today_local - timedelta(days=1), "dinner"),
    ]
    for rs in recent_sessions:
        db_session.add(
            AttendanceRecord(
                session_id=rs.id,
                student_id=s_ok.id,
                source="swipe",
                verification_status="verified",
            )
        )
    db_session.flush()

    res = client.get(f"/api/v1/feedback/eligible-sessions?student_code={s_ok.student_code}")
    assert res.status_code == 200
    returned_ids = [s["session_id"] for s in res.json()["sessions"]]
    assert len(returned_ids) == settings.FEEDBACK_MAX_ELIGIBLE_SESSIONS
    assert old_sess.id not in returned_ids
    assert future_sess.id not in returned_ids


def test_public_feedback_rate_limiting_and_spoofed_xff(
    client: TestClient, fb_context: dict[str, object]
) -> None:
    s_ok: Student = fb_context["s_eligible"]  # type: ignore[assignment]
    sess: MealSession = fb_context["sess"]  # type: ignore[assignment]
    dish1: MenuItem = fb_context["dish_sched"]  # type: ignore[assignment]

    # Lookup limit = 15/min; varying X-Forwarded-For must NOT bypass when TRUSTED_PROXY_IPS is empty
    for i in range(15):
        r = client.get(
            f"/api/v1/feedback/eligible-sessions?student_code={s_ok.student_code}",
            headers={"X-Forwarded-For": f"10.0.0.{i + 1}"},
        )
        assert r.status_code == 200

    r_limited = client.get(
        f"/api/v1/feedback/eligible-sessions?student_code={s_ok.student_code}",
        headers={"X-Forwarded-For": "10.0.0.99"},
    )
    assert r_limited.status_code == 429
    assert "Retry-After" in r_limited.headers

    # Submit limit = 20/min (isolated from lookup limiter)
    for i in range(20):
        r_sub = client.post(
            "/api/v1/feedback",
            json={
                "student_code": "UNKNOWN_RATE_TEST",
                "session_id": sess.id,
                "menu_item_id": dish1.id,
                "rating": 5,
            },
            headers={"X-Forwarded-For": f"10.1.0.{i + 1}"},
        )
        assert r_sub.status_code == 403

    r_sub_limited = client.post(
        "/api/v1/feedback",
        json={
            "student_code": "UNKNOWN_RATE_TEST",
            "session_id": sess.id,
            "menu_item_id": dish1.id,
            "rating": 5,
        },
        headers={"X-Forwarded-For": "10.1.0.99"},
    )
    assert r_sub_limited.status_code == 429


def test_menu_attendance_feedback_summary(
    client: TestClient, db_session: Session, fb_context: dict[str, object]
) -> None:
    from app.models.operations import Feedback

    assert client.get("/api/v1/feedback/menu-attendance-summary").status_code == 401

    staff_h: dict[str, str] = fb_context["staff_headers"]  # type: ignore[assignment]
    s1: Student = fb_context["s_eligible"]  # type: ignore[assignment]
    s2: Student = fb_context["s_no_att"]  # type: ignore[assignment]
    s_rev: Student = fb_context["s_revoked"]  # type: ignore[assignment]
    dish1: MenuItem = fb_context["dish_sched"]  # type: ignore[assignment]
    dish2: MenuItem = fb_context["dish_sched_2"]  # type: ignore[assignment]
    dish3: MenuItem = fb_context["dish_unsched"]  # type: ignore[assignment]

    # Create isolated future dates so seeded data cannot interfere
    d1 = date(2027, 3, 10)
    d2 = date(2027, 3, 11)
    d_zero = date(2027, 3, 12)

    sess1 = MealSession(session_date=d1, meal_type="lunch", start_time=time(12, 30), end_time=time(14, 30))
    sess2 = MealSession(session_date=d2, meal_type="dinner", start_time=time(19, 30), end_time=time(21, 30))
    sess_zero = MealSession(session_date=d_zero, meal_type="breakfast", start_time=time(7, 30), end_time=time(9, 30))
    db_session.add_all([sess1, sess2, sess_zero])
    db_session.flush()

    # sess1: dish1 & dish2 (multiple dishes in one session), 2 valid attendees + 1 revoked
    smi_s1_d1 = SessionMenuItem(session_id=sess1.id, menu_item_id=dish1.id, display_order=1)
    smi_s1_d2 = SessionMenuItem(session_id=sess1.id, menu_item_id=dish2.id, display_order=2)
    # sess2: dish1 again (same dish across multiple sessions), 1 valid attendee
    smi_s2_d1 = SessionMenuItem(session_id=sess2.id, menu_item_id=dish1.id, display_order=1)
    # sess_zero: dish3 with zero attendance
    smi_sz_d3 = SessionMenuItem(session_id=sess_zero.id, menu_item_id=dish3.id, display_order=1)
    db_session.add_all([smi_s1_d1, smi_s1_d2, smi_s2_d1, smi_sz_d3])
    db_session.flush()

    db_session.add_all([
        AttendanceRecord(session_id=sess1.id, student_id=s1.id, source="swipe", verification_status="verified"),
        AttendanceRecord(session_id=sess1.id, student_id=s2.id, source="manual", verification_status="pending"),
        AttendanceRecord(session_id=sess1.id, student_id=s_rev.id, source="adjusted", verification_status="revoked"),
        AttendanceRecord(session_id=sess2.id, student_id=s1.id, source="swipe", verification_status="verified"),
    ])
    db_session.flush()

    # Feedback:
    # dish1 receives 2 ratings in sess1 (s1=5, s2=3) and 1 rating in sess2 (s1=4) => count=3, avg=4.00
    # dish2 receives 0 ratings => count=0, avg=None
    db_session.add_all([
        Feedback(student_id=s1.id, session_id=sess1.id, menu_item_id=dish1.id, session_menu_item_id=smi_s1_d1.id, rating=5),
        Feedback(student_id=s2.id, session_id=sess1.id, menu_item_id=dish1.id, session_menu_item_id=smi_s1_d1.id, rating=3),
        Feedback(student_id=s1.id, session_id=sess2.id, menu_item_id=dish1.id, session_menu_item_id=smi_s2_d1.id, rating=4),
    ])
    db_session.flush()

    r = client.get(
        "/api/v1/feedback/menu-attendance-summary?date_from=2027-03-10&date_to=2027-03-12",
        headers=staff_h,
    )
    assert r.status_code == 200
    data = r.json()
    assert "denominator_note" in data
    by_id = {item["menu_item_id"]: item for item in data["items"]}

    # dish1: served in sess1 (2 valid att) + sess2 (1 valid att) = 2 sessions, 3 total attendance, 3 feedback -> 100.00%, avg 4.00
    d1_row = by_id[dish1.id]
    assert d1_row["sessions_served"] == 2
    assert d1_row["total_attendance"] == 3
    assert d1_row["feedback_count"] == 3
    assert d1_row["response_rate_pct"] == "100.00"
    assert d1_row["average_rating"] == "4.00"

    # dish2: served in sess1 (2 valid att, 1 revoked excluded), 0 feedback -> 0.00%, avg None
    d2_row = by_id[dish2.id]
    assert d2_row["sessions_served"] == 1
    assert d2_row["total_attendance"] == 2
    assert d2_row["feedback_count"] == 0
    assert d2_row["response_rate_pct"] == "0.00"
    assert d2_row["average_rating"] is None

    # dish3: served in sess_zero (0 attendance), 0 feedback -> 0.00%, avg None
    d3_row = by_id[dish3.id]
    assert d3_row["sessions_served"] == 1
    assert d3_row["total_attendance"] == 0
    assert d3_row["feedback_count"] == 0
    assert d3_row["response_rate_pct"] == "0.00"
    assert d3_row["average_rating"] is None

    # Meal type filter (lunch -> only sess1)
    r_lunch = client.get(
        "/api/v1/feedback/menu-attendance-summary?date_from=2027-03-10&date_to=2027-03-12&meal_type=lunch",
        headers=staff_h,
    )
    assert r_lunch.status_code == 200
    lunch_by_id = {item["menu_item_id"]: item for item in r_lunch.json()["items"]}
    assert lunch_by_id[dish1.id]["sessions_served"] == 1
    assert lunch_by_id[dish1.id]["total_attendance"] == 2
    assert lunch_by_id[dish1.id]["feedback_count"] == 2
    assert lunch_by_id[dish1.id]["average_rating"] == "4.00"
    assert dish3.id not in lunch_by_id
