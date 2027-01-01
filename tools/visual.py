"""Capture real solved workspaces and compare against locally reviewed baselines."""

import argparse
from pathlib import Path
import shutil
import sys
import time

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright
from studio_dev import backend, CASES, example_url, ROOT

parser = argparse.ArgumentParser()
parser.add_argument("cases", nargs="*")
parser.add_argument("--update", action="store_true")
parser.add_argument("--output", type=Path, default=ROOT / "build" / "visual")
args = parser.parse_args()
cases = args.cases or ["heat", "motor", "mixer", "waveguide"]
if set(cases) - CASES.keys():
    parser.error("Choose from " + ", ".join(CASES))

# Compare the rendered viewport as well as the inspector. Ignore small
# antialiasing differences, but retain the raw diff for diagnosis.
current = args.output / "current"
baseline = args.output / "baseline"
current.mkdir(parents=True, exist_ok=True)
baseline.mkdir(parents=True, exist_ok=True)
errors = []
captures = []
missing = []
with backend() as url, sync_playwright() as pw:
    browser = pw.chromium.launch(args=["--enable-unsafe-swiftshader"])
    for case in cases:
        page = browser.new_page(viewport={"width": 1420, "height": 924}, reduced_motion="reduce")
        page.on("pageerror", lambda error, case=case: errors.append(f"{case}: {error}"))
        start = time.monotonic()
        page.goto(url + example_url(case))
        page.locator(".bar .primary" if CASES[case][1] else "#solve").click()
        plot = page.locator(".plot-inspector:visible")
        plot.wait_for(timeout=180000)
        page.evaluate("document.fonts.ready")
        print(f"{case}: solved and opened in {time.monotonic() - start:.2f}s", flush=True)
        page.mouse.move(0, 0)
        for width, height, theme in [(1420, 924, "dark"), (1024, 768, "light")]:
            page.set_viewport_size({"width": width, "height": height})
            page.evaluate(
                """theme => {
              localStorage.setItem('scientific-studio-theme', theme);
              window.dispatchEvent(new Event('focus'));
            }""",
                theme,
            )
            page.wait_for_function(
                "light => document.documentElement.classList.contains('light') === light", arg=theme == "light"
            )
            page.wait_for_timeout(500)
            for expanded in [False, True]:
                suffix = "-expanded" if expanded else ""
                name = f"{case}-{width}-{theme}{suffix}.png"
                if expanded:
                    plot.locator("details").evaluate_all(
                        "ds => ds.forEach(d => {d.dataset.wasOpen = Number(d.open); d.open = true})"
                    )
                    page.wait_for_timeout(200)
                issues = plot.evaluate((ROOT / "frontend/tests/plotLayout.js").read_text())
                errors.extend(f"{name}: {issue}" for issue in issues)
                if expanded:
                    plot.evaluate("p => p.scrollTop=p.scrollHeight")
                path = current / name
                page.screenshot(path=path, animations="disabled")
                captures.append(path)
                reference = baseline / name
                if not reference.exists():
                    missing.append(name)
                elif not args.update:
                    with Image.open(reference) as old, Image.open(path) as new:
                        if old.size != new.size:
                            errors.append(f"{name}: dimensions changed")
                            continue
                        diff = ImageChops.difference(old.convert("RGB"), new.convert("RGB"))
                        red, green, blue = diff.split()
                        delta = ImageChops.lighter(red, ImageChops.lighter(green, blue))
                        changed = sum(delta.histogram()[25:]) / (width * height)
                        if changed > 0.005:
                            diff.save(current / ("diff-" + name))
                            errors.append(f"{name}: {changed:.2%} of pixels changed")
            plot.evaluate("p => p.scrollTop=0")
            # Restore the original disclosure states for the next viewport.
            plot.locator("details").evaluate_all("ds => ds.forEach(d => d.open = d.dataset.wasOpen === '1')")
        page.close()
    browser.close()

if errors:
    sys.exit("\n".join(errors))
if args.update:
    for path in captures:
        shutil.copyfile(path, baseline / path.name)
    print(f"Recorded {len(captures)} baselines in {baseline}")
elif missing:
    print(f"{len(missing)} new captures have no baseline. Inspect {current} before using UPDATE=1.")
print(f"{len(captures)} layout checks passed, {0 if args.update else len(captures) - len(missing)} images compared.")
