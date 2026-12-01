from sqlalchemy import func, select, text

from app.database import SessionLocal
from app.models import (
    AdminUser,
    AttendanceAdjustment,
    AttendanceRecord,
    Feedback,
    FoodProduction,
    MealSession,
    MenuItem,
    PreparationRecommendation,
    ProcurementRecord,
    SessionMenuItem,
    Student,
    SwipeEvent,
)
from scripts.seed_database import run_seed


def test_seed_idempotency_and_integrity() -> None:
    # Run twice to verify idempotency (no duplicates on rerun)
    run_seed()
    with SessionLocal() as db:
        counts_first = {
            "students": db.scalar(select(func.count(Student.id))),
            "admin_users": db.scalar(select(func.count(AdminUser.id))),
            "meal_sessions": db.scalar(select(func.count(MealSession.id))),
            "menu_items": db.scalar(select(func.count(MenuItem.id))),
            "session_menu_items": db.scalar(select(func.count(SessionMenuItem.id))),
            "swipe_events": db.scalar(select(func.count(SwipeEvent.id))),
            "attendance_records": db.scalar(select(func.count(AttendanceRecord.id))),
            "attendance_adjustments": db.scalar(select(func.count(AttendanceAdjustment.id))),
            "food_production": db.scalar(select(func.count(FoodProduction.id))),
            "feedback": db.scalar(select(func.count(Feedback.id))),
            "procurement_records": db.scalar(select(func.count(ProcurementRecord.id))),
            "preparation_recommendations": db.scalar(
                select(func.count(PreparationRecommendation.id))
            ),
        }

    run_seed()
    with SessionLocal() as db:
        counts_second = {
            "students": db.scalar(select(func.count(Student.id))),
            "admin_users": db.scalar(select(func.count(AdminUser.id))),
            "meal_sessions": db.scalar(select(func.count(MealSession.id))),
            "menu_items": db.scalar(select(func.count(MenuItem.id))),
            "session_menu_items": db.scalar(select(func.count(SessionMenuItem.id))),
            "swipe_events": db.scalar(select(func.count(SwipeEvent.id))),
            "attendance_records": db.scalar(select(func.count(AttendanceRecord.id))),
            "attendance_adjustments": db.scalar(select(func.count(AttendanceAdjustment.id))),
            "food_production": db.scalar(select(func.count(FoodProduction.id))),
            "feedback": db.scalar(select(func.count(Feedback.id))),
            "procurement_records": db.scalar(select(func.count(ProcurementRecord.id))),
            "preparation_recommendations": db.scalar(
                select(func.count(PreparationRecommendation.id))
            ),
        }

        assert counts_first == counts_second
        assert counts_first["students"] == 200
        assert counts_first["admin_users"] == 5
        assert counts_first["meal_sessions"] >= 90
        assert 25 <= counts_first["menu_items"] <= 35
        assert 30 <= counts_first["procurement_records"] <= 50

        # No duplicate attendance per (session_id, student_id)
        dup_att = db.execute(
            text(
                "SELECT session_id, student_id FROM attendance_records "
                "GROUP BY session_id, student_id HAVING COUNT(*) > 1"
            )
        ).all()
        assert dup_att == []

        # No duplicate feedback per (student_id, session_id, menu_item_id)
        dup_fb = db.execute(
            text(
                "SELECT student_id, session_id, menu_item_id FROM feedback "
                "GROUP BY student_id, session_id, menu_item_id HAVING COUNT(*) > 1"
            )
        ).all()
        assert dup_fb == []

        # Food production constraints
        bad_prod = db.execute(
            text(
                "SELECT id FROM food_production "
                "WHERE quantity_prepared < 0 OR leftover_quantity < 0 "
                "OR leftover_quantity > quantity_prepared"
            )
        ).all()
        assert bad_prod == []
