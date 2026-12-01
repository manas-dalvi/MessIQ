# MessIQ Synthetic Dataset (Phase 02E)

> **Disclaimer:** All generated records (names, student codes, RFID card UIDs, `@example.test` emails, phone numbers, suppliers, attendance, feedback, and production numbers) are **100% fictional demonstration data** and do not represent real university or student records.

## Overview

`seed_database.py` populates `messiq_db` with interconnected demonstration data using a **fixed random seed (`SEED = 42`)**:

- **Staff (`admin_users`)**: 1 administrator + 4 mess staff accounts (PBKDF2-HMAC-SHA256 hashed passwords; no plaintext passwords).
- **Students (`students`)**: 200 fictional students (`SYN0001`–`SYN0200`), including ~9 inactive accounts for validation scenarios.
- **Meal Sessions (`meal_sessions`)**: 30 consecutive historical dates × 3 meals/day = 90 sessions (`2026-10-26` to `2026-11-24`).
- **Menu Items (`menu_items`) & Assignments (`session_menu_items`)**: 30 dishes across 9 categories assigned to sessions by meal type.
- **Swipe Events & Attendance (`swipe_events`, `attendance_records`, `attendance_adjustments`)**: Realistic weekday/weekend attendance, accepted/failed/duplicate/unmapped swipe logs, and staff-verified manual attendance audit records.
- **Food Production (`food_production`)**: Prepared and leftover quantities correlated with session attendance and dish popularity.
- **Feedback (`feedback`)**: Dish-wise 1–5 ratings and optional comments from session attendees.
- **Procurement (`procurement_records`)**: 40 fictional ingredient purchase records.
- **Preparation Recommendations (`preparation_recommendations`)**: Causal, reproducible recommendations calculated strictly from prior historical sessions (`session_date < current_session_date`) with a documented buffer.

## How to Run

From `D:\MessIQ\backend`:

```powershell
.\.venv\Scripts\python.exe scripts\seed_database.py
```

## Safe Reruns (Idempotency)

The script is safe to rerun without deleting or truncating tables:
- Staff, students, menu items, meal sessions, session-menu items, feedback, procurement, food production, and recommendations are checked against deterministic identifiers/unique keys before insertion.
- Sessions that already have seeded attendance/swipe records are skipped.

## Verify Record Counts

```powershell
cd D:\MessIQ\backend
.\.venv\Scripts\pytest.exe -v
```
