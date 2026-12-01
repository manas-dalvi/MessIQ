from sqlalchemy import inspect, text

from app.database import engine

EXPECTED_TABLES = {
    "admin_users",
    "students",
    "meal_sessions",
    "menu_items",
    "session_menu_items",
    "swipe_events",
    "attendance_records",
    "attendance_adjustments",
    "food_production",
    "feedback",
    "procurement_records",
    "preparation_recommendations",
}


def test_database_connection_and_schema() -> None:
    with engine.connect() as conn:
        assert conn.execute(text("SELECT 1")).scalar() == 1
        db_name, db_user = conn.execute(text("SELECT current_database(), current_user")).one()
        assert db_name == "messiq_db"
        assert db_user == "messiq_user"

        inspector = inspect(conn)
        tables = set(inspector.get_table_names(schema="public"))
        assert EXPECTED_TABLES.issubset(tables)
        assert "alembic_version" in tables
