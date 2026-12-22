"""Run a Mie sphere study against an installed Studio on a free local port 8052."""

import gzip
import json
from pathlib import Path
from tempfile import TemporaryDirectory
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
            time.sleep(0.25)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(args=["--enable-unsafe-swiftshader"])
        page = browser.new_page()
        page.set_default_timeout(10000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url.split("?")[0])
        page.get_by_text("Device experiments").click()
        page.get_by_text("Mach–Zehnder interferometer").first.click()
        page.locator(".response-chart").wait_for()
        page.get_by_label("Close dialog").click()
        search = page.get_by_label("Search examples")
        search.fill("plume")
        page.get_by_role("button", name="3D", exact=True).click()
        page.get_by_text("No matching examples.", exact=False).wait_for()
        page.get_by_role("button", name="Clear filters").click()
        for example, button in (("Drifting plume", "#solve.primary"), ("Thermal vias", ".bar .primary")):
            search.fill(example)
            page.locator(".home-grid .model").click()
            if example == "Drifting plume":
                page.locator(".work-modes [data-view=study]").click()
                page.get_by_text("Design & convergence", exact=False).click()
                page.get_by_text("Run refinement").click()
                page.locator(".study-lab .sample-list button").nth(2).wait_for(timeout=30000)
                page.locator(".study-lab .primary").wait_for(timeout=30000)
                page.get_by_text("Design grid", exact=True).click()
                page.get_by_text("Run 9 designs").click()
                page.locator(".study-lab .sample-list button").nth(8).wait_for(timeout=60000)
                page.get_by_text("Highest sample", exact=False).click()
                page.get_by_label("Close dialog").click()
                page.locator(".work-modes [data-view=design]").click()
            page.get_by_text("Inspect mesh").click()
            page.locator(".work-modes [data-view=mesh][aria-pressed=true]").wait_for()
            page.locator(button).click(timeout=30000)
            page.locator(".work-modes [data-view=result][aria-pressed=true]").wait_for(timeout=30000)
            page.get_by_text("Try this", exact=True).wait_for()
            page.goto(url.split("?")[0])
        page.get_by_role("button", name="Resume 3D draft").click()
        page.get_by_text("Inspect mesh").wait_for()
        page.goto(url)
        page.get_by_role("button", name="Examples", exact=True).click()
        page.locator("dialog .model").filter(has_text="Mie sphere").click()
        page.locator(".bar .primary").click()
        page.wait_for_selector("footer:has-text('Solved'),[role=alert]", timeout=95000)
        print(page.locator("footer").inner_text())
        assert "Solved" in page.locator("footer").inner_text()
        with TemporaryDirectory() as folder:
            for dimension in (2, 3):
                page.goto(url.split("?")[0] + ("?editor" if dimension == 2 else "?volume"))
                page.get_by_role("button", name="Model tree", exact=True).click()
                pane = page.get_by_role("region", name="Model explorer")
                pane.get_by_text("Equations", exact=True).click()
                pane.get_by_text("Apply equations", exact=True).click()
                page.locator("#solve" if dimension == 2 else ".bar .primary").click()
                page.locator(".work-modes [data-view=result][aria-pressed=true]").wait_for(timeout=30000)
                pane.get_by_text("Datasets", exact=True).click()
                pane.get_by_text("Add field", exact=True).click()
                with page.expect_download() as save:
                    page.get_by_title("Save project" if dimension == 2 else "Save 3D project", exact=True).click()
                destination = Path(folder) / f"test{dimension}.ofem"
                save.value.save_as(destination)
                archive = json.loads(gzip.decompress(destination.read_bytes()))
                result = archive["state"]["runs"][0]["data"]
                assert abs(float(result["metrics"][0][1]) - 0.5) < 1e-8
                assert len(result["fields"]) == 2
                page.goto(url.split("?")[0])
                page.locator("input[type=file]").first.set_input_files(destination)
                page.locator(".work-modes [data-view=result][aria-pressed=true]").wait_for()
        assert not errors, errors
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
