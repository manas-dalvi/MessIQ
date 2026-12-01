"""Idempotent synthetic dataset generator for MessIQ (Phase 02E).

All generated records are 100% fictional demonstration data using a fixed random
seed (SEED = 42) and ``example.test`` email addresses. Never deletes or truncates
existing records.

Run from ``D:\\MessIQ\\backend``:
    .\\.venv\\Scripts\\python.exe scripts\\seed_database.py
"""

from __future__ import annotations

import hashlib
import random
import sys
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from pathlib import Path

import pandas as pd
from faker import Faker
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

# Ensure ``backend/`` is on sys.path when invoked as ``python scripts/seed_database.py``
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.database import SessionLocal, engine  # noqa: E402
from app.models import (  # noqa: E402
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

SEED = 42
BASE_END_DATE = date(2026, 11, 24)
NUM_DAYS = 30
NUM_STUDENTS = 200
NUM_PROCUREMENT = 40
IST = timezone(timedelta(hours=5, minutes=30))

DEPARTMENTS = ["CSE", "ECE", "ME", "CE", "EE", "IT", "BT"]

MEAL_SCHEDULE: dict[str, tuple[time, time]] = {
    "breakfast": (time(7, 30), time(9, 30)),
    "lunch": (time(12, 30), time(14, 30)),
    "dinner": (time(19, 30), time(21, 30)),
}

# (name, category, description, unit, portion_per_attendee, popularity_weight, buffer_pct)
MENU_CATALOGUE: list[tuple[str, str, str, str, float, float, float]] = [
    ("Poha", "Breakfast", "Flattened rice tempered with mustard seeds and peanuts", "kg", 0.16, 0.72, 8.0),
    ("Masala Dosa", "Breakfast", "Crispy fermented crepe with spiced potato filling", "portions", 1.25, 0.88, 8.0),
    ("Aloo Paratha", "Breakfast", "Whole wheat flatbread stuffed with spiced mashed potato", "portions", 1.80, 0.85, 8.0),
    ("Idli Sambar", "Breakfast", "Steamed rice cakes served with lentil vegetable stew", "portions", 2.40, 0.76, 8.0),
    ("Vegetable Upma", "Breakfast", "Roasted semolina cooked with seasonal vegetables", "kg", 0.15, 0.52, 8.0),
    ("Paneer Butter Masala", "Main course", "Cottage cheese cubes in rich tomato cashew gravy", "kg", 0.14, 0.90, 10.0),
    ("Chole Masala", "Main course", "Spiced chickpea curry slow-simmered with aromatics", "kg", 0.14, 0.82, 10.0),
    ("Rajma Curry", "Main course", "Red kidney beans in thick spiced onion-tomato gravy", "kg", 0.14, 0.79, 10.0),
    ("Soyabean Curry", "Main course", "Protein-rich soya chunks in homestyle masala", "kg", 0.13, 0.48, 10.0),
    ("Kadai Paneer", "Main course", "Cottage cheese tossed with bell peppers and whole spices", "kg", 0.14, 0.86, 10.0),
    ("Steamed Basmati Rice", "Rice", "Plain steamed long-grain basmati rice", "kg", 0.16, 0.75, 10.0),
    ("Jeera Rice", "Rice", "Cumin-tempered aromatic basmati rice", "kg", 0.16, 0.81, 10.0),
    ("Vegetable Pulao", "Rice", "Fragrant spiced rice cooked with mixed vegetables", "kg", 0.18, 0.77, 10.0),
    ("Tandoori Roti", "Bread", "Whole wheat flatbread baked in clay oven", "portions", 2.60, 0.80, 10.0),
    ("Phulka", "Bread", "Soft puffed whole wheat flatbread", "portions", 2.80, 0.78, 10.0),
    ("Poori", "Bread", "Deep-fried puffed whole wheat bread", "portions", 3.00, 0.83, 10.0),
    ("Dal Tadka", "Dal", "Yellow lentils finished with roasted cumin and garlic", "liters", 0.15, 0.80, 10.0),
    ("Dal Makhani", "Dal", "Slow-cooked black lentils with cream and butter", "liters", 0.15, 0.87, 10.0),
    ("Moong Dal Fry", "Dal", "Lightly spiced split yellow moong lentils", "liters", 0.14, 0.68, 10.0),
    ("Aloo Gobi", "Vegetables", "Dry-roasted cauliflower and potatoes with turmeric", "kg", 0.12, 0.70, 10.0),
    ("Bhindi Masala", "Vegetables", "Pan-fried okra with caramelized onions and spices", "kg", 0.11, 0.74, 10.0),
    ("Mix Veg Sabzi", "Vegetables", "Seasonal mixed vegetables in mild masala", "kg", 0.12, 0.55, 10.0),
    ("Palak Corn", "Vegetables", "Spinach puree simmered with sweet corn kernels", "kg", 0.12, 0.66, 10.0),
    ("Kachumber Salad", "Salad", "Fresh diced cucumber, tomato, onion with lemon", "kg", 0.06, 0.73, 8.0),
    ("Sprouts Salad", "Salad", "Steamed moong sprouts with chaat masala and lime", "kg", 0.06, 0.62, 8.0),
    ("Gulab Jamun", "Dessert", "Warm milk-solid dumplings in cardamom sugar syrup", "portions", 1.50, 0.93, 8.0),
    ("Rice Kheer", "Dessert", "Creamy slow-simmered rice pudding with pistachios", "liters", 0.12, 0.84, 8.0),
    ("Fruit Custard", "Dessert", "Chilled vanilla custard with diced seasonal fruit", "liters", 0.12, 0.78, 8.0),
    ("Masala Chai", "Beverages", "Spiced Indian milk tea brewed with ginger and cardamom", "liters", 0.18, 0.89, 8.0),
    ("Sweet Lassi", "Beverages", "Chilled churned yogurt drink lightly sweetened", "liters", 0.22, 0.85, 8.0),
]

POSITIVE_COMMENTS = [
    "Well cooked and served hot.",
    "Great taste and good portion size.",
    "One of the best dishes this week.",
    "Freshly prepared and nicely spiced.",
]
NEUTRAL_COMMENTS = [
    "Taste was okay, could use slightly more seasoning.",
    "Average quality today.",
    "Decent meal overall.",
]
NEGATIVE_COMMENTS = [
    "A bit too oily today.",
    "Served lukewarm.",
    "Too salty compared to usual.",
    "Portion felt slightly undercooked.",
]

PROCUREMENT_ITEMS: list[tuple[str, str, float, float, float]] = [
    ("Basmati Rice", "kg", 150.0, 300.0, 95.0),
    ("Whole Wheat Flour", "kg", 120.0, 250.0, 44.0),
    ("Toor Dal", "kg", 60.0, 120.0, 145.0),
    ("Paneer", "kg", 35.0, 70.0, 360.0),
    ("Refined Sunflower Oil", "liters", 40.0, 90.0, 138.0),
    ("Potatoes", "kg", 80.0, 160.0, 32.0),
    ("Onions", "kg", 70.0, 140.0, 38.0),
    ("Tomatoes", "kg", 60.0, 130.0, 42.0),
    ("Toned Milk", "liters", 100.0, 200.0, 56.0),
    ("Sugar", "kg", 30.0, 70.0, 46.0),
    ("Tea Leaves", "kg", 8.0, 18.0, 420.0),
    ("Mixed Spices", "kg", 10.0, 25.0, 310.0),
]
SUPPLIERS = [
    "Annapurna Agro Traders",
    "Metro Wholesale Mart",
    "GreenValley Fresh Supplies",
    "Kisan Cooperative Store",
]


def hash_password(password: str, salt_hex: str) -> str:
    """Hash a password using PBKDF2-HMAC-SHA256 (stdlib, no plaintext storage)."""
    iterations = 120_000
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), iterations)
    return f"pbkdf2_sha256${iterations}${salt_hex}${dk.hex()}"


def verify_target_database(db: Session) -> None:
    """Confirm we are connected only to messiq_db as messiq_user."""
    db_name, db_user = db.execute(text("SELECT current_database(), current_user")).one()
    if db_name != "messiq_db" or db_user != "messiq_user":
        raise RuntimeError(f"Unsafe target database/user: db={db_name}, user={db_user}")


def seed_staff(db: Session) -> list[AdminUser]:
    """Create 1 administrator and 4 mess staff accounts idempotently."""
    staff_specs = [
        ("Dr. Arvind Kulkarni", "admin@messiq.example.test", "admin", "01" * 16),
        ("Ramesh Nair", "staff1@messiq.example.test", "mess_staff", "02" * 16),
        ("Sunita Verma", "staff2@messiq.example.test", "mess_staff", "03" * 16),
        ("Vikram Joshi", "staff3@messiq.example.test", "mess_staff", "04" * 16),
        ("Meena Kumari", "staff4@messiq.example.test", "mess_staff", "05" * 16),
    ]
    existing = {
        u.email: u for u in db.scalars(select(AdminUser)).all()
    }
    for name, email, role, salt_hex in staff_specs:
        if email not in existing:
            user = AdminUser(
                name=name,
                email=email,
                password_hash=hash_password(f"Synth!{role}_{salt_hex[:6]}", salt_hex),
                role=role,
                is_active=True,
            )
            db.add(user)
            existing[email] = user
    db.flush()
    return list(existing.values())


def seed_students(db: Session, rng: random.Random, fake: Faker) -> list[Student]:
    """Create 200 fictional students with deterministic codes SYN0001..SYN0200."""
    existing = {s.student_code: s for s in db.scalars(select(Student)).all()}
    for i in range(1, NUM_STUDENTS + 1):
        code = f"SYN{i:04d}"
        if code in existing:
            continue
        first = fake.first_name()
        last = fake.last_name()
        is_active = (i % 22) != 0  # ~9 inactive students for validation scenarios
        student = Student(
            student_code=code,
            card_uid=f"CARD-SYN{i:04d}",
            name=f"{first} {last}",
            department=DEPARTMENTS[(i - 1) % len(DEPARTMENTS)],
            year=((i - 1) % 4) + 1,
            email=f"syn{i:04d}.{first.lower()}.{last.lower()}@example.test",
            phone=f"+91-98{rng.randint(10000000, 99999999)}",
            is_active=is_active,
        )
        db.add(student)
        existing[code] = student
    db.flush()
    return [existing[f"SYN{i:04d}"] for i in range(1, NUM_STUDENTS + 1)]


def seed_menu_items(db: Session) -> dict[str, MenuItem]:
    """Create 30 menu items across 9 categories idempotently."""
    existing = {m.name: m for m in db.scalars(select(MenuItem)).all()}
    for name, category, desc, *_ in MENU_CATALOGUE:
        if name not in existing:
            item = MenuItem(name=name, category=category, description=desc, is_active=True)
            db.add(item)
            existing[name] = item
    db.flush()
    return existing


def seed_meal_sessions_and_menus(
    db: Session, menu_by_name: dict[str, MenuItem], rng: random.Random
) -> tuple[list[MealSession], list[SessionMenuItem]]:
    """Create 90 meal sessions (30 days x 3 meals) and assign dishes to each session."""
    start_date = BASE_END_DATE - timedelta(days=NUM_DAYS - 1)
    existing_sessions = {
        (s.session_date, s.meal_type): s for s in db.scalars(select(MealSession)).all()
    }
    sessions: list[MealSession] = []
    for day_offset in range(NUM_DAYS):
        s_date = start_date + timedelta(days=day_offset)
        for meal_type, (t_start, t_end) in MEAL_SCHEDULE.items():
            key = (s_date, meal_type)
            if key not in existing_sessions:
                ms = MealSession(
                    session_date=s_date,
                    meal_type=meal_type,
                    start_time=t_start,
                    end_time=t_end,
                    notes=f"Scheduled {meal_type} for {s_date.isoformat()}",
                )
                db.add(ms)
                existing_sessions[key] = ms
            sessions.append(existing_sessions[key])
    db.flush()

    by_cat: dict[str, list[MenuItem]] = {}
    for name, cat, *_ in MENU_CATALOGUE:
        by_cat.setdefault(cat, []).append(menu_by_name[name])

    existing_smi = {
        (smi.session_id, smi.menu_item_id): smi
        for smi in db.scalars(select(SessionMenuItem)).all()
    }
    all_smi: list[SessionMenuItem] = []

    for ms in sessions:
        if ms.meal_type == "breakfast":
            chosen = rng.sample(by_cat["Breakfast"], 2) + [menu_by_name["Masala Chai"]]
        elif ms.meal_type == "lunch":
            chosen = (
                rng.sample(by_cat["Main course"], 1)
                + rng.sample(by_cat["Rice"], 1)
                + rng.sample(by_cat["Bread"], 1)
                + rng.sample(by_cat["Dal"], 1)
                + rng.sample(by_cat["Vegetables"], 1)
                + rng.sample(by_cat["Salad"], 1)
            )
            if ms.session_date.weekday() in (2, 5, 6):
                chosen.append(rng.choice(by_cat["Dessert"]))
        else:  # dinner
            chosen = (
                rng.sample(by_cat["Main course"], 1)
                + rng.sample(by_cat["Rice"], 1)
                + rng.sample(by_cat["Bread"], 1)
                + rng.sample(by_cat["Dal"], 1)
                + rng.sample(by_cat["Vegetables"], 1)
            )
            if ms.session_date.weekday() in (4, 6):
                chosen.append(rng.choice(by_cat["Dessert"]))

        for order_idx, item in enumerate(chosen, start=1):
            key = (ms.id, item.id)
            if key not in existing_smi:
                smi = SessionMenuItem(
                    session_id=ms.id,
                    menu_item_id=item.id,
                    display_order=order_idx,
                )
                db.add(smi)
                existing_smi[key] = smi
            all_smi.append(existing_smi[key])

    db.flush()
    return sessions, all_smi


def seed_attendance_and_swipes(
    db: Session,
    sessions: list[MealSession],
    students: list[Student],
    staff_users: list[AdminUser],
    rng: random.Random,
) -> dict[int, int]:
    """Generate realistic swipe events, canonical attendance, and genuine adjustments."""
    mess_staff = [u for u in staff_users if u.role == "mess_staff"]
    active_students = [s for s in students if s.is_active]
    inactive_students = [s for s in students if not s.is_active]

    # Pre-assign stable participation propensity per student
    propensity = {s.id: rng.uniform(0.75, 1.15) for s in active_students}

    sessions_with_attendance = set(
        db.scalars(select(AttendanceRecord.session_id).distinct()).all()
    )
    sessions_with_swipes = set(
        db.scalars(
            select(SwipeEvent.session_id).where(SwipeEvent.session_id.is_not(None)).distinct()
        ).all()
    )

    session_attendee_counts: dict[int, int] = {}

    for ms in sessions:
        if ms.id in sessions_with_attendance or ms.id in sessions_with_swipes:
            count = db.scalar(
                select(func.count(AttendanceRecord.id)).where(
                    AttendanceRecord.session_id == ms.id,
                    AttendanceRecord.verification_status != "revoked",
                )
            )
            session_attendee_counts[ms.id] = int(count or 0)
            continue

        is_weekend = ms.session_date.weekday() >= 5
        base_rate = {"breakfast": 0.62, "lunch": 0.82, "dinner": 0.78}[ms.meal_type]
        if is_weekend:
            base_rate += -0.10 if ms.meal_type == "breakfast" else 0.04

        base_dt = datetime.combine(ms.session_date, ms.start_time or time(12, 0), tzinfo=IST)
        valid_attendees = 0

        for st in active_students:
            p = min(0.96, base_rate * propensity[st.id])
            if rng.random() > p:
                continue

            swipe_dt = base_dt + timedelta(minutes=rng.randint(2, 105), seconds=rng.randint(0, 59))
            roll = rng.random()

            if roll < 0.91:
                # Successful swipe -> canonical attendance
                ev = SwipeEvent(
                    student_id=st.id,
                    session_id=ms.id,
                    card_reference=st.card_uid,
                    swiped_at=swipe_dt,
                    source="rfid_kiosk",
                    status="accepted",
                )
                db.add(ev)
                db.flush()

                att = AttendanceRecord(
                    session_id=ms.id,
                    student_id=st.id,
                    swipe_event_id=ev.id,
                    source="swipe",
                    verification_status="verified",
                    recorded_at=swipe_dt,
                )
                db.add(att)
                valid_attendees += 1

                # ~4% duplicate tap attempt (must NOT create a second attendance record)
                if rng.random() < 0.04:
                    dup_ev = SwipeEvent(
                        student_id=st.id,
                        session_id=ms.id,
                        card_reference=st.card_uid,
                        swiped_at=swipe_dt + timedelta(seconds=rng.randint(15, 120)),
                        source="rfid_kiosk",
                        status="duplicate",
                        reason="Duplicate tap within cooldown window",
                    )
                    db.add(dup_ev)

            elif roll < 0.95:
                # Failed swipe attempt
                ev = SwipeEvent(
                    student_id=st.id,
                    session_id=ms.id,
                    card_reference=st.card_uid,
                    swiped_at=swipe_dt,
                    source="rfid_kiosk",
                    status="failed",
                    reason=rng.choice(["Card read timeout", "Reader communication error"]),
                )
                db.add(ev)
                db.flush()

                # ~75% of failed swipes are manually verified by staff; 25% remain failed only
                if rng.random() < 0.75:
                    att = AttendanceRecord(
                        session_id=ms.id,
                        student_id=st.id,
                        swipe_event_id=ev.id,
                        source="manual",
                        verification_status="verified",
                        recorded_at=swipe_dt + timedelta(minutes=2),
                    )
                    db.add(att)
                    db.flush()
                    adj = AttendanceAdjustment(
                        attendance_record_id=att.id,
                        adjusted_by_id=rng.choice(mess_staff).id,
                        action_type="manual_add",
                        previous_status=None,
                        new_status="verified",
                        reason="Manual verification after kiosk read failure",
                        adjusted_at=swipe_dt + timedelta(minutes=2),
                    )
                    db.add(adj)
                    valid_attendees += 1
            else:
                # Manual attendance without swipe (forgot card)
                att = AttendanceRecord(
                    session_id=ms.id,
                    student_id=st.id,
                    swipe_event_id=None,
                    source="manual",
                    verification_status="verified",
                    recorded_at=swipe_dt,
                )
                db.add(att)
                db.flush()
                adj = AttendanceAdjustment(
                    attendance_record_id=att.id,
                    adjusted_by_id=rng.choice(mess_staff).id,
                    action_type="manual_add",
                    previous_status=None,
                    new_status="verified",
                    reason="Student forgot RFID card; verified by mess staff",
                    adjusted_at=swipe_dt,
                )
                db.add(adj)
                valid_attendees += 1

        # Inactive student failed attempt (~1 every 2 sessions)
        if inactive_students and rng.random() < 0.50:
            inact = rng.choice(inactive_students)
            db.add(
                SwipeEvent(
                    student_id=inact.id,
                    session_id=ms.id,
                    card_reference=inact.card_uid,
                    swiped_at=base_dt + timedelta(minutes=rng.randint(5, 80)),
                    source="rfid_kiosk",
                    status="failed",
                    reason="Inactive student mess membership",
                )
            )

        # Unmapped RFID card attempt (~1 every 2 sessions)
        if rng.random() < 0.50:
            db.add(
                SwipeEvent(
                    student_id=None,
                    session_id=ms.id,
                    card_reference=f"UNMAPPED-{rng.randint(1000, 9999)}",
                    swiped_at=base_dt + timedelta(minutes=rng.randint(5, 90)),
                    source="rfid_kiosk",
                    status="unmapped",
                    reason="Unrecognized RFID card UID",
                )
            )

        session_attendee_counts[ms.id] = valid_attendees

    db.flush()
    return session_attendee_counts


def seed_food_production(
    db: Session,
    session_menu_items: list[SessionMenuItem],
    session_attendee_counts: dict[int, int],
    staff_users: list[AdminUser],
    rng: random.Random,
) -> None:
    """Create realistic food production and leftover quantities per session-menu item."""
    mess_staff = [u for u in staff_users if u.role == "mess_staff"]
    catalogue_meta = {name: (unit, portion, pop, buf) for name, _, _, unit, portion, pop, buf in MENU_CATALOGUE}
    menu_names = {m.id: m.name for m in db.scalars(select(MenuItem)).all()}
    existing_prod = {fp.session_menu_item_id for fp in db.scalars(select(FoodProduction)).all()}

    for smi in session_menu_items:
        if smi.id in existing_prod:
            continue
        d_name = menu_names[smi.menu_item_id]
        unit, portion_per_att, pop, _ = catalogue_meta[d_name]
        attendees = max(1, session_attendee_counts.get(smi.session_id, 100))

        # Prepared quantity correlates with attendance + slight planning variance
        prep_val = round(attendees * portion_per_att * rng.uniform(0.95, 1.12), 2)
        prep_dec = Decimal(f"{max(0.0, prep_val):.2f}")

        # Waste % is lower for popular dishes, higher for less popular items
        waste_ratio = max(0.02, min(0.22, (1.1 - pop) * 0.25 + rng.uniform(-0.02, 0.04)))
        leftover_val = round(float(prep_dec) * waste_ratio, 2)
        leftover_dec = min(prep_dec, Decimal(f"{max(0.0, leftover_val):.2f}"))

        db.add(
            FoodProduction(
                session_menu_item_id=smi.id,
                quantity_prepared=prep_dec,
                leftover_quantity=leftover_dec,
                unit=unit,
                recorded_by_id=rng.choice(mess_staff).id,
            )
        )
    db.flush()


def seed_feedback(
    db: Session,
    sessions: list[MealSession],
    session_menu_items: list[SessionMenuItem],
    staff_users: list[AdminUser],
    rng: random.Random,
) -> None:
    """Create dish-wise student feedback for attendees without violating uniqueness."""
    catalogue_pop = {name: pop for name, _, _, _, _, pop, _ in MENU_CATALOGUE}
    menu_names = {m.id: m.name for m in db.scalars(select(MenuItem)).all()}

    smi_by_session: dict[int, list[SessionMenuItem]] = {}
    for smi in session_menu_items:
        smi_by_session.setdefault(smi.session_id, []).append(smi)

    existing_fb = set(
        db.execute(select(Feedback.student_id, Feedback.session_id, Feedback.menu_item_id)).all()
    )
    sessions_with_feedback = set(db.scalars(select(Feedback.session_id).distinct()).all())

    for ms in sessions:
        if ms.id in sessions_with_feedback:
            continue
        attendee_ids = list(
            db.scalars(
                select(AttendanceRecord.student_id).where(
                    AttendanceRecord.session_id == ms.id,
                    AttendanceRecord.verification_status != "revoked",
                )
            ).all()
        )
        if not attendee_ids:
            continue
        dishes = smi_by_session.get(ms.id, [])
        if not dishes:
            continue

        sample_size = max(1, int(len(attendee_ids) * rng.uniform(0.14, 0.22)))
        raters = rng.sample(attendee_ids, min(sample_size, len(attendee_ids)))
        base_dt = datetime.combine(ms.session_date, ms.end_time or time(14, 0), tzinfo=IST)

        for st_id in raters:
            for smi in rng.sample(dishes, min(rng.choice([1, 1, 2]), len(dishes))):
                key = (st_id, ms.id, smi.menu_item_id)
                if key in existing_fb:
                    continue
                pop = catalogue_pop[menu_names[smi.menu_item_id]]
                # Weighted 1..5 rating biased by dish popularity
                weights = [
                    max(0.03, 0.14 - pop * 0.10),
                    max(0.06, 0.20 - pop * 0.12),
                    0.22,
                    0.28 + pop * 0.10,
                    0.12 + pop * 0.24,
                ]
                rating = rng.choices([1, 2, 3, 4, 5], weights=weights, k=1)[0]
                comment = None
                if rng.random() < 0.45:
                    if rating >= 4:
                        comment = rng.choice(POSITIVE_COMMENTS)
                    elif rating == 3:
                        comment = rng.choice(NEUTRAL_COMMENTS)
                    else:
                        comment = rng.choice(NEGATIVE_COMMENTS)

                db.add(
                    Feedback(
                        student_id=st_id,
                        session_id=ms.id,
                        menu_item_id=smi.menu_item_id,
                        session_menu_item_id=smi.id,
                        rating=rating,
                        comment=comment,
                        submitted_at=base_dt + timedelta(minutes=rng.randint(5, 180)),
                    )
                )
                existing_fb.add(key)
    db.flush()


def seed_procurement(
    db: Session, staff_users: list[AdminUser], rng: random.Random
) -> None:
    """Create 40 fictional procurement records across the 30-day window."""
    existing_count = db.scalar(select(func.count(ProcurementRecord.id))) or 0
    if existing_count >= NUM_PROCUREMENT:
        return

    mess_staff = [u for u in staff_users if u.role == "mess_staff"]
    start_date = BASE_END_DATE - timedelta(days=NUM_DAYS - 1)
    existing_keys = set(
        db.execute(
            select(
                ProcurementRecord.ingredient_name,
                ProcurementRecord.purchase_date,
                ProcurementRecord.supplier,
            )
        ).all()
    )

    to_create = NUM_PROCUREMENT - existing_count
    created = 0
    attempts = 0
    while created < to_create and attempts < 200:
        attempts += 1
        ing, unit, q_min, q_max, unit_price = rng.choice(PROCUREMENT_ITEMS)
        p_date = start_date + timedelta(days=rng.randint(0, NUM_DAYS - 1))
        supplier = rng.choice(SUPPLIERS)
        if (ing, p_date, supplier) in existing_keys:
            continue

        qty = round(rng.uniform(q_min, q_max), 3)
        cost = None if rng.random() < 0.15 else Decimal(f"{round(qty * unit_price, 2):.2f}")
        db.add(
            ProcurementRecord(
                ingredient_name=ing,
                quantity=Decimal(f"{qty:.3f}"),
                unit=unit,
                supplier=supplier,
                purchase_date=p_date,
                total_cost=cost,
                recorded_by_id=rng.choice(mess_staff).id,
                notes="Routine hostel mess procurement",
            )
        )
        existing_keys.add((ing, p_date, supplier))
        created += 1
    db.flush()


def seed_recommendations(db: Session, staff_users: list[AdminUser]) -> None:
    """Generate transparent preparation recommendations using strictly prior historical data."""
    admin_user = next(u for u in staff_users if u.role == "admin")
    buffer_by_name = {name: Decimal(f"{buf:.2f}") for name, _, _, _, _, _, buf in MENU_CATALOGUE}
    existing_recs = set(
        db.scalars(select(PreparationRecommendation.session_menu_item_id)).all()
    )

    # Load historical session, production, and attendance data into Pandas for clean causal slicing
    rows = db.execute(
        select(
            SessionMenuItem.id.label("smi_id"),
            SessionMenuItem.session_id,
            SessionMenuItem.menu_item_id,
            MealSession.session_date,
            MealSession.meal_type,
            MenuItem.name.label("dish_name"),
            FoodProduction.quantity_prepared,
            FoodProduction.leftover_quantity,
            FoodProduction.unit,
        )
        .join(MealSession, SessionMenuItem.session_id == MealSession.id)
        .join(MenuItem, SessionMenuItem.menu_item_id == MenuItem.id)
        .join(FoodProduction, FoodProduction.session_menu_item_id == SessionMenuItem.id)
    ).all()

    att_rows = db.execute(
        select(
            AttendanceRecord.session_id,
            func.count(AttendanceRecord.id).label("attendees"),
        )
        .where(AttendanceRecord.verification_status != "revoked")
        .group_by(AttendanceRecord.session_id)
    ).all()
    att_map = {r.session_id: int(r.attendees) for r in att_rows}

    df = pd.DataFrame([dict(r._mapping) for r in rows])
    if df.empty:
        return

    df["attendees"] = df["session_id"].map(att_map).fillna(0).astype(int)
    df["consumed"] = (
        df["quantity_prepared"].astype(float) - df["leftover_quantity"].astype(float)
    )
    df = df.sort_values(["session_date", "meal_type", "smi_id"]).reset_index(drop=True)

    # Session-level attendance table for rolling expected attendance (strictly prior dates)
    sess_att_df = (
        df[["session_id", "session_date", "meal_type", "attendees"]]
        .drop_duplicates()
        .sort_values("session_date")
    )

    for row in df.itertuples(index=False):
        if row.smi_id in existing_recs:
            continue

        # Strictly prior history (session_date < row.session_date)
        prior_dish = df[
            (df["menu_item_id"] == row.menu_item_id)
            & (df["meal_type"] == row.meal_type)
            & (df["session_date"] < row.session_date)
            & (df["attendees"] > 0)
        ]
        if len(prior_dish) < 2:
            # Insufficient historical data -> omit rather than inventing a value
            continue

        prior_sess = sess_att_df[
            (sess_att_df["meal_type"] == row.meal_type)
            & (sess_att_df["session_date"] < row.session_date)
            & (sess_att_df["attendees"] > 0)
        ].tail(7)
        if prior_sess.empty:
            continue

        avg_per_att = float((prior_dish["consumed"] / prior_dish["attendees"]).mean())
        expected_att = float(prior_sess["attendees"].mean())
        buf_pct = buffer_by_name[row.dish_name]
        rec_qty = round(avg_per_att * expected_att * (1.0 + float(buf_pct) / 100.0), 2)

        basis = (
            f"Based on {len(prior_dish)} prior {row.meal_type} servings before "
            f"{row.session_date.isoformat()}: avg_consumed_per_attendee={avg_per_att:.4f} "
            f"{row.unit}, expected_attendance={expected_att:.1f} (last {len(prior_sess)} "
            f"{row.meal_type} sessions), buffer={buf_pct}%"
        )

        db.add(
            PreparationRecommendation(
                session_menu_item_id=row.smi_id,
                recommended_quantity=Decimal(f"{max(0.0, rec_qty):.2f}"),
                unit=row.unit,
                buffer_percentage=buf_pct,
                historical_basis=basis,
                generated_by_id=admin_user.id,
            )
        )
    db.flush()


def run_seed() -> None:
    """Execute the full idempotent synthetic seed inside a transaction."""
    rng = random.Random(SEED)
    fake = Faker("en_IN")
    Faker.seed(SEED)

    with SessionLocal() as db:
        try:
            verify_target_database(db)
            staff_users = seed_staff(db)
            students = seed_students(db, rng, fake)
            menu_by_name = seed_menu_items(db)
            sessions, session_menu_items = seed_meal_sessions_and_menus(db, menu_by_name, rng)
            session_att_counts = seed_attendance_and_swipes(
                db, sessions, students, staff_users, rng
            )
            seed_food_production(db, session_menu_items, session_att_counts, staff_users, rng)
            seed_feedback(db, sessions, session_menu_items, staff_users, rng)
            seed_procurement(db, staff_users, rng)
            seed_recommendations(db, staff_users)
            db.commit()
        except Exception:
            db.rollback()
            raise
        finally:
            engine.dispose()


if __name__ == "__main__":
    run_seed()
    print("MessIQ synthetic dataset seeding completed successfully.")
