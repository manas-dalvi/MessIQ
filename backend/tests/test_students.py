from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.database import engine, get_db
from app.main import app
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
def auth_headers(db_session: Session) -> dict[str, dict[str, str]]:
    admin = AdminUser(
        name="Student Test Admin",
        email="stu.admin@example.test",
        password_hash=hash_password("TestAdmin!123"),
        role="admin",
        is_active=True,
    )
    staff = AdminUser(
        name="Student Test Staff",
        email="stu.staff@example.test",
        password_hash=hash_password("TestStaff!123"),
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
def sample_student(db_session: Session) -> Student:
    st = Student(
        student_code="TST0001",
        card_uid="CARD-TST0001",
        name="Aarav Sharma",
        department="CSE",
        year=2,
        email="tst0001@example.test",
        phone="+91-9000000001",
        is_active=True,
    )
    db_session.add(st)
    db_session.flush()
    return st


def test_admin_can_list_students(
    client: TestClient, auth_headers: dict[str, dict[str, str]]
) -> None:
    resp = client.get("/api/v1/students", headers=auth_headers["admin"])
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] >= 200
    assert len(data["items"]) == 20


def test_mess_staff_can_list_students(
    client: TestClient, auth_headers: dict[str, dict[str, str]]
) -> None:
    resp = client.get("/api/v1/students", headers=auth_headers["staff"])
    assert resp.status_code == 200


def test_admin_and_staff_can_retrieve_student(
    client: TestClient,
    auth_headers: dict[str, dict[str, str]],
    sample_student: Student,
) -> None:
    r_admin = client.get(f"/api/v1/students/{sample_student.id}", headers=auth_headers["admin"])
    r_staff = client.get(f"/api/v1/students/{sample_student.id}", headers=auth_headers["staff"])
    assert r_admin.status_code == 200
    assert r_staff.status_code == 200
    assert r_admin.json()["student_code"] == "TST0001"


def test_admin_can_create_student(
    client: TestClient, auth_headers: dict[str, dict[str, str]]
) -> None:
    resp = client.post(
        "/api/v1/students",
        headers=auth_headers["admin"],
        json={
            "student_code": "TST0099",
            "name": "Priya Nair",
            "department": "ECE",
            "year": 3,
            "email": "tst0099@example.test",
            "card_uid": "CARD-TST0099",
        },
    )
    assert resp.status_code == 201
    assert resp.json()["student_code"] == "TST0099"
    assert resp.json()["is_active"] is True


def test_mess_staff_cannot_create_student(
    client: TestClient, auth_headers: dict[str, dict[str, str]]
) -> None:
    resp = client.post(
        "/api/v1/students",
        headers=auth_headers["staff"],
        json={
            "student_code": "TST0100",
            "name": "Blocked Student",
            "department": "ME",
            "year": 1,
        },
    )
    assert resp.status_code == 403


def test_admin_can_update_student(
    client: TestClient,
    auth_headers: dict[str, dict[str, str]],
    sample_student: Student,
) -> None:
    resp = client.put(
        f"/api/v1/students/{sample_student.id}",
        headers=auth_headers["admin"],
        json={"name": "Aarav Verma", "year": 3},
    )
    assert resp.status_code == 200
    assert resp.json()["name"] == "Aarav Verma"
    assert resp.json()["year"] == 3


def test_mess_staff_cannot_update_student(
    client: TestClient,
    auth_headers: dict[str, dict[str, str]],
    sample_student: Student,
) -> None:
    resp = client.put(
        f"/api/v1/students/{sample_student.id}",
        headers=auth_headers["staff"],
        json={"name": "Unauthorized Edit"},
    )
    assert resp.status_code == 403


def test_duplicate_student_code_rejected(
    client: TestClient,
    auth_headers: dict[str, dict[str, str]],
    sample_student: Student,
) -> None:
    resp = client.post(
        "/api/v1/students",
        headers=auth_headers["admin"],
        json={
            "student_code": sample_student.student_code,
            "name": "Dup Code",
            "department": "CSE",
            "year": 1,
        },
    )
    assert resp.status_code == 409


def test_duplicate_email_rejected(
    client: TestClient,
    auth_headers: dict[str, dict[str, str]],
    sample_student: Student,
) -> None:
    resp = client.post(
        "/api/v1/students",
        headers=auth_headers["admin"],
        json={
            "student_code": "TST0002",
            "name": "Dup Email",
            "department": "CSE",
            "year": 1,
            "email": sample_student.email,
        },
    )
    assert resp.status_code == 409


def test_duplicate_rfid_uid_rejected(
    client: TestClient,
    auth_headers: dict[str, dict[str, str]],
    sample_student: Student,
) -> None:
    resp = client.post(
        "/api/v1/students",
        headers=auth_headers["admin"],
        json={
            "student_code": "TST0003",
            "name": "Dup Card",
            "department": "CSE",
            "year": 1,
            "card_uid": sample_student.card_uid,
        },
    )
    assert resp.status_code == 409


def test_student_activation_deactivation_and_card_update(
    client: TestClient,
    auth_headers: dict[str, dict[str, str]],
    sample_student: Student,
) -> None:
    r_deact = client.patch(
        f"/api/v1/students/{sample_student.id}/status",
        headers=auth_headers["admin"],
        json={"is_active": False},
    )
    assert r_deact.status_code == 200
    assert r_deact.json()["is_active"] is False

    r_card = client.patch(
        f"/api/v1/students/{sample_student.id}/card",
        headers=auth_headers["admin"],
        json={"card_uid": "CARD-NEW-999"},
    )
    assert r_card.status_code == 200
    assert r_card.json()["card_uid"] == "CARD-NEW-999"


def test_invalid_academic_year_rejected(
    client: TestClient, auth_headers: dict[str, dict[str, str]]
) -> None:
    resp = client.post(
        "/api/v1/students",
        headers=auth_headers["admin"],
        json={
            "student_code": "TST0004",
            "name": "Bad Year",
            "department": "CSE",
            "year": 9,
        },
    )
    assert resp.status_code == 422


def test_unknown_student_returns_404(
    client: TestClient, auth_headers: dict[str, dict[str, str]]
) -> None:
    resp = client.get("/api/v1/students/9999999", headers=auth_headers["admin"])
    assert resp.status_code == 404


def test_pagination_and_search(
    client: TestClient,
    auth_headers: dict[str, dict[str, str]],
    sample_student: Student,
) -> None:
    r_search = client.get(
        "/api/v1/students?search=TST0001",
        headers=auth_headers["staff"],
    )
    assert r_search.status_code == 200
    assert r_search.json()["total"] == 1
    assert r_search.json()["items"][0]["student_code"] == "TST0001"

    r_page = client.get(
        "/api/v1/students?page=2&page_size=10",
        headers=auth_headers["staff"],
    )
    assert r_page.status_code == 200
    assert r_page.json()["page"] == 2
    assert len(r_page.json()["items"]) == 10
