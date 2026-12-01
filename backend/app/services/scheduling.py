"""Daily meal session scheduling service for MessIQ.

Ensures that scheduled meal sessions (Breakfast, Lunch, Dinner) and standard
assigned menu items exist for the active operational day (Asia/Kolkata).
Safe and idempotent: never duplicates existing sessions or overwrites records.
Does NOT fabricate attendance, production, or feedback.
"""

from __future__ import annotations

import logging
from datetime import date, datetime, time
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.models.menu import MealSession, MenuItem, SessionMenuItem

logger = logging.getLogger(__name__)

MEAL_SCHEDULE: dict[str, tuple[time, time]] = {
    "breakfast": (time(7, 30), time(9, 30)),
    "lunch": (time(12, 30), time(14, 30)),
    "dinner": (time(19, 30), time(21, 30)),
}

# Standard scheduled menu categories per meal type
# Follows the standard hostel operational rotation rules:
# - Breakfast: 2 Breakfast items + 1 Beverage (Masala Chai)
# - Lunch: 1 Main course + 1 Rice + 1 Bread + 1 Dal + 1 Vegetables + 1 Salad (+ Dessert on Wed/Sat/Sun)
# - Dinner: 1 Main course + 1 Rice + 1 Bread + 1 Dal + 1 Vegetables (+ Dessert on Fri/Sun)
STANDARD_MENU_RULES: dict[str, list[str]] = {
    "breakfast": ["Breakfast", "Breakfast", "Beverages"],
    "lunch": ["Main course", "Rice", "Bread", "Dal", "Vegetables", "Salad"],
    "dinner": ["Main course", "Rice", "Bread", "Dal", "Vegetables"],
}


def get_current_operational_date() -> date:
    """Return the current calendar date in the application's configured timezone."""
    tz = ZoneInfo(settings.APP_TIMEZONE)
    return datetime.now(tz).date()


def get_standard_dishes_for_session(
    meal_type: str, session_date: date, active_items: list[MenuItem]
) -> list[MenuItem]:
    """Deterministically select scheduled dishes for a meal session from active menu items."""
    by_category: dict[str, list[MenuItem]] = {}
    for item in active_items:
        by_category.setdefault(item.category, []).append(item)

    chosen: list[MenuItem] = []
    weekday = session_date.weekday()

    if meal_type == "breakfast":
        bf_items = by_category.get("Breakfast", [])
        if bf_items:
            # Deterministic rotation based on day of month
            offset = session_date.day % len(bf_items)
            chosen.append(bf_items[offset])
            if len(bf_items) > 1:
                chosen.append(bf_items[(offset + 1) % len(bf_items)])
        bev_items = by_category.get("Beverages", [])
        if bev_items:
            chai = next((b for b in bev_items if "Chai" in b.name), bev_items[0])
            chosen.append(chai)

    elif meal_type == "lunch":
        for cat in ["Main course", "Rice", "Bread", "Dal", "Vegetables", "Salad"]:
            cat_items = by_category.get(cat, [])
            if cat_items:
                offset = (session_date.day + len(chosen)) % len(cat_items)
                chosen.append(cat_items[offset])
        # Dessert on Wednesday (2), Saturday (5), Sunday (6)
        if weekday in (2, 5, 6):
            dessert_items = by_category.get("Dessert", [])
            if dessert_items:
                offset = session_date.day % len(dessert_items)
                chosen.append(dessert_items[offset])

    elif meal_type == "dinner":
        for cat in ["Main course", "Rice", "Bread", "Dal", "Vegetables"]:
            cat_items = by_category.get(cat, [])
            if cat_items:
                offset = (session_date.day + 1 + len(chosen)) % len(cat_items)
                chosen.append(cat_items[offset])
        # Dessert on Friday (4), Sunday (6)
        if weekday in (4, 6):
            dessert_items = by_category.get("Dessert", [])
            if dessert_items:
                offset = (session_date.day + 1) % len(dessert_items)
                chosen.append(dessert_items[offset])

    return chosen


def ensure_daily_meal_sessions(
    db: Session, target_date: date | None = None
) -> list[MealSession]:
    """Ensure all standard meal sessions and planned dishes exist for target_date.

    If target_date is not specified, uses the current operational date in Asia/Kolkata.
    Idempotent: skips sessions and dishes that already exist.
    """
    if target_date is None:
        target_date = get_current_operational_date()

    existing_sessions = {
        s.meal_type: s
        for s in db.scalars(
            select(MealSession).where(MealSession.session_date == target_date)
        ).all()
    }

    sessions_to_return: list[MealSession] = []
    created_any = False

    for meal_type, (t_start, t_end) in MEAL_SCHEDULE.items():
        if meal_type not in existing_sessions:
            ms = MealSession(
                session_date=target_date,
                meal_type=meal_type,
                start_time=t_start,
                end_time=t_end,
                notes=f"Scheduled {meal_type} for {target_date.isoformat()}",
            )
            db.add(ms)
            db.flush()
            existing_sessions[meal_type] = ms
            created_any = True
            logger.info("Auto-scheduled %s session for %s (id=%d)", meal_type, target_date, ms.id)

        sessions_to_return.append(existing_sessions[meal_type])

    # Ensure planned menu items are assigned to each session
    active_items = db.scalars(select(MenuItem).where(MenuItem.is_active == True)).all()
    if active_items:
        for ms in sessions_to_return:
            existing_smi_count = int(
                db.scalar(
                    select(func.count(SessionMenuItem.id)).where(
                        SessionMenuItem.session_id == ms.id
                    )
                )
                or 0
            )
            if existing_smi_count == 0:
                dishes = get_standard_dishes_for_session(ms.meal_type, target_date, active_items)
                for order_idx, dish in enumerate(dishes, start=1):
                    smi = SessionMenuItem(
                        session_id=ms.id,
                        menu_item_id=dish.id,
                        display_order=order_idx,
                    )
                    db.add(smi)
                created_any = True
                logger.info(
                    "Assigned %d planned menu items to %s session on %s",
                    len(dishes),
                    ms.meal_type,
                    target_date,
                )

    if created_any:
        db.commit()

    return sessions_to_return
