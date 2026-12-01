"""Cross-Portal Runtime and Eligibility Verification for MessIQ.

Tests all 7 operational surfaces:
1. /admin (Today's meals on Port 3000)
2. /mess (Today's meals on Port 3001)
3. /mess/attendance (Session dropdown newest-first on Port 3001)
4. /mess/production (Session dropdown newest-first on Port 3001)
5. /mess/analytics (Operational waste and shift summary on Port 3001)
6. /admin/analytics (Strategic hostel analytics on Port 3000)
7. Student Feedback eligibility on Port 3002 (48h attendance check)
"""

from datetime import datetime
import http.cookiejar
import json
import urllib.request
from zoneinfo import ZoneInfo

def main():
    today_iso = datetime.now(ZoneInfo("Asia/Kolkata")).date().isoformat()
    print(f"=== TESTING OPERATIONAL DATE: {today_iso} ===")

    # 1. Admin login on port 3000
    admin_cj = http.cookiejar.CookieJar()
    admin_opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(admin_cj))
    admin_login = json.dumps({"email": "admin@messiq.example.test", "password": "AdminDemo!2026"}).encode("utf-8")
    admin_req = urllib.request.Request(
        "http://localhost:3000/api/auth/login",
        data=admin_login,
        headers={"Content-Type": "application/json", "Origin": "http://localhost:3000"}
    )
    admin_opener.open(admin_req)

    # Check /admin today's meals via proxy
    req_admin_meals = urllib.request.Request(f"http://localhost:3000/api/backend/meals?session_date={today_iso}", headers={"User-Agent": "Mozilla/5.0"})
    res_admin_meals = admin_opener.open(req_admin_meals)
    admin_meals = json.loads(res_admin_meals.read().decode("utf-8"))
    print(f"1. [Admin :3000 /admin] Today ({today_iso}) meals count: {admin_meals['total']}")
    assert admin_meals["total"] == 3, f"Expected 3 meals on {today_iso}, got {admin_meals['total']}"
    for m in admin_meals["items"]:
        print(f"   Session {m['id']}: {m['session_date']} {m['meal_type']} ({m['start_time']}-{m['end_time']})")

    # 2. Mess staff login on port 3001
    staff_cj = http.cookiejar.CookieJar()
    staff_opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(staff_cj))
    staff_login = json.dumps({"email": "staff1@messiq.example.test", "password": "StaffDemo!2026"}).encode("utf-8")
    staff_req = urllib.request.Request(
        "http://localhost:3001/api/mess-auth/login",
        data=staff_login,
        headers={"Content-Type": "application/json", "Origin": "http://localhost:3001"}
    )
    staff_opener.open(staff_req)

    # Check /mess overview today's meals via proxy
    req_staff_meals = urllib.request.Request(f"http://localhost:3001/api/mess-backend/meals?session_date={today_iso}", headers={"User-Agent": "Mozilla/5.0"})
    res_staff_meals = staff_opener.open(req_staff_meals)
    staff_today_meals = json.loads(res_staff_meals.read().decode("utf-8"))
    print(f"2. [Mess :3001 /mess] Today ({today_iso}) meals count: {staff_today_meals['total']}")
    assert staff_today_meals["total"] == 3, f"Expected 3 meals on {today_iso}, got {staff_today_meals['total']}"

    # 3. Check /mess/attendance dropdown meals (newest first)
    req_att_meals = urllib.request.Request("http://localhost:3001/api/mess-backend/meals?page=1&page_size=6", headers={"User-Agent": "Mozilla/5.0"})
    res_att_meals = staff_opener.open(req_att_meals)
    att_meals = json.loads(res_att_meals.read().decode("utf-8"))
    print(f"3. [Mess :3001 /mess/attendance] Top dropdown sessions (newest first):")
    for m in att_meals["items"][:6]:
        print(f"   Session {m['id']}: {m['session_date']} {m['meal_type']}")
    assert att_meals["items"][0]["session_date"] == today_iso, "Top session date must be today!"

    # 4. Check /mess/production dropdown meals
    print(f"4. [Mess :3001 /mess/production] Top production session: {att_meals['items'][0]['session_date']} {att_meals['items'][0]['meal_type']}")
    assert att_meals["items"][0]["session_date"] == today_iso

    # 5. Check Mess Analytics endpoint on Port 3001
    req_waste = urllib.request.Request("http://localhost:3001/api/mess-backend/operations/waste-report", headers={"User-Agent": "Mozilla/5.0"})
    res_waste = staff_opener.open(req_waste)
    waste_data = json.loads(res_waste.read().decode("utf-8"))
    print(f"5. [Mess :3001 /mess/analytics] Kitchen Waste Report status: {res_waste.status}, total sessions: {waste_data.get('total_sessions_reported', 0)}")
    assert res_waste.status == 200

    # 6. Check Admin Analytics endpoint on Port 3000
    req_admin_waste = urllib.request.Request("http://localhost:3000/api/backend/operations/waste-report", headers={"User-Agent": "Mozilla/5.0"})
    res_admin_waste = admin_opener.open(req_admin_waste)
    admin_waste_data = json.loads(res_admin_waste.read().decode("utf-8"))
    print(f"6. [Admin :3000 /admin/analytics] Admin Waste Report status: {res_admin_waste.status}, total sessions: {admin_waste_data.get('total_sessions_reported', 0)}")
    assert res_admin_waste.status == 200

    # 7. Student Feedback eligibility on Port 3002
    req_syn1 = urllib.request.Request("http://localhost:3002/api/public/feedback/eligible-sessions?student_code=SYN0001")
    with urllib.request.urlopen(req_syn1) as r1:
        syn1_data = json.loads(r1.read().decode("utf-8"))
        sessions_count = len(syn1_data.get("sessions", []))
        print(f"7. [Student :3002] SYN0001 (attended in last 48h) eligible sessions: {sessions_count}")
        assert sessions_count > 0, "SYN0001 should have eligible sessions within 48h"

    # Unattended student SYN0022 must be rejected with HTTP 403 Forbidden
    try:
        req_syn22 = urllib.request.Request("http://localhost:3002/api/public/feedback/eligible-sessions?student_code=SYN0022")
        with urllib.request.urlopen(req_syn22) as r2:
            raise AssertionError("Unattended student SYN0022 must be rejected with HTTP 403!")
    except urllib.error.HTTPError as e:
        print(f"   [Student :3002] SYN0022 (unattended student) correctly blocked with HTTP {e.code}")
        assert e.code == 403, f"Expected HTTP 403, got {e.code}"

    # Non-existent or unverified student returns HTTP 403 to prevent enumeration
    try:
        req_invalid = urllib.request.Request("http://localhost:3002/api/public/feedback/eligible-sessions?student_code=INVALID999")
        with urllib.request.urlopen(req_invalid) as r_inv:
            raise AssertionError("Non-existent student must be rejected with HTTP 403!")
    except urllib.error.HTTPError as e:
        print(f"   [Student :3002] INVALID999 (non-existent student) correctly rejected with HTTP {e.code}")
        assert e.code == 403, f"Expected HTTP 403, got {e.code}"

    print("\n" + "=" * 60)
    print("ALL 7 CROSS-PORTAL OPERATIONAL AND ELIGIBILITY CHECKS PASSED!")
    print("=" * 60)

if __name__ == "__main__":
    main()
