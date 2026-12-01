import asyncio
import base64
import json
import os
from pathlib import Path
import subprocess
import time
import urllib.request
import websockets

SCREENSHOT_DIR = Path(r"C:\Users\Manas\.gemini\antigravity\brain\d0b1ed5d-75f3-4ad9-b884-d06172014e54\screenshots")
SCREENSHOT_DIR.mkdir(parents=True, exist_ok=True)
CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
USER_DATA_DIR = r"C:\Users\Manas\AppData\Local\Temp\chrome_messiq_refinements"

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
        await asyncio.sleep(1.0)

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
    chrome_cmd = [
        CHROME_PATH,
        "--headless=new",
        "--remote-debugging-port=9222",
        f"--user-data-dir={USER_DATA_DIR}",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        "about:blank",
    ]
    print("Launching headless Chrome on port 9222...")
    chrome_proc = subprocess.Popen(chrome_cmd)

    for _ in range(30):
        try:
            with urllib.request.urlopen("http://localhost:9222/json/version", timeout=1) as r:
                if r.status == 200:
                    print("Chrome CDP ready!")
                    break
        except Exception:
            time.sleep(0.3)
    else:
        chrome_proc.terminate()
        raise RuntimeError("Failed to start Chrome on port 9222")

    try:
        # =========================================================
        # 1. MESS STAFF PORTAL (Port 3001)
        # =========================================================
        print("\n=== Capturing Mess Staff Portal Screenshots (Port 3001) ===")
        t_id, ws_url = await create_new_target()
        b = CDPBrowser(ws_url)
        await b.connect()
        await b.send("Page.enable")
        await b.send("Emulation.setDeviceMetricsOverride", {
            "width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False
        })

        # Login to mess portal
        await b.navigate("http://localhost:3001/mess/login")
        await asyncio.sleep(0.5)
        await b.evaluate("""
            const btns = Array.from(document.querySelectorAll('button'));
            const autofill = btns.find(b => b.innerText.includes('Autofill'));
            if (autofill) autofill.click();
        """)
        await asyncio.sleep(0.5)
        await b.evaluate("""
            const form = document.querySelector('form');
            if (form) {
                form.requestSubmit();
            } else {
                const btns = Array.from(document.querySelectorAll('button'));
                const signin = btns.find(b => b.innerText.toLowerCase().includes('sign in'));
                if (signin) signin.click();
            }
        """)

        # Wait for redirect to /mess
        for _ in range(30):
            await asyncio.sleep(0.4)
            url = await b.evaluate("window.location.href")
            if "/mess" in url and "/login" not in url:
                print(f"[PASS] Successfully redirected to: {url}")
                break
        await asyncio.sleep(1.5)

        # 06: Mess Dashboard
        await b.capture_screenshot("06_mess_dashboard.png")

        # 07: Mess Attendance
        await b.navigate("http://localhost:3001/mess/attendance")
        await asyncio.sleep(1.2)
        await b.capture_screenshot("07_mess_attendance.png")

        # 08: Mess Production
        await b.navigate("http://localhost:3001/mess/production")
        await asyncio.sleep(1.2)
        await b.capture_screenshot("08_mess_production.png")

        # 09: Mess Analytics
        await b.navigate("http://localhost:3001/mess/analytics")
        await asyncio.sleep(1.5)
        await b.capture_screenshot("09_mess_analytics.png")

        await b.close()
        await close_target(t_id)

        # =========================================================
        # 2. STUDENT FEEDBACK PORTAL (Port 3002)
        # =========================================================
        print("\n=== Capturing Student Feedback Portal Screenshots (Port 3002) ===")
        t_id, ws_url = await create_new_target()
        b = CDPBrowser(ws_url)
        await b.connect()
        await b.send("Page.enable")
        await b.send("Emulation.setDeviceMetricsOverride", {
            "width": 460, "height": 950, "deviceScaleFactor": 2, "mobile": True
        })

        # 10: Step 1 Active (Initial Load)
        await b.navigate("http://localhost:3002/")
        await asyncio.sleep(1.0)
        await b.capture_screenshot("10_student_step1_identify.png")

        # 11b: Step 2 Empty State (with SYN0002)
        await b.evaluate("""
            const btns = Array.from(document.querySelectorAll('button'));
            const chip2 = btns.find(b => b.innerText.includes('SYN0002'));
            if (chip2) chip2.click();
        """)
        for _ in range(30):
            await asyncio.sleep(0.3)
            txt = await b.evaluate("document.body.innerText")
            if "No eligible meal sessions" in txt or "Step 2 of 3" in txt:
                break
        await asyncio.sleep(0.8)
        await b.capture_screenshot("11b_student_step2_empty.png")

        # Reset back to Step 1
        await b.evaluate("""
            const btns = Array.from(document.querySelectorAll('button'));
            const switchBtn = btns.find(b => b.innerText.includes('Switch Student'));
            if (switchBtn) switchBtn.click();
        """)
        await asyncio.sleep(0.5)

        # 11: Step 2 with SYN0001 (eligible meal sessions)
        await b.evaluate("""
            const btns = Array.from(document.querySelectorAll('button'));
            const chip1 = btns.find(b => b.innerText.includes('SYN0001'));
            if (chip1) chip1.click();
        """)
        for _ in range(30):
            await asyncio.sleep(0.3)
            txt = await b.evaluate("document.body.innerText")
            if "Choose Attended Meal Session" in txt or "Breakfast" in txt:
                break
        await asyncio.sleep(0.8)
        await b.capture_screenshot("11_student_step2_meals.png")

        # 12: Step 3 Active (Click Breakfast session button)
        await b.evaluate("""
            const btns = Array.from(document.querySelectorAll('button'));
            const sBtn = btns.find(b => b.innerText.includes('Breakfast') || b.innerText.includes('Lunch') || b.innerText.includes('Dinner'));
            if (sBtn) sBtn.click();
        """)
        for _ in range(30):
            await asyncio.sleep(0.3)
            txt = await b.evaluate("document.body.innerText")
            if "Rate Dishes" in txt and "Poha" in txt:
                break
        await asyncio.sleep(0.8)
        await b.capture_screenshot("12_student_step3_rating.png")

        await b.close()
        await close_target(t_id)

        print("\nAll refinement screenshots captured successfully!")

    finally:
        chrome_proc.terminate()
        try:
            chrome_proc.wait(timeout=3)
        except Exception:
            chrome_proc.kill()


if __name__ == "__main__":
    asyncio.run(main())
