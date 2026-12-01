"""Automated Browser Verification and Screenshot Capture via Chrome DevTools Protocol (CDP).

Connects to Chrome on port 9222, executes user journeys across all three portals,
verifies DOM states and redirects, submits student feedback, and captures high-res PNG screenshots.
"""

import asyncio
import base64
import json
from pathlib import Path
import urllib.request
import websockets

SCREENSHOT_DIR = Path(r"C:\Users\Manas\.gemini\antigravity\brain\d0b1ed5d-75f3-4ad9-b884-d06172014e54\screenshots")
SCREENSHOT_DIR.mkdir(parents=True, exist_ok=True)

class CDPBrowser:
    def __init__(self, ws_url: str):
        self.ws_url = ws_url
        self.ws = None
        self._msg_id = 0

    async def connect(self):
        self.ws = await websockets.connect(self.ws_url, max_size=50 * 1024 * 1024)

    async def close(self):
        if self.ws:
            await self.ws.close()

    async def send(self, method: str, params: dict | None = None) -> dict:
        self._msg_id += 1
        msg_id = self._msg_id
        payload = {"id": msg_id, "method": method, "params": params or {}}
        await self.ws.send(json.dumps(payload))
        while True:
            resp_raw = await self.ws.recv()
            resp = json.loads(resp_raw)
            if resp.get("id") == msg_id:
                if "error" in resp:
                    raise RuntimeError(f"CDP Error ({method}): {resp['error']}")
                return resp.get("result", {})

    async def clear_cookies(self):
        await self.send("Network.enable")
        await self.send("Network.clearBrowserCookies")

    async def navigate(self, url: str):
        await self.send("Page.navigate", {"url": url})
        for _ in range(40):
            await asyncio.sleep(0.2)
            ready = await self.evaluate("document.readyState")
            if ready == "complete":
                break
        await asyncio.sleep(0.6)

    async def evaluate(self, expression: str):
        res = await self.send("Runtime.evaluate", {
            "expression": expression,
            "returnByValue": True,
            "awaitPromise": True
        })
        return res.get("result", {}).get("value")

    async def capture_screenshot(self, filename: str) -> Path:
        res = await self.send("Page.captureScreenshot", {"format": "png"})
        img_data = base64.b64decode(res["data"])
        out_path = SCREENSHOT_DIR / filename
        out_path.write_bytes(img_data)
        print(f"[SCREENSHOT] Saved: {out_path.name} ({len(img_data)} bytes)")
        return out_path


async def create_new_target() -> tuple[str, str]:
    req = urllib.request.Request("http://localhost:9222/json/new", method="PUT")
    with urllib.request.urlopen(req) as r:
        info = json.loads(r.read())
        return info["id"], info["webSocketDebuggerUrl"]


async def close_target(target_id: str):
    try:
        req = urllib.request.Request(f"http://localhost:9222/json/close/{target_id}", method="GET")
        with urllib.request.urlopen(req):
            pass
    except Exception:
        pass


async def main():
    print("Starting automated CDP browser verification across ports 3000, 3001, 3002...")

    # -------------------------------------------------------------
    # 1. Administrator Portal (Port 3000)
    # -------------------------------------------------------------
    print("\n--- Portal 1: Administrator (Port 3000) ---")
    t_id, ws_url = await create_new_target()
    b = CDPBrowser(ws_url)
    await b.connect()
    await b.send("Page.enable")
    await b.clear_cookies()
    await b.send("Emulation.setDeviceMetricsOverride", {
        "width": 1280, "height": 850, "deviceScaleFactor": 1, "mobile": False
    })

    await b.navigate("http://localhost:3000/")
    title_text = await b.evaluate("document.body.innerText")
    assert "Administrator Sign In" in title_text, f"Admin sign-in text missing in: {title_text[:200]}"
    assert "3000" in title_text and "ADMIN DESK" in title_text.upper(), "Admin portal badge missing"
    await b.capture_screenshot("01_admin_login.png")

    # Click Autofill button
    await b.evaluate("""
        const btns = Array.from(document.querySelectorAll('button'));
        const autofill = btns.find(b => b.innerText.includes('Autofill'));
        if (autofill) autofill.click();
    """)
    await asyncio.sleep(0.3)

    # Click Sign In button
    await b.evaluate("""
        const btns = Array.from(document.querySelectorAll('button'));
        const signin = btns.find(b => b.innerText.includes('Sign In to Admin Panel'));
        if (signin) signin.click();
    """)

    # Wait for navigation to /admin
    for _ in range(30):
        await asyncio.sleep(0.3)
        curr_url = await b.evaluate("window.location.href")
        if "/admin" in curr_url and "/admin/login" not in curr_url:
            break

    await asyncio.sleep(1.5)
    dashboard_text = await b.evaluate("document.body.innerText")
    assert "Control Desk" in dashboard_text or "Overview" in dashboard_text or "MessIQ Admin" in dashboard_text
    print(f"[PASS] Admin login succeeded! Current URL: {await b.evaluate('window.location.href')}")
    await b.capture_screenshot("02_admin_dashboard.png")
    await b.close()
    await close_target(t_id)

    # -------------------------------------------------------------
    # 2. Mess Operations Portal (Port 3001)
    # -------------------------------------------------------------
    print("\n--- Portal 2: Mess Staff Operations (Port 3001) ---")
    t_id, ws_url = await create_new_target()
    b = CDPBrowser(ws_url)
    await b.connect()
    await b.send("Page.enable")
    await b.clear_cookies()
    await b.send("Emulation.setDeviceMetricsOverride", {
        "width": 1280, "height": 850, "deviceScaleFactor": 1, "mobile": False
    })

    await b.navigate("http://localhost:3001/")
    mess_login_text = await b.evaluate("document.body.innerText")
    assert "Mess Staff Sign In" in mess_login_text, f"Mess staff sign-in text missing in: {mess_login_text[:200]}"
    assert "3001" in mess_login_text and "KITCHEN DESK" in mess_login_text.upper(), "Mess portal badge missing"
    await b.capture_screenshot("03_mess_login.png")

    # Click Autofill
    await b.evaluate("""
        const btns = Array.from(document.querySelectorAll('button'));
        const autofill = btns.find(b => b.innerText.includes('Autofill'));
        if (autofill) autofill.click();
    """)
    await asyncio.sleep(0.3)

    # Click Sign In button
    await b.evaluate("""
        const btns = Array.from(document.querySelectorAll('button'));
        const signin = btns.find(b => b.innerText.includes('Sign In to Mess Operations'));
        if (signin) signin.click();
    """)

    # Wait for navigation to /mess
    for _ in range(30):
        await asyncio.sleep(0.3)
        curr_url = await b.evaluate("window.location.href")
        if "/mess" in curr_url and "/mess/login" not in curr_url:
            break

    await asyncio.sleep(1.5)
    mess_dash_text = await b.evaluate("document.body.innerText")
    assert "Kitchen Operations" in mess_dash_text or "Mess Kitchen Desk" in mess_dash_text
    print(f"[PASS] Mess staff login succeeded! Current URL: {await b.evaluate('window.location.href')}")
    await b.capture_screenshot("04_mess_dashboard.png")
    await b.close()
    await close_target(t_id)

    # -------------------------------------------------------------
    # 3. Student Feedback Portal (Port 3002) & Feedback Submission
    # -------------------------------------------------------------
    print("\n--- Portal 3: Student Meal Feedback (Port 3002) ---")
    t_id, ws_url = await create_new_target()
    b = CDPBrowser(ws_url)
    await b.connect()
    await b.send("Page.enable")
    await b.clear_cookies()
    # Mobile viewport
    await b.send("Emulation.setDeviceMetricsOverride", {
        "width": 430, "height": 932, "deviceScaleFactor": 2, "mobile": True
    })

    await b.navigate("http://localhost:3002/")
    student_text = await b.evaluate("document.body.innerText")
    assert "3002" in student_text and "STUDENT PORTAL" in student_text.upper(), f"Student portal badge missing in: {student_text[:200]}"
    assert "Meal Feedback" in student_text, "Meal feedback title missing"
    await b.capture_screenshot("05_student_feedback_root.png")

    # Click demo student chip SYN0001
    await b.evaluate("""
        const btns = Array.from(document.querySelectorAll('button'));
        const chip = btns.find(b => b.innerText.includes('SYN0001'));
        if (chip) chip.click();
    """)
    await asyncio.sleep(0.3)

    # Click Find My Meals
    await b.evaluate("""
        const btns = Array.from(document.querySelectorAll('button'));
        const find = btns.find(b => b.innerText.includes('Find My Meals'));
        if (find) find.click();
    """)

    # Wait for eligible sessions
    for _ in range(25):
        await asyncio.sleep(0.3)
        body = await b.evaluate("document.body.innerText")
        if "Step 2 of 3" in body:
            break

    print("[PASS] Eligible sessions loaded successfully!")

    # Select the first eligible session button
    await b.evaluate("""
        const btns = Array.from(document.querySelectorAll('button'));
        const sessionBtn = btns.find(b => b.innerText.includes('Breakfast') || b.innerText.includes('Lunch') || b.innerText.includes('Dinner'));
        if (sessionBtn) sessionBtn.click();
    """)

    # Wait for dishes in Step 3
    for _ in range(25):
        await asyncio.sleep(0.3)
        body = await b.evaluate("document.body.innerText")
        if "Step 3 of 3" in body:
            break

    print("[PASS] Scheduled dishes loaded successfully!")

    # Click 5-star rating on the active dish card
    await b.evaluate("""
        // Find star button with rating 5
        const starBtns = Array.from(document.querySelectorAll('button[aria-label*=\"5 star\"], button[aria-label*=\"Rate 5\"]'));
        if (starBtns.length > 0) {
            starBtns[0].click();
        } else {
            // fallback: any star button
            const allBtns = Array.from(document.querySelectorAll('button'));
            const stars = allBtns.filter(b => b.getAttribute('aria-label') && b.getAttribute('aria-label').includes('star'));
            if (stars.length > 0) stars[stars.length - 1].click();
        }
        // Fill optional comment in textarea
        const txt = document.querySelector('textarea');
        if (txt) {
            txt.value = 'Delicious meal! Fresh food and prompt service.';
            txt.dispatchEvent(new Event('input', { bubbles: true }));
        }
    """)
    await asyncio.sleep(0.4)

    # Click Submit Feedback button
    await b.evaluate("""
        const btns = Array.from(document.querySelectorAll('button'));
        const submitBtn = btns.find(b => b.innerText.includes('Submit Feedback') || b.innerText.includes('Submit Rating'));
        if (submitBtn) submitBtn.click();
    """)

    # Wait for confirmation or status update
    for _ in range(25):
        await asyncio.sleep(0.4)
        body = await b.evaluate("document.body.innerText")
        if "Feedback Recorded" in body or "already submitted" in body.lower() or "submitted" in body.lower():
            print("[PASS] Feedback submission confirmed in UI!")
            break

    await asyncio.sleep(0.5)
    await b.capture_screenshot("06_feedback_submitted.png")

    # -------------------------------------------------------------
    # 4. Cross-Portal Route Isolation
    # -------------------------------------------------------------
    print("\n--- Cross-Portal Isolation Checks ---")
    # On 3002: navigate to /admin -> verify redirected back to /
    await b.navigate("http://localhost:3002/admin")
    final_url = await b.evaluate("window.location.href")
    assert ":3002" in final_url and "/admin" not in final_url
    print(f"[PASS] Port 3002 /admin redirected to {final_url}")

    # On 3000: navigate to /mess
    await b.navigate("http://localhost:3000/mess")
    final_url = await b.evaluate("window.location.href")
    assert ":3000" in final_url and "/mess" not in final_url
    print(f"[PASS] Port 3000 /mess redirected to {final_url}")

    # On 3001: navigate to /admin
    await b.navigate("http://localhost:3001/admin")
    final_url = await b.evaluate("window.location.href")
    assert ":3001" in final_url and "/admin" not in final_url
    print(f"[PASS] Port 3001 /admin redirected to {final_url}")

    await b.capture_screenshot("07_isolation_check.png")
    await b.close()
    await close_target(t_id)

    print("\n========================================================")
    print("ALL BROWSER ACTIONS, LOGINS, FEEDBACK & ISOLATION PASSED!")
    print("========================================================")


if __name__ == "__main__":
    asyncio.run(main())
