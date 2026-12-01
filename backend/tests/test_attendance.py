from collections.abc import Generator
from datetime import date, time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.database import engine, get_db
from app.main import app
from app.models.attendance import AttendanceRecord
from app.models.menu import MealSession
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
def att_context(db_session: Session) -> dict[str, object]:
    admin = AdminUser(
        name="Att Test Admin",
        email="att.admin@example.test",
        password_hash=hash_password("AdminPass!123"),
        role="admin",
        is_active=True,
    )
    staff = AdminUser(
        name="Att Test Staff",
        email="att.staff@example.test",
        password_hash=hash_password("StaffPass!123"),
        role="mess_staff",
        is_active=True,
    )
    active_s1 = Student(
        student_code="ATT0001",
        card_uid="CARD-ATT0001",
        name="Active Student One",
        department="CSE",
        year=2,
        is_active=True,
    )
    active_s2 = Student(
        student_code="ATT0002",
        card_uid="CARD-ATT0002",
        name="Active Student Two",
        department="ECE",
        year=3,
        is_active=True,
    )
    inactive_s = Student(
        student_code="ATT0003",
        card_uid="CARD-ATT0003",
        name="Inactive Student",
        department="ME",
        year=1,
        is_active=False,
    )
    session_obj = MealSession(
        session_date=date(2026, 12, 10),
        meal_type="lunch",
        start_time=time(12, 30),
        end_time=time(14, 30),
    )
    db_session.add_all([admin, staff, active_s1, active_s2, inactive_s, session_obj])
    db_session.flush()

    admin_tok, _, _ = create_access_token(admin.id, admin.role)
    staff_tok, _, _ = create_access_token(staff.id, staff.role)
    return {
        "admin": admin,
        "staff": staff,
        "s1": active_s1,
        "s2": active_s2,
        "inactive": inactive_s,
        "session": session_obj,
        "admin_headers": {"Authorization": f"Bearer {admin_tok}"},
        "staff_headers": {"Authorization": f"Bearer {staff_tok}"},
    }


def test_unauthenticated_attendance_rejected_401(client: TestClient) -> None:
    assert client.get("/api/v1/attendance").status_code == 401
    assert client.get("/api/v1/attendance/reconciliation").status_code == 401
    assert client.get("/api/v1/attendance/summary").status_code == 401
    assert (
        client.post(
            "/api/v1/attendance/swipes/import",
            json={"events": [{"card_uid": "X", "session_id": 1}]},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/attendance/manual",
            json={"session_id": 1, "student_id": 1, "reason": "Test reason"},
        ).status_code
        == 401
    )


def test_swipe_import_reconciliation_and_rules(
    client: TestClient,
    db_session: Session,
    att_context: dict[str, object],
) -> None:
    ms: MealSession = att_context["session"]  # type: ignore[assignment]
    s1: Student = att_context["s1"]  # type: ignore[assignment]
    s2: Student = att_context["s2"]  # type: ignore[assignment]
    inact: Student = att_context["inactive"]  # type: ignore[assignment]
    staff_h: dict[str, str] = att_context["staff_headers"]  # type: ignore[assignment]
    admin_h: dict[str, str] = att_context["admin_headers"]  # type: ignore[assignment]

    # Batch with: accepted, duplicate, failed (reader), inactive student, unmapped card
    resp = client.post(
        "/api/v1/attendance/swipes/import",
        headers=staff_h,
        json={
            "events": [
                {"card_uid": s1.card_uid, "session_id": ms.id},
                {"card_uid": s1.card_uid, "session_id": ms.id},  # duplicate
                {"card_uid": s2.card_uid, "session_id": ms.id, "reader_status": "failed"},
                {"card_uid": inact.card_uid, "session_id": ms.id},  # inactive -> failed
                {"card_uid": "UNKNOWN-CARD-999", "session_id": ms.id},  # unmapped
            ]
        },
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["received"] == 5
    assert body["accepted"] == 1
    assert body["duplicate"] == 1
    assert body["failed"] == 2
    assert body["unmapped"] == 1
    assert body["attendance_records_created"] == 1

    # Only 1 canonical attendance record exists for this session
    att_count = db_session.scalar(
        select(func.count(AttendanceRecord.id)).where(AttendanceRecord.session_id == ms.id)
    )
    assert att_count == 1

    # Reconciliation report accuracy (admin can view)
    rec = client.get(
        f"/api/v1/attendance/reconciliation?session_id={ms.id}",
        headers=admin_h,
    )
    assert rec.status_code == 200
    rdata = rec.json()
    assert rdata["total_swipes"] == 5
    assert rdata["accepted_swipes"] == 1
    assert rdata["duplicate_swipes"] == 1
    assert rdata["failed_swipes"] == 2
    assert rdata["unmapped_swipes"] == 1
    assert rdata["canonical_attendance"] == 1
    assert rdata["unresolved_attempts"] == 3


def test_manual_attendance_and_correction_audit(
    client: TestClient,
    att_context: dict[str, object],
) -> None:
    ms: MealSession = att_context["session"]  # type: ignore[assignment]
    s2: Student = att_context["s2"]  # type: ignore[assignment]
    inact: Student = att_context["inactive"]  # type: ignore[assignment]
    staff: AdminUser = att_context["staff"]  # type: ignore[assignment]
    staff_h: dict[str, str] = att_context["staff_headers"]  # type: ignore[assignment]
    admin_h: dict[str, str] = att_context["admin_headers"]  # type: ignore[assignment]

    # Missing student / session -> 404
    assert (
        client.post(
            "/api/v1/attendance/manual",
            headers=staff_h,
            json={"session_id": 9999999, "student_id": s2.id, "reason": "Missing session"},
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/v1/attendance/manual",
            headers=staff_h,
            json={"session_id": ms.id, "student_id": 9999999, "reason": "Missing student"},
        ).status_code
        == 404
    )

    # Inactive student -> 422
    assert (
        client.post(
            "/api/v1/attendance/manual",
            headers=staff_h,
            json={"session_id": ms.id, "student_id": inact.id, "reason": "Inactive test"},
        ).status_code
        == 422
    )

    # Valid manual attendance creates audit record
    r_man = client.post(
        "/api/v1/attendance/manual",
        headers=staff_h,
        json={
            "session_id": ms.id,
            "student_id": s2.id,
            "reason": "Forgot card; verified at counter",
        },
    )
    assert r_man.status_code == 201
    att_data = r_man.json()
    assert att_data["source"] == "manual"
    assert len(att_data["adjustments"]) == 1
    assert att_data["adjustments"][0]["action_type"] == "manual_add"
    assert att_data["adjustments"][0]["adjusted_by_id"] == staff.id

    # Duplicate manual attendance rejected -> 409
    r_dup = client.post(
        "/api/v1/attendance/manual",
        headers=staff_h,
        json={
            "session_id": ms.id,
            "student_id": s2.id,
            "reason": "Duplicate manual attempt",
        },
    )
    assert r_dup.status_code == 409

    # Attendance correction preserves previous status in audit trail
    att_id = att_data["id"]
    r_corr = client.patch(
        f"/api/v1/attendance/{att_id}",
        headers=admin_h,
        json={"verification_status": "revoked", "reason": "Duplicate entry mistake"},
    )
    assert r_corr.status_code == 200
    cdata = r_corr.json()
    assert cdata["verification_status"] == "revoked"
    assert cdata["source"] == "adjusted"
    assert len(cdata["adjustments"]) == 2
    latest = cdata["adjustments"][-1]
    assert latest["action_type"] == "revoke"
    assert latest["previous_status"] == "verified"
    assert latest["new_status"] == "revoked"


def test_invalid_payloads_and_summary(
    client: TestClient, att_context: dict[str, object]
) -> None:
    staff_h: dict[str, str] = att_context["staff_headers"]  # type: ignore[assignment]
    assert (
        client.post(
            "/api/v1/attendance/swipes/import",
            headers=staff_h,
            json={"events": []},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/attendance/manual",
            headers=staff_h,
            json={"session_id": 1, "student_id": 1, "reason": "no"},
        ).status_code
        == 422
    )

    r_sum = client.get(
        "/api/v1/attendance/summary?date_from=2026-10-26&date_to=2026-11-24",
        headers=staff_h,
    )
    assert r_sum.status_code == 200
    assert r_sum.json()["total_unique_attendance"] >= 11927


def test_swipe_exception_resolution_dismissal_and_reconciliation(
    client: TestClient,
    db_session: Session,
    att_context: dict[str, object],
) -> None:
    from app.models.attendance import AttendanceAdjustment, AttendanceRecord, SwipeEvent

    staff = att_context["staff"]
    s1 = att_context["s1"]
    s2 = att_context["s2"]
    inactive_s = att_context["inactive"]
    sess = att_context["session"]
    staff_h: dict[str, str] = att_context["staff_headers"]  # type: ignore[assignment]
    admin_h: dict[str, str] = att_context["admin_headers"]  # type: ignore[assignment]

    # Unauthorized checks
    assert client.get("/api/v1/attendance/swipes/exceptions").status_code == 401
    assert (
        client.post(
            "/api/v1/attendance/swipes/1/resolve",
            json={"student_id": s1.id, "reason": "Test reason"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/attendance/swipes/1/dismiss",
            json={"reason": "Test reason"},
        ).status_code
        == 401
    )

    # Import batch with:
    # 1) failed swipe for s1
    # 2) unmapped swipe (unknown card)
    # 3) failed swipe to be dismissed
    # 4) accepted swipe for s2 (to test duplicate-prevention linking)
    r_imp = client.post(
        "/api/v1/attendance/swipes/import",
        headers=staff_h,
        json={
            "events": [
                {
                    "card_uid": s1.card_uid,
                    "session_id": sess.id,
                    "reader_status": "failed",
                    "reason": "Reader timeout",
                },
                {
                    "card_uid": "CARD-UNKNOWN-999",
                    "session_id": sess.id,
                    "reader_status": "ok",
                },
                {
                    "card_uid": s1.card_uid,
                    "session_id": sess.id,
                    "reader_status": "failed",
                    "reason": "Accidental double tap",
                },
                {
                    "card_uid": s2.card_uid,
                    "session_id": sess.id,
                    "reader_status": "ok",
                },
            ]
        },
    )
    assert r_imp.status_code == 201
    events = r_imp.json()["events"]
    ev_failed_id = events[0]["id"]
    ev_unmapped_id = events[1]["id"]
    ev_dismiss_id = events[2]["id"]
    ev_accepted_id = events[3]["id"]

    # Extra failed swipe with no session_id (invalid session guard)
    ev_no_sess = SwipeEvent(
        student_id=s1.id,
        session_id=None,
        card_reference=s1.card_uid,
        source="rfid_kiosk",
        status="failed",
        reason="Missing session context",
    )
    db_session.add(ev_no_sess)
    db_session.flush()

    # Reconciliation before resolution: 3 unresolved in this session
    r_rec_before = client.get(
        f"/api/v1/attendance/reconciliation?session_id={sess.id}",
        headers=staff_h,
    )
    assert r_rec_before.status_code == 200
    assert r_rec_before.json()["unresolved_attempts"] == 3
    assert r_rec_before.json()["canonical_attendance"] == 1

    # List exceptions filtered by session_id & pending
    r_exc = client.get(
        f"/api/v1/attendance/swipes/exceptions?session_id={sess.id}&resolution_status=pending",
        headers=staff_h,
    )
    assert r_exc.status_code == 200
    assert r_exc.json()["total"] == 3

    # Guardrails: non-exception (accepted), missing student, inactive student, missing session
    assert (
        client.post(
            f"/api/v1/attendance/swipes/{ev_accepted_id}/resolve",
            headers=staff_h,
            json={"student_id": s2.id, "reason": "Not an exception"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/v1/attendance/swipes/{ev_failed_id}/resolve",
            headers=staff_h,
            json={"student_id": 9999999, "reason": "Missing student"},
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/api/v1/attendance/swipes/{ev_failed_id}/resolve",
            headers=staff_h,
            json={"student_id": inactive_s.id, "reason": "Inactive student"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/v1/attendance/swipes/{ev_no_sess.id}/resolve",
            headers=staff_h,
            json={"student_id": s1.id, "reason": "No session"},
        ).status_code
        == 422
    )

    # 1. Resolve failed swipe for s1 -> creates canonical AttendanceRecord + swipe_reconcile adjustment
    r_res_fail = client.post(
        f"/api/v1/attendance/swipes/{ev_failed_id}/resolve",
        headers=staff_h,
        json={
            "student_id": s1.id,
            "verification_status": "verified",
            "reason": "Verified student ID card at desk",
        },
    )
    assert r_res_fail.status_code == 200
    res_fail_data = r_res_fail.json()
    assert res_fail_data["status"] == "failed"
    assert res_fail_data["resolution_status"] == "reconciled"
    assert res_fail_data["resolved_by_id"] == staff.id
    assert res_fail_data["resolved_at"] is not None
    assert res_fail_data["reconciled_attendance_id"] is not None
    att_s1_id = res_fail_data["reconciled_attendance_id"]

    # Audit trail check
    adj = db_session.query(AttendanceAdjustment).filter_by(attendance_record_id=att_s1_id).one()
    assert adj.action_type == "swipe_reconcile"
    assert adj.adjusted_by_id == staff.id
    assert adj.new_status == "verified"

    # Repeated resolution with same student is idempotent; different student -> 409; dismiss -> 409
    r_idem = client.post(
        f"/api/v1/attendance/swipes/{ev_failed_id}/resolve",
        headers=staff_h,
        json={"student_id": s1.id, "reason": "Retry same resolution"},
    )
    assert r_idem.status_code == 200
    assert r_idem.json()["reconciled_attendance_id"] == att_s1_id
    assert (
        client.post(
            f"/api/v1/attendance/swipes/{ev_failed_id}/resolve",
            headers=staff_h,
            json={"student_id": s2.id, "reason": "Attempt remap"},
        ).status_code
        == 409
    )
    assert (
        client.post(
            f"/api/v1/attendance/swipes/{ev_failed_id}/dismiss",
            headers=staff_h,
            json={"reason": "Cannot dismiss after reconcile"},
        ).status_code
        == 409
    )

    # 2. Resolve unmapped swipe to s2 (who already has canonical attendance from accepted swipe):
    # Must link to existing AttendanceRecord without creating a duplicate row!
    r_res_unm = client.post(
        f"/api/v1/attendance/swipes/{ev_unmapped_id}/resolve",
        headers=admin_h,
        json={
            "student_id": s2.id,
            "verification_status": "verified",
            "reason": "Temporary card matched to student s2",
        },
    )
    assert r_res_unm.status_code == 200
    assert r_res_unm.json()["status"] == "unmapped"
    assert r_res_unm.json()["resolution_status"] == "reconciled"
    s2_att_count = (
        db_session.query(AttendanceRecord)
        .filter_by(session_id=sess.id, student_id=s2.id)
        .count()
    )
    assert s2_att_count == 1

    # 3. Dismiss requires mandatory reason >= 3 chars
    assert (
        client.post(
            f"/api/v1/attendance/swipes/{ev_dismiss_id}/dismiss",
            headers=staff_h,
            json={"reason": "no"},
        ).status_code
        == 422
    )
    r_dis = client.post(
        f"/api/v1/attendance/swipes/{ev_dismiss_id}/dismiss",
        headers=staff_h,
        json={"reason": "Duplicate tap after failed read"},
    )
    assert r_dis.status_code == 200
    assert r_dis.json()["resolution_status"] == "dismissed"
    assert r_dis.json()["resolved_by_id"] == staff.id
    assert (
        client.post(
            f"/api/v1/attendance/swipes/{ev_dismiss_id}/resolve",
            headers=staff_h,
            json={"student_id": s1.id, "reason": "Cannot resolve dismissed"},
        ).status_code
        == 409
    )

    # Reconciliation after resolving/dismissing all 3 exceptions: unresolved_attempts == 0!
    r_rec_after = client.get(
        f"/api/v1/attendance/reconciliation?session_id={sess.id}",
        headers=staff_h,
    )
    assert r_rec_after.status_code == 200
    assert r_rec_after.json()["unresolved_attempts"] == 0
    assert r_rec_after.json()["canonical_attendance"] == 2
    assert r_rec_after.json()["failed_swipes"] == 2
    assert r_rec_after.json()["unmapped_swipes"] == 1

    # Pending queue for session is now empty; reconciled filter returns 2
    assert (
        client.get(
            f"/api/v1/attendance/swipes/exceptions?session_id={sess.id}&resolution_status=pending",
            headers=staff_h,
        ).json()["total"]
        == 0
    )
    assert (
        client.get(
            f"/api/v1/attendance/swipes/exceptions?session_id={sess.id}&resolution_status=reconciled",
            headers=staff_h,
        ).json()["total"]
        == 2
    )
