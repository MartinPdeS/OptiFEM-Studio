"""Capture the bundled examples from a local Studio server for the guide and README."""

import argparse
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--port", type=int, default=8050)
options = parser.parse_args()
output = Path(__file__).resolve().parents[1] / "docs/source/_static"
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(args=["--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width": 1280, "height": 900}, reduced_motion="reduce")
    page.goto(f"http://127.0.0.1:{options.port}/")
    page.get_by_label("Search examples").fill("flagship")
    page.mouse.move(1, 1)
    page.locator(".home-grid img").evaluate_all("images => Promise.all(images.map(image => image.decode()))")
    page.screenshot(path=output / "examples-gallery.png")
    page.close()
    for name, filename, field, view in (
        ("Self-heating microbridge", "bridge", "Temperature", "Surface"),
        ("Twin bead capacitor", "capacitor", "Electric field", "Slice"),
        ("Insulated microheater", "heater", "Temperature", "Clip"),
    ):
        page = browser.new_page(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
        page.goto(f"http://127.0.0.1:{options.port}/")
        page.get_by_label("Search examples").fill(name)
        page.locator(".home-grid .model").click()
        page.locator("[data-view=mesh]").click()
        page.get_by_role("region", name="Mesh quality").wait_for()
        page.mouse.move(1, 1)
        page.wait_for_timeout(500)
        page.screenshot(path=output / f"{filename}-mesh.png")
        page.locator(".bar .primary").click()
        selector = page.get_by_role("combobox", name="3D field", exact=True)
        selector.wait_for(timeout=90000)
        selector.select_option(value=selector.locator("option").filter(has_text=field).first.get_attribute("value"))
        page.get_by_role("button", name=view, exact=True).click()
        page.mouse.move(1, 1)
        page.wait_for_timeout(700)
        page.screenshot(path=output / f"{filename}.png")
        print(name, selector.locator("option:checked").inner_text())
        page.close()
    browser.close()
