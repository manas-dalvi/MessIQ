# MessIQ — 8–10 Minute Demonstration Script

Use this sequence for a smooth live evaluation of MessIQ using the seeded synthetic PostgreSQL dataset (`200` students, `90` meal sessions, `11,927` canonical attendance records, `718` production logs, `8,048` feedback entries).

---

### 1. Project Introduction (1 min)
- Highlight the three independently launchable portals:
  - **Administrator Control Desk** (`http://localhost:3000`)
  - **Mess Kitchen Desk** (`http://localhost:3001`)
  - **Student Meal Feedback** (`http://localhost:3002`)
- Explain the core problem: hostel messes lack accurate attendance-linked preparation planning and dish-level waste visibility.
- Point out that opening each port lands directly on its dedicated experience—never a generic portal selector.

### 2. Admin Login & Master Data Management (1.5 min)
- Open `http://localhost:3000` (lands on Administrator Sign In).
- Click the one-click **Autofill** button (`admin@messiq.example.test` / `AdminDemo!2026`) and sign in.
- Show `/admin` overview metrics.
- Open `/admin/students` — demonstrate search/filtering and student status controls without deleting historical records.
- Open `/admin/staff` — show `admin` vs `mess_staff` role management and self-protection guards.

### 3. Menu & Meal Session Scheduling (1 min)
- Open `/admin/menu` — show active dishes and categories.
- Open `/admin/meals` — show scheduled sessions (`breakfast`, `lunch`, `dinner`) and assigned dishes, noting that dishes with historical production/feedback cannot be removed (`409` integrity protection).

### 4. Mess Staff Login & RBAC Separation (1 min)
- Open `http://localhost:3001` in a browser window (lands directly on Mess Staff Sign In).
- Click the **Autofill** button (`staff1@messiq.example.test` / `StaffDemo!2026`) and sign in.
- Point out that `mess_staff` cannot access `/admin/*` on port 3000 or `/api/v1/staff` (`403`/`404` enforced server-side).
- Notice cookie isolation: `messiq_admin_token` (port 3000) and `messiq_mess_token` (port 3001) operate independently.

### 5. Attendance & RFID Swipe Reconciliation (1.5 min)
- Open `/mess/attendance`.
- Show **Per-Session RFID Swipe Reconciliation** (`accepted`, `duplicate`, `failed`, `unmapped` swipes vs. canonical attendance).
- Open **Add Manual Attendance** — demonstrate the search-backed active student selector (finds students beyond index 100 by code or name).
- Show status correction (`verified`/`pending`/`revoked`) requiring an audit reason.

### 6. Food Production & Waste Tracking (1 min)
- Open `/mess/production`.
- Show `prepared_quantity`, `leftover_quantity`, `estimated_consumed_quantity`, and `waste_percentage` separated strictly by `kg`, `liters`, and `portions`.

### 7. Student Feedback Portal (1 min)
- Open `http://localhost:3002` directly (lands on Student Meal Feedback; demonstrate responsive mobile viewport if possible).
- Click the demo button **SYN0001 (Isaac Bakshi)** to populate the student code, then click **Find My Meals**.
- Show the 48-hour / max-5-session eligibility filter, rate a dish (1–5 stars), and note duplicate (`409`) and rate-limit (`429`) protections plus the documented student-code authentication limitation.

### 8. Analytics & Smart Recommendations (1.5 min)
- Open `/admin/analytics` or `/mess/analytics`.
- Toggle `Last 7 Days` / `Last 30 Days` and switch waste units (`kg`, `liters`, `portions`).
- Show **Evidence-Backed Operational Insights** (high-leftover dishes, low-rated dishes, low-attendance sessions).
- In **Smart Preparation Recommendations**, select a meal session, set a `10%` buffer, and click **Generate** — show `recommended_quantity`, `historical_basis`, and `Insufficient history` handling.

### 9. Key Results & Limitations (0.5 min)
- Summarize: complete auditability, zero unit mixing, strict `HttpOnly` cookie + CSRF + RBAC boundaries, and transparent limitations (student-code identification is for controlled academic demo only; real deployment requires SSO/OTP and reverse-proxy rate limiting).
