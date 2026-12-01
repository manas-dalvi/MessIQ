"""End-to-End Verification for MessIQ Landing Page, Portals, Auth & Role Isolation.

Verifies:
1. Root landing page (/) serves the public MessIQ landing page without exposing Admin links.
2. Direct portal routes (/admin/login, /mess/login, /feedback) render expected portals.
3. Demo credentials authentication and HttpOnly role cookies (messiq_admin_token, messiq_mess_token).
4. Protected-route rejection (401 unauthenticated) and role/cookie isolation (403/404/401).
5. Public student feedback eligibility lookup on Port 3002.
"""

import http.cookiejar
import json
import urllib.error
import urllib.request


def _fetch_text(url: str) -> tuple[int, str]:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=8) as r:
        return r.status, r.read().decode("utf-8")


def _expect_http_error(opener: urllib.request.OpenerDirector, req: urllib.request.Request, expected_codes: tuple[int, ...]) -> int:
    try:
        with opener.open(req, timeout=8) as r:
            raise AssertionError(f"Expected HTTP error in {expected_codes}, got {r.status} for {req.full_url}")
    except urllib.error.HTTPError as e:
        assert e.code in expected_codes, f"Expected {expected_codes}, got {e.code} for {req.full_url}"
        return e.code


def verify_all() -> None:
    print("=== 1. Testing Public Landing Page & Direct Portal Routes ===")
    status, landing_body = _fetch_text("http://localhost:3000/")
    assert status == 200
    assert "Smarter Mess Management. Better Campus Dining." in landing_body
    assert "/admin/login" not in landing_body, "Landing page must not expose /admin/login"
    assert "/mess/login" in landing_body and "/feedback" in landing_body
    print("[PASS] Port 3000 (/): Public landing page verified (Mess Staff & Student Feedback only)")

    route_checks = [
        ("http://localhost:3000/admin/login", "Admin Login", "Administrator Sign In"),
        ("http://localhost:3001/mess/login", "Mess Staff Login", "Mess Staff Sign In"),
        ("http://localhost:3002/feedback", "Student Feedback", "Hostel Mess Feedback"),
    ]
    for url, label, expected_text in route_checks:
        code, body = _fetch_text(url)
        assert code == 200 and expected_text in body, f"Missing '{expected_text}' at {url}"
        print(f"[PASS] {label} ({url}): HTTP {code}, matched '{expected_text}'")

    print("\n=== 2. Testing Unauthenticated Protected-Route Rejection ===")
    anon_opener = urllib.request.build_opener()
    for protected_url in (
        "http://localhost:3000/api/backend/students",
        "http://localhost:3001/api/mess-backend/attendance/summary",
    ):
        code = _expect_http_error(anon_opener, urllib.request.Request(protected_url), (401,))
        print(f"[PASS] Unauthenticated {protected_url} rejected with HTTP {code}")

    print("\n=== 3. Testing Authentication, Cookies & Role Isolation ===")
    admin_jar = http.cookiejar.CookieJar()
    admin_opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(admin_jar))
    admin_payload = json.dumps({"email": "admin@messiq.example.test", "password": "AdminDemo!2026"}).encode("utf-8")
    admin_login_req = urllib.request.Request(
        "http://localhost:3000/api/auth/login",
        data=admin_payload,
        headers={"Content-Type": "application/json", "Origin": "http://localhost:3000"},
        method="POST",
    )
    with admin_opener.open(admin_login_req, timeout=8) as r:
        data = json.loads(r.read().decode("utf-8"))
        assert data["user"]["role"] == "admin"
        assert any(c.name == "messiq_admin_token" for c in admin_jar), "Missing messiq_admin_token cookie"
        print(f"[PASS] Admin login succeeded: {data['user']['name']} (messiq_admin_token set)")

    with admin_opener.open(urllib.request.Request("http://localhost:3000/api/backend/students?page=1&page_size=5"), timeout=8) as r:
        assert r.status == 200
        print("[PASS] Authenticated Admin access to /api/backend/students succeeded (HTTP 200)")

    staff_jar = http.cookiejar.CookieJar()
    staff_opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(staff_jar))
    staff_payload = json.dumps({"email": "staff1@messiq.example.test", "password": "StaffDemo!2026"}).encode("utf-8")
    staff_login_req = urllib.request.Request(
        "http://localhost:3001/api/mess-auth/login",
        data=staff_payload,
        headers={"Content-Type": "application/json", "Origin": "http://localhost:3001"},
        method="POST",
    )
    with staff_opener.open(staff_login_req, timeout=8) as r:
        data = json.loads(r.read().decode("utf-8"))
        assert data["user"]["role"] == "mess_staff"
        assert any(c.name == "messiq_mess_token" for c in staff_jar), "Missing messiq_mess_token cookie"
        print(f"[PASS] Staff login succeeded: {data['user']['name']} (messiq_mess_token set)")

    # RBAC Guard: Mess staff rejected on Admin login (403)
    code = _expect_http_error(
        anon_opener,
        urllib.request.Request(
            "http://localhost:3000/api/auth/login",
            data=staff_payload,
            headers={"Content-Type": "application/json", "Origin": "http://localhost:3000"},
            method="POST",
        ),
        (403,),
    )
    print(f"[PASS] RBAC guard: Mess staff rejected on Admin login with HTTP {code}")

    # Staff BFF blocks /staff prefix (404) & staff cookie cannot access Admin BFF (401)
    code_staff_prefix = _expect_http_error(
        staff_opener, urllib.request.Request("http://localhost:3001/api/mess-backend/staff"), (404,)
    )
    code_cookie_iso = _expect_http_error(
        staff_opener, urllib.request.Request("http://localhost:3000/api/backend/staff"), (401,)
    )
    print(f"[PASS] Role & cookie isolation verified (/mess-backend/staff -> HTTP {code_staff_prefix}, /backend/staff with mess cookie -> HTTP {code_cookie_iso})")

    print("\n=== 4. Testing Public Student Feedback Route on Port 3002 ===")
    code, raw = _fetch_text("http://localhost:3002/api/public/feedback/eligible-sessions?student_code=SYN0001")
    data = json.loads(raw)
    sessions = data.get("sessions", [])
    assert code == 200 and len(sessions) > 0
    print(f"[PASS] Eligible sessions returned {len(sessions)} sessions for {data.get('student_code')}")

    code_unknown = _expect_http_error(
        anon_opener,
        urllib.request.Request("http://localhost:3002/api/public/feedback/eligible-sessions?student_code=UNKNOWN99"),
        (403,),
    )
    print(f"[PASS] Unknown student code rejected with HTTP {code_unknown}")

    print("\n" + "=" * 56)
    print("ALL END-TO-END PORTAL VERIFICATION CHECKS PASSED!")
    print("=" * 56)


if __name__ == "__main__":
    verify_all()
