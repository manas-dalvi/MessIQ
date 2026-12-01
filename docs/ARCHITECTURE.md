# MessIQ System Architecture

## 1. High-Level Architecture

```text
Browser (Next.js App Router UI)
  ├── /admin/*     ──▶ /api/auth/* & /api/backend/*      (messiq_admin_token HttpOnly cookie)
  ├── /mess/*      ──▶ /api/mess-auth/* & /api/mess-backend/* (messiq_mess_token HttpOnly cookie)
  └── /feedback    ──▶ /api/public/feedback/*            (unauthenticated, CSRF-checked POST)
                              │
                              ▼ (Server-side fetch over internal/local network)
                     FastAPI Backend (/api/v1/*)
                              │
                              ▼ (SQLAlchemy 2 sync ORM)
                     PostgreSQL 16 (messiq_db)
```

---

## 2. Authentication & Security Boundaries

- **Admin & Mess Staff Isolation:**
  - Admin login (`/api/auth/login`) rejects `mess_staff` with `403` and sets `messiq_admin_token` (`HttpOnly`, `SameSite=Lax`, `Secure` resolved via `resolveSecureCookie`).
  - Mess login (`/api/mess-auth/login`) accepts `mess_staff` or `admin` and sets `messiq_mess_token`.
  - No JWT is ever returned to client JavaScript or stored in `localStorage`/`sessionStorage`.
- **Next.js BFF Proxy & CSRF:**
  - `/api/backend/[...path]` and `/api/mess-backend/[...path]` validate paths against an explicit prefix allowlist (`validateProxyPath`), block traversal/encoded slashes, and enforce same-origin `Origin`/`Referer` validation (`validateCsrfOrigin`) on `POST`/`PUT`/`PATCH`.
  - `/api/mess-backend/[...path]` additionally blocks `/staff` at the BFF layer, and FastAPI enforces `require_admin` / `require_mess_staff` on every protected route.
- **Public Student Feedback (`/feedback`):**
  - Uses explicit routes `/api/public/feedback/eligible-sessions` (`GET`) and `/api/public/feedback` (`POST` with `validateCsrfOrigin`).
  - FastAPI restricts `eligible-sessions` to a 48-hour timezone-aware window (`Asia/Kolkata`, max 5 sessions), returns generic `403` eligibility errors to prevent student enumeration, and applies in-memory sliding-window rate limiting (`15/min` lookup, `20/min` submit).

---

## 3. Core Database Relationships (11 Tables)

- `admin_users` (`id`, `email`, `password_hash` Argon2id, `role` in `{'admin', 'mess_staff'}`, `is_active`)
- `students` (`id`, `student_code` unique, `card_uid` unique, `name`, `department`, `year`, `is_active`)
- `menu_items` (`id`, `name` unique, `category`, `is_active`)
- `meal_sessions` (`id`, `session_date`, `meal_type` unique pair `(session_date, meal_type)`, `start_time`, `end_time`)
- `session_menu_items` (`id`, `session_id` -> `meal_sessions`, `menu_item_id` -> `menu_items`, unique `(session_id, menu_item_id)`)
- `swipe_events` (`id`, `student_id`, `session_id`, `status` in `{'accepted', 'duplicate', 'failed', 'unmapped'}`)
- `attendance_records` (`id`, `session_id`, `student_id`, unique `(session_id, student_id)`, `source`, `verification_status`)
- `attendance_adjustments` (`id`, `attendance_record_id`, `adjusted_by_id`, `action_type`, `previous_status`, `new_status`, `reason`)
- `food_production` (`id`, `session_menu_item_id` unique, `quantity_prepared`, `leftover_quantity`, `unit` in `{'kg', 'liters', 'portions'}`)
- `procurement_records` (`id`, `ingredient_name`, `quantity`, `unit`, `supplier`, `purchase_date`, `total_cost`, `notes`)
- `feedback` (`id`, `student_id`, `session_id`, `menu_item_id`, unique `(student_id, session_id, menu_item_id)`, `rating` 1..5, `comment`)
- `preparation_recommendations` (`id`, `session_menu_item_id` unique, `recommended_quantity`, `unit`, `buffer_percentage`, `historical_basis`)

---

## 4. Deployment Considerations

See [docs/SECURITY_DEPLOYMENT.md](SECURITY_DEPLOYMENT.md) for production requirements:
- Bind FastAPI behind an internal network/reverse proxy (never directly internet-exposed).
- Set `APP_ORIGIN` in Next.js production builds (`next start`).
- Configure `TRUSTED_PROXY_IPS` only for exact reverse-proxy hops.
- Replace student-code identification with verified student auth (SSO/OTP) and use reverse-proxy/Redis rate limiting before real hostel rollout.
