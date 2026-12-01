# MessIQ — Hostel Mess Management, Meal Attendance & Food Intelligence System

MessIQ is an integrated hostel mess operations platform that replaces manual meal registers and ad-hoc kitchen guesswork with RFID-reconciled meal attendance, dish-level food production and waste tracking, eligible student feedback, and explainable preparation recommendations.

---

## Problem Statement & Objectives

Hostel messes routinely suffer from inaccurate headcounts, unmeasured plate/kitchen leftovers, and disconnect between student food preferences and kitchen preparation. MessIQ solves this by:

1. **Separating administration from daily kitchen operations** through role-based interfaces (`/admin/*` and `/mess/*`).
2. **Reconciling RFID swipes into canonical attendance** (`verified`, `pending`, `revoked`) with full audit trails (`attendance_adjustments`) and duplicate/failed swipe tracking.
3. **Tracking dish-wise production and leftovers** with strict unit separation (`kg`, `liters`, `portions`) and estimated consumption (`prepared - leftover`).
4. **Collecting eligible student feedback** via a mobile-first `/feedback` portal restricted to active students with recorded attendance.
5. **Delivering consolidated analytics & explainable preparation recommendations** based on historical attendance and consumption.

---

## Key Features

- **Administrator Panel (`/admin/*`):**
  - Dashboard overview (`/admin`), Student directory & RFID status (`/admin/students`), Staff management (`/admin/staff`), Menu catalogue (`/admin/menu`), Meal session & dish scheduling (`/admin/meals`), and Analytics & Smart Recommendations (`/admin/analytics`).
- **Mess Operations Dashboard (`/mess/*`):**
  - Kitchen overview (`/mess`), Daily meal sessions (`/mess/meals`), RFID swipe import, reconciliation, manual attendance & corrections (`/mess/attendance`), Production & leftover logging (`/mess/production`), Student feedback review (`/mess/feedback`), Ingredient procurement (`/mess/procurement`), Preparation recommendations (`/mess/recommendations`), and Analytics (`/mess/analytics`).
- **Student Feedback Interface (`/feedback`):**
  - Mobile-first 3-step flow: Student-code eligibility lookup (recent 48h window, max 5 sessions), session selection, and 1–5 star dish ratings with optional comments (`<= 1000` chars).

---

## Three Independent Running Portals

MessIQ runs as three independently launchable web portals sharing a single FastAPI backend (`http://localhost:8000`) and PostgreSQL database:

| Portal | URL | Purpose & Target Users | Route Scope | Authentication |
|---|---|---|---|---|
| **Administrator Control Desk** | `http://localhost:3000` | Hostel administration, student directory, staff management, menu catalogue, meal scheduling, analytics | `/admin/*` | `admin` role (`messiq_admin_token`) |
| **Mess Kitchen Desk** | `http://localhost:3001` | Kitchen staff operations: RFID swipe reconciliation, manual attendance, food production, leftovers, procurement, preparation recommendations | `/mess/*` | `mess_staff` / `admin` (`messiq_mess_token`) |
| **Student Meal Feedback** | `http://localhost:3002` | Mobile-first student portal for looking up attended meals and rating scheduled dishes | `/` (serves feedback) | Public flow via `student_code` |

Opening each port navigates directly to its dedicated experience—never a generic portal selector. Route protection and middleware block cross-portal URL traversal.

---

## Architecture Overview & Technology Stack

- **Frontend:** Next.js 16 (App Router), TypeScript, Tailwind CSS (`frontend/`)
- **Multi-Portal Architecture:** Middleware-driven port and route isolation for Port 3000 (Admin), Port 3001 (Mess Staff), and Port 3002 (Student Feedback).
- **Backend-for-Frontend (BFF):** Next.js Route Handlers (`/api/auth/*`, `/api/backend/*`, `/api/mess-auth/*`, `/api/mess-backend/*`, `/api/public/feedback/*`) storing JWTs strictly in `HttpOnly` cookies (`messiq_admin_token`, `messiq_mess_token`) with `Origin`/`Referer` CSRF validation.
- **Backend API:** Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2 (sync), Argon2id password hashing, PyJWT (`backend/`)
- **Database & Migrations:** PostgreSQL 16 + Alembic (`4d7c16c8da77`)

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full architecture, data model, and request flow.

---

## Folder Structure

```text
D:\MessIQ\
├── backend/
│   ├── alembic/                 # Alembic migration scripts (head: 4d7c16c8da77)
│   ├── app/
│   │   ├── api/v1/              # FastAPI routers (auth, students, staff, menu, meals, attendance, operations, feedback, recommendations)
│   │   ├── core/                # Security (Argon2id/JWT) and rate limiting
│   │   ├── models/              # SQLAlchemy ORM models (12 tables)
│   │   ├── schemas/             # Pydantic request/response schemas
│   │   ├── services/            # Recommendation engine
│   │   ├── config.py            # Environment settings
│   │   └── main.py              # FastAPI app entrypoint
│   ├── scripts/seed_database.py # Idempotent synthetic dataset seeder
│   ├── tests/                   # Pytest suite (75 rollback-isolated tests)
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── admin/           # Admin Panel pages
│   │   │   ├── mess/            # Mess Operations Dashboard pages
│   │   │   ├── feedback/        # Public Student Feedback page
│   │   │   └── api/             # Next.js BFF auth & proxy routes
│   │   ├── components/          # AdminShell, MessShell, AuthContexts, AnalyticsDashboard
│   │   └── lib/                 # API clients, types, security helpers, unit tests
│   └── .env.example
├── docs/
│   ├── ARCHITECTURE.md
│   ├── USER_GUIDE.md
│   ├── DEMO_SCRIPT.md
│   └── SECURITY_DEPLOYMENT.md
├── .gitignore
└── README.md
```

---

## Database Overview

PostgreSQL 16 (`messiq_db`) contains 12 relational tables managed by Alembic (`4d7c16c8da77`):
- **Users & Identity:** `admin_users`, `students`
- **Meals & Menu:** `menu_items`, `meal_sessions`, `session_menu_items`
- **Attendance:** `swipe_events`, `attendance_records`, `attendance_adjustments`
- **Operations & Intelligence:** `food_production`, `procurement_records`, `feedback`, `preparation_recommendations`

---

## Installation & Environment Setup

### 1. Backend Environment
```powershell
cd D:\MessIQ\backend
Copy-Item .env.example .env
```
Edit `backend\.env` with your local `DATABASE_URL` and a strong random `SECRET_KEY`. Never commit `.env`.

Apply database migrations (and optionally seed synthetic demo data on a fresh database):
```powershell
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\python.exe scripts\seed_database.py
```

### 2. Frontend Environment
```powershell
cd D:\MessIQ\frontend
Copy-Item .env.example .env.local
npm install
```
Note: When running `npm run start` (`NODE_ENV=production`), `APP_ORIGIN` (e.g., `http://localhost:3000` or `http://127.0.0.1:3000`) **must** be set so `validateCsrfOrigin` accepts same-origin mutations.

---

## Running the Application

### Start Backend (FastAPI)
```powershell
cd D:\MessIQ\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
Verify liveness at `http://127.0.0.1:8000/health` and Swagger docs at `http://127.0.0.1:8000/docs`.

### 2. Start the Three Independent Portals (Next.js)

Each portal runs on its own dedicated port with automatic route protection and landing redirection:

#### Portal 1: Administrator Control Desk (`http://localhost:3000`)
```powershell
cd D:\MessIQ\frontend
npm run start:admin    # Production mode on Port 3000
# or for dev mode: npm run dev:admin
```
Directly opens the Administrator Sign In / Control Desk (`/admin`).

#### Portal 2: Mess Kitchen Desk (`http://localhost:3001`)
```powershell
cd D:\MessIQ\frontend
npm run start:mess     # Production mode on Port 3001
# or for dev mode: npm run dev:mess
```
Directly opens the Mess Staff Sign In / Operations Desk (`/mess`).

#### Portal 3: Student Meal Feedback (`http://localhost:3002`)
```powershell
cd D:\MessIQ\frontend
npm run start:student  # Production mode on Port 3002
# or for dev mode: npm run dev:student
```
Directly opens the mobile-first Student Meal Feedback interface at the root URL (`http://localhost:3002/`).

---

## Test & Verification Commands

### Backend (`D:\MessIQ\backend`)
```powershell
.\.venv\Scripts\python.exe -m pytest -v
```
Verified status: **75 passed**.

### Frontend (`D:\MessIQ\frontend`)
```powershell
npm test
npx tsc --noEmit
npm run lint
npm run build
```
Verified status: **70 unit tests passed**, TypeScript check passed, ESLint passed, and Next.js production build passed.

---

## Local Development Demo Credentials

For evaluation and demonstration, MessIQ provides deterministic demo accounts with pre-configured Argon2id credentials.

### Demo Accounts Table

| Portal | Port | Role | Email | Password | Autofill Available |
|---|---|---|---|---|---|
| **Administrator Desk** | `http://localhost:3000` | `admin` | `admin@messiq.example.test` | `AdminDemo!2026` | Yes (One-click "Autofill" button) |
| **Mess Kitchen Desk** | `http://localhost:3001` | `mess_staff` | `staff1@messiq.example.test` | `StaffDemo!2026` | Yes (One-click "Autofill" button) |
| **Student Feedback** | `http://localhost:3002` | `student` | Student Code: `SYN0001` | N/A (Public flow) | Yes (One-click "SYN0001" button) |

Additional mess staff accounts (`staff2@messiq.example.test` through `staff4@messiq.example.test`) and 200 synthetic students (`SYN0001`–`SYN0200`) exist in the database.

### Demo Credential Reset Script
If passwords need to be re-synchronized or verified in local development without touching any other database records or resetting PostgreSQL:
```powershell
cd D:\MessIQ\backend
.\.venv\Scripts\python.exe scripts\reset_demo_credentials.py
```
> **Safety Guard:** This script strictly verifies `APP_ENV != "production"`. It hashes passwords with Argon2id and only updates the `password_hash` column of `admin_users` for the demo accounts without altering record counts or touching transactional tables.

---

## Documentation & Security Limitations

- **User Guide:** [docs/USER_GUIDE.md](docs/USER_GUIDE.md)
- **8–10 Minute Demo Script:** [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md)
- **System Architecture:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **Deployment Security Notes:** [docs/SECURITY_DEPLOYMENT.md](docs/SECURITY_DEPLOYMENT.md)

**Key Security Limitations:**
- Public `/feedback` uses `student_code` + attendance eligibility for controlled academic demonstration only; it is **not** strong identity authentication and is unsuitable for real-world hostel deployment without SSO/OTP verification.
- In-memory rate limiting on public feedback endpoints is single-process; multi-worker production deployments require reverse-proxy or Redis rate limiting and network-isolated FastAPI behind a reverse proxy.
