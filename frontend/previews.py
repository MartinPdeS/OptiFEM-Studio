"""Render catalog images with the packaged Studio application in Chromium."""

import argparse
import io
import sys
import re
import json
import os
from pathlib import Path
from urllib.parse import urlencode

from PIL import Image
from playwright.sync_api import sync_playwright
import yaml

root = Path(__file__).resolve().parents[1]
library = Path(os.environ.get("OPTIFEM_EXAMPLES", root / "examples")).resolve()
sys.path.insert(0, str(root / "tools"))
from catalog_receipts import capture, dashboard

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--port", type=int, default=8050)
parser.add_argument("--example")
parser.add_argument("--study")
parser.add_argument("--check-studies", action="store_true", help="Run studies and verify sample counts without writing previews")
parser.add_argument("--changed", action="store_true", help="Only render missing or changed captures")
parser.add_argument("--part", type=int, default=0)
parser.add_argument("--parts", type=int, default=1)
args = parser.parse_args()
if args.changed and args.check_studies:
    parser.error("Choose either changed captures or the full study check")
errors = []
files = sorted(library.glob("*/example.yml"))
matched = 0
with sync_playwright() as pw:
    browser = pw.chromium.launch(args=["--enable-unsafe-swiftshader"])
    for path in files[args.part :: args.parts]:
        item = yaml.safe_load(path.read_text())
        name = item["name"]
        if args.check_studies or args.study or (args.example and name != args.example):
            continue
        matched += 1
        receipt = path.parent / "capture.json"
        if args.changed and receipt.exists():
            try:
                if json.loads(receipt.read_text()) == capture(item, path.parent):
                    continue
            except FileNotFoundError:
                pass
        guided = item["kind"] == "guided"
        volume = item["kind"] == "volume"
        page = browser.new_page(viewport={"width": 1340, "height": 830})
        page.set_default_timeout(12000)
        page_errors = []
        page.on("pageerror", lambda error, issues=page_errors: issues.append(str(error)))
        try:
            page.goto(
                f"http://127.0.0.1:{args.port}/?" + urlencode({"example": name, **({"volume": "1"} if volume else {})})
            )
            images = {}
            auto = not volume and item["model"].get("transient")
            modes = ["solution", "mesh", "geometry"] if auto else ["geometry", "solution", "mesh"]
            for mode in ["solution"] if guided else modes:
                if guided:
                    page.get_by_role("button", name="Run study").click()
                    page.locator(".charts h3").wait_for(timeout=260000)
                    target = page.locator(".charts")
                else:
                    if mode == "solution":
                        if not auto:
                            page.locator(".bar .primary" if volume else "#solve").click()
                        page.locator(".studio-navigation [data-view=result][aria-pressed=true]").wait_for(timeout=260000)
                        actual = page.locator("[data-result-field]:visible").first.get_attribute("data-result-field")
                        plot = item["visualization"]
                        if actual != plot["plots"][plot["default"]]["field"]:
                            raise ValueError(f"Unexpected result field {actual}")
                    elif mode == "geometry" and auto:
                        page.get_by_role("button", name="Geometry", exact=True).first.click()
                    elif mode == "mesh":
                        page.locator(".studio-navigation [data-view=mesh]").click()
                        page.locator(".studio-navigation [data-view=mesh][aria-pressed=true]").wait_for()
                    target = page.locator(
                        (".cad canvas" if mode == "geometry" else ".plots3 canvas") if volume else "#canvas"
                    ).first
                target.wait_for()
                page.mouse.move(0, 0)
                page.wait_for_timeout(330 if volume else 140)
                style = (
                    ""
                    if guided
                    else "body * {visibility:hidden!important} #canvas,.plots3 canvas,.cad canvas {visibility:visible!important}"
                )
                im = Image.open(io.BytesIO(target.screenshot(style=style, animations="disabled")))
                im.thumbnail((540, 330), Image.Resampling.LANCZOS)
                if max(channel[1] - channel[0] for channel in im.getextrema()) < 12:
                    raise ValueError("Empty " + mode + " image")
                images[mode] = im
            if page_errors:
                raise ValueError(page_errors)
            for mode, im in images.items():
                im.save(path.parent / (item["thumbnail"] if mode == "solution" else mode + ".webp"), quality=89)
            (path.parent / "capture.json").write_text(json.dumps(capture(item, path.parent), indent=2) + "\n")
            print("PASS", name, flush=True)
        except Exception as exc:
            print("FAIL", name, str(exc)[:240], page.locator("body").inner_text()[-200:], page_errors, flush=True)
            errors.append(name)
        finally:
            page.close()
    studies = []
    folder = library / "studies"
    for path in files:
        item = yaml.safe_load(path.read_text())
        if not args.example or item["name"] == args.example:
            studies.extend((study, item["model"]) for study in item["studies"])
    if not args.example:
        for path in folder.glob("*.yml"):
            study = yaml.safe_load(path.read_text())
            studies.append((study, study["source"]))
    for study, model in studies[args.part :: args.parts]:
        key = study["id"]
        if args.study and key != args.study:
            continue
        matched += 1
        image = folder / (key + ".webp")
        receipt = image.with_suffix(".json")
        if args.changed and image.exists() and receipt.exists():
            previous = json.loads(receipt.read_text())
            if previous == dict(dashboard(study, model, image), samples=previous.get("samples")):
                continue
        page = browser.new_page(viewport={"width": 1300, "height": 895})
        issues = []
        page.on("pageerror", lambda error, messages=issues: messages.append(str(error)))
        try:
            page.goto(f"http://127.0.0.1:{args.port}/?study=" + key)
            page.get_by_role("button", name="Start run").click(timeout=15000)
            status = page.locator(".study-run-status").first
            status.filter(has_text=re.compile("Completed |Failed |Stopped ")).wait_for(timeout=900000)
            match = re.search(r"Completed (\d+) samples", status.inner_text())
            if not match:
                raise ValueError(status.inner_text())
            if args.check_studies:
                expected = json.loads(receipt.read_text())["samples"]
                if int(match[1]) != expected or issues:
                    raise ValueError(f"{match[0]}, expected {expected}. Browser errors {issues}")
                print("PASS", key, match[0], flush=True)
                continue
            page.mouse.move(1, 1)
            page.wait_for_timeout(600)
            area = page.locator(".slot-grid:visible").first
            if not area.count():
                area = page.locator(".study-output:visible").first
            im = Image.open(io.BytesIO(area.screenshot()))
            im.thumbnail((680, 420), Image.Resampling.LANCZOS)
            image = folder / (key + ".webp")
            im.save(image, quality=88)
            record = dict(dashboard(study, model, image), samples=int(match[1]))
            image.with_suffix(".json").write_text(json.dumps(record, indent=2) + "\n")
            print("PASS", key, match[0], flush=True)
        except Exception as exc:
            print("FAIL", key, str(exc)[:240], flush=True)
            errors.append(key)
        finally:
            page.close()
    browser.close()
if not matched or errors:
    raise SystemExit("Failed to capture: " + ", ".join(errors or [args.example or "no matching entries"]))
