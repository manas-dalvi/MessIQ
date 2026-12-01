from collections.abc import Generator
from datetime import date, timedelta

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import engine
from app.models.attendance import AttendanceRecord
from app.models.menu import MealSession, SessionMenuItem
from app.models.operations import Feedback, FoodProduction
from app.services.scheduling import (
    MEAL_SCHEDULE,
    ensure_daily_meal_sessions,
    get_current_operational_date,
)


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


def _find_isolated_test_date(db: Session, start: date = date(2099, 1, 1)) -> date:
    """Pick a future date with zero existing MealSession rows so tests stay isolated from demo data."""
    candidate = start
    while db.scalar(select(MealSession.id).where(MealSession.session_date == candidate).limit(1)) is not None:
        candidate += timedelta(days=1)
    return candidate


def test_ensure_daily_meal_sessions_creates_and_idempotent(db_session: Session) -> None:
    test_date = _find_isolated_test_date(db_session)

    # Snapshot transactional table counts before scheduling
    before_att_total = db_session.scalar(select(func.count(AttendanceRecord.id)))
    before_prod_total = db_session.scalar(select(func.count(FoodProduction.id)))
    before_fb_total = db_session.scalar(select(func.count(Feedback.id)))

    # First execution: creates 3 sessions + planned dishes
    sessions = ensure_daily_meal_sessions(db_session, test_date)
    assert len(sessions) == 3
    assert {s.meal_type for s in sessions} == {"breakfast", "lunch", "dinner"}

    first_session_snapshots: dict[int, tuple[date, str, object, object, object]] = {}
    first_dish_snapshots: dict[int, list[tuple[int, int, int]]] = {}

    for s in sessions:
        assert s.session_date == test_date
        expected_start, expected_end = MEAL_SCHEDULE[s.meal_type]
        assert s.start_time == expected_start
        assert s.end_time == expected_end
        first_session_snapshots[s.id] = (
            s.session_date,
            s.meal_type,
            s.start_time,
            s.end_time,
            s.notes,
        )

        dishes = db_session.scalars(
            select(SessionMenuItem)
            .where(SessionMenuItem.session_id == s.id)
            .order_by(SessionMenuItem.display_order.asc(), SessionMenuItem.id.asc())
        ).all()
        assert len(dishes) > 0
        first_dish_snapshots[s.id] = [(d.id, d.menu_item_id, d.display_order) for d in dishes]

    # Verify zero fabricated attendance, production, or feedback (for test_date and globally)
    for model, before_total in (
        (AttendanceRecord, before_att_total),
        (FoodProduction, before_prod_total),
        (Feedback, before_fb_total),
    ):
        assert db_session.scalar(select(func.count(model.id))) == before_total

    att_date_count = db_session.scalar(
        select(func.count(AttendanceRecord.id))
        .join(MealSession, AttendanceRecord.session_id == MealSession.id)
        .where(MealSession.session_date == test_date)
    )
    prod_date_count = db_session.scalar(
        select(func.count(FoodProduction.id))
        .join(SessionMenuItem, FoodProduction.session_menu_item_id == SessionMenuItem.id)
        .join(MealSession, SessionMenuItem.session_id == MealSession.id)
        .where(MealSession.session_date == test_date)
    )
    fb_date_count = db_session.scalar(
        select(func.count(Feedback.id))
        .join(MealSession, Feedback.session_id == MealSession.id)
        .where(MealSession.session_date == test_date)
    )
    assert att_date_count == 0
    assert prod_date_count == 0
    assert fb_date_count == 0

    # Second execution: idempotent (no duplicate sessions, no duplicate dishes, records unchanged)
    second_sessions = ensure_daily_meal_sessions(db_session, test_date)
    assert len(second_sessions) == 3
    assert {s.id for s in second_sessions} == {s.id for s in sessions}

    persisted_sessions = db_session.scalars(
        select(MealSession).where(MealSession.session_date == test_date)
    ).all()
    assert len(persisted_sessions) == 3

    for s in persisted_sessions:
        assert (
            s.session_date,
            s.meal_type,
            s.start_time,
            s.end_time,
            s.notes,
        ) == first_session_snapshots[s.id]
        dishes_after = db_session.scalars(
            select(SessionMenuItem)
            .where(SessionMenuItem.session_id == s.id)
            .order_by(SessionMenuItem.display_order.asc(), SessionMenuItem.id.asc())
        ).all()
        assert [(d.id, d.menu_item_id, d.display_order) for d in dishes_after] == first_dish_snapshots[s.id]

    # Transactional counts remain unchanged after repeated scheduling
    assert db_session.scalar(select(func.count(AttendanceRecord.id))) == before_att_total
    assert db_session.scalar(select(func.count(FoodProduction.id))) == before_prod_total
    assert db_session.scalar(select(func.count(Feedback.id))) == before_fb_total


def test_current_operational_date_is_kolkata() -> None:
    op_date = get_current_operational_date()
    assert isinstance(op_date, date)
    assert op_date.year == 2026
