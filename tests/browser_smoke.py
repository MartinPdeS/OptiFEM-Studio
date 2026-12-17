"""Run a Mie sphere study against an installed Studio on a free local port 8052."""
import subprocess
import sys
import time
from urllib.request import urlopen
from playwright.sync_api import sync_playwright

url = "http://127.0.0.1:8052/?volume"
server = subprocess.Popen([sys.executable, "-m", "optifem_studio", "--port", "8052"])
try:
    for attempt in range(60):
        assert server.poll() is None
        try:
            urlopen(url, timeout=1).close()
            break
        except OSError:
            time.sleep(.25)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(args=["--enable-unsafe-swiftshader"])
        page = browser.new_page()
        page.set_default_timeout(10000)
        page.on("pageerror", lambda error: print(error))
        page.goto(url)
        page.get_by_role("button", name="Examples", exact=True).click()
        page.locator("dialog .model").filter(has_text="Mie sphere").click()
        page.locator(".bar .primary").click()
        page.wait_for_selector("footer:has-text('Solved'),[role=alert]",timeout=95000)
        print(page.locator("footer").inner_text())
        assert "Solved" in page.locator("footer").inner_text()
finally:
    server.terminate()
    server.wait(timeout=10)
