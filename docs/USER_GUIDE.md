# MessIQ User Guide

This guide explains how to use all three MessIQ independent interfaces: the **Administrator Control Desk** (`http://localhost:3000`), the **Mess Operations Dashboard** (`http://localhost:3001`), and the **Student Feedback Interface** (`http://localhost:3002`), along with **Analytics & Smart Recommendations**.

---

## 1. Administrator Panel (`http://localhost:3000`)

Access the Administrator Control Desk by opening `http://localhost:3000`. If unauthenticated, it routes directly to `/admin/login`.
- **Demo Credentials:** `admin@messiq.example.test` / `AdminDemo!2026` (Use the one-click **Autofill** button on the login card).
- Only users with `role = "admin"` are permitted; mess staff credentials are explicitly rejected.

- **Overview (`/admin`):** Displays key operational metrics (canonical attendance, production/waste summaries, feedback rating, procurement totals, and 7-day attendance trends).
- **Student Management (`/admin/students`):**
  - Search by student name, code, or email; filter by academic year, department, or active status.
  - Add new students, edit existing profiles, or activate/deactivate accounts without deleting historical records.
- **Staff Management (`/admin/staff`):**
  - View and filter staff/admin accounts (`admin`, `mess_staff`).
  - Create `mess_staff` accounts, edit names/emails, and toggle active status or role (self-protection prevents deactivating or demoting your own admin account).
- **Menu Catalogue (`/admin/menu`):**
  - Create, edit, search, and activate/deactivate dishes (`menu_items`) with category and description.
- **Meal Sessions & Menus (`/admin/meals`):**
  - Create or update meal sessions (`breakfast`, `lunch`, `dinner`) for specific dates and time windows.
  - Assign active dishes to a session or remove dishes that have no linked production, feedback, or recommendation history.
- **Analytics & Smart Recommendations (`/admin/analytics`):**
  - Explore attendance, waste, feedback, procurement, and Phase 03G preparation recommendations across `Today`, `Last 7 Days`, `Last 30 Days`, or custom date ranges.

---

## 2. Mess Management Dashboard (`http://localhost:3001`)

Access the Mess Kitchen Desk by opening `http://localhost:3001`. If unauthenticated, it routes directly to `/mess/login`.
- **Demo Credentials:** `staff1@messiq.example.test` / `StaffDemo!2026` (Use the one-click **Autofill** button on the login card).
- Permitted roles: `mess_staff` and `admin`. Cannot access administrative master data routes on port 3000.

- **Overview (`/mess`):** Daily operational summary for kitchen staff.
- **Meal Sessions (`/mess/meals`):** Read-only view of scheduled meal sessions and assigned dishes.
- **Attendance & Reconciliation (`/mess/attendance`):**
  - Import/process RFID swipe batches (`POST /api/v1/attendance/swipes/import`) and inspect overall and per-session swipe reconciliation (`accepted`, `duplicate`, `failed`, `unmapped`).
  - Record manual attendance using the search-backed active student selector (searches across all students by code or name).
  - Correct attendance status (`verified`, `pending`, `revoked`) with a mandatory audit reason.
- **Food Production & Leftovers (`/mess/production`):**
  - Log `prepared_quantity`, `leftover_quantity`, and `unit` (`kg`, `liters`, or `portions`) for scheduled dishes (`leftover <= prepared`).
  - Edit existing production logs; estimated consumption is computed as `prepared - leftover`.
- **Student Feedback (`/mess/feedback`):**
  - View dish-wise and meal-wise rating summaries and paginated student feedback records (without student PII such as email, phone, or RFID UID).
- **Procurement (`/mess/procurement`):**
  - Log and edit ingredient purchases (`ingredient_name`, `quantity`, `unit`, `supplier`, `purchase_date`, optional `total_cost`, optional `notes`).
- **Preparation Recommendations (`/mess/recommendations`):**
  - Select a meal session and buffer percentage (default `10%`) to generate explainable quantity suggestions from historical attendance and consumption.
- **Analytics & Insights (`/mess/analytics`):**
  - Full operational analytics dashboard scoped to mess operations permissions.

---

## 3. Student Feedback Interface (`http://localhost:3002`)

Publicly accessible by opening `http://localhost:3002` directly (mobile-first layout):

1. **Enter Student Code:** Enter your `student_code` (e.g., click the demo button **SYN0001 (Isaac Bakshi)** or **SYN0002**) and click **Find My Meals**. The system verifies active status and non-revoked attendance within the recent 48-hour feedback window (up to 5 sessions).
2. **Select Eligible Meal Session:** Choose one of your attended sessions to view its scheduled dishes.
3. **Rate & Comment:** Select a required 1–5 star rating (`1 = Poor` to `5 = Excellent`) and an optional comment (max 1,000 characters), then submit per dish. Duplicate submissions for the same dish in the same session are rejected (`409 Conflict`).

> **Note:** Student-code lookup is a lightweight convenience check for academic demonstration and is not strong identity authentication.

---

## 4. Analytics & Smart Recommendations (`/admin/analytics`, `/mess/analytics`)

- **Date Presets:** Switch between `Today`, `Last 7 Days`, `Last 30 Days`, or a custom `From`–`To` range (`Asia/Kolkata`).
- **Unit Separation:** Waste and production metrics strictly separate `kg`, `liters`, and `portions` so incompatible units are never summed together.
- **Coverage Labels:** Trend charts display whether all matching records (`Complete`) or a bounded sample (`Sampled: M of N`) were loaded, while KPI and summary totals always reflect complete backend SQL aggregates.
- **Advisory Recommendations:** Suggestions are strictly advisory and never overwrite production or procurement records.
