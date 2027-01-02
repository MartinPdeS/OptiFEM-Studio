"""Render catalog images with the packaged Studio application in Chromium."""

import argparse
import base64
import io
import math
import sys
import re
import json
import os
from pathlib import Path
from urllib.parse import urlencode

from PIL import Image
from playwright.sync_api import sync_playwright
import yaml

loader = getattr(yaml, "CSafeLoader", yaml.SafeLoader)


root = Path(__file__).resolve().parents[1]
library = Path(os.environ.get("OPTIFEM_EXAMPLES", root / "examples")).resolve()
sys.path.insert(0, str(root / "tools"))
from catalog_receipts import capture, dashboard, preview_motion

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--port", type=int, default=8050)
parser.add_argument("--example")
parser.add_argument("--models-only", action="store_true", help="Skip the study dashboards")
parser.add_argument("--motion", help="Render only examples using this animation type")
parser.add_argument("--study", action="append", help="Study id to capture, repeatable")
parser.add_argument("--check-studies", action="store_true", help="Run studies and verify sample counts without writing previews")
parser.add_argument("--resume-since", type=Path, help="Reuse verified captures newer than this start marker")
parser.add_argument("--changed", action="store_true", help="Only render missing or changed captures")
parser.add_argument("--animations-only", action="store_true", help="Refresh time previews without changing posters")
parser.add_argument("--part", type=int, default=0)
parser.add_argument("--parts", type=int, default=1)
args = parser.parse_args()
if (args.animations_only or args.models_only or args.motion) and (args.study or args.check_studies):
    parser.error("Choose either model captures or study dashboards")
if args.changed and args.check_studies:
    parser.error("Choose either changed captures or the full study check")
if args.resume_since and (args.changed or args.check_studies or args.animations_only):
    parser.error("Resume applies to a full capture pass")
started = args.resume_since.stat().st_mtime_ns if args.resume_since else None
resources = {}
if "STUDIO_PREVIEW_RAM_PERCENT" in os.environ:
    share = int(os.environ["STUDIO_PREVIEW_RAM_PERCENT"])
    if not 5 <= share <= 80:
        parser.error("STUDIO_PREVIEW_RAM_PERCENT must be between 5 and 80")
    resources["previewRam"] = str(share)
errors = []
files = sorted(library.glob("*/example.yml"))
matched = 0
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel=os.environ.get("STUDIO_PREVIEW_BROWSER"), args=["--enable-unsafe-swiftshader"])
    for path in files[args.part :: args.parts]:
        item = yaml.load(path.read_text(encoding="utf-8"), Loader=loader)
        name = item["name"]
        if args.check_studies or args.study or (args.example and name != args.example):
            continue
        motion = preview_motion(item)
        if args.motion and motion != args.motion:
            continue
        if args.animations_only and not motion:
            continue
        matched += 1
        receipt = path.parent / "capture.json"
        if args.animations_only:
            previous = json.loads(receipt.read_text())
            previous["images"].pop("time.webp", None)
            if previous != capture(item, path.parent, posters_only=True):
                raise ValueError(f"{name} has stale posters. Refresh the complete example first.")
        solution_only = False
        if receipt.exists() and (args.changed or (started is not None and receipt.stat().st_mtime_ns > started)):
            try:
                previous = json.loads(receipt.read_text())
                expected = capture(item, path.parent)
                if previous == expected:
                    continue
                # Gallery-only appearance changes leave the geometry and mesh intact.
                for key in ("thumbnail_colorbar", "thumbnail_surface"):
                    previous.pop(key, None)
                    expected.pop(key, None)
                solution_only = args.changed and previous == expected
            except FileNotFoundError:
                pass
        guided = item["kind"] == "guided"
        volume = item["kind"] == "volume"
        page = browser.new_page(viewport={"width": 1340, "height": 830})
        page.set_default_timeout(60000 if item["model"].get("wind_tunnel") else 30000)
        if item["model"].get("hardware_design"):
            # Captures hide the property inspector, so centre the orbit in the full canvas.
            page.add_init_script("document.addEventListener('DOMContentLoaded',()=>{document.documentElement.dataset.captureHardware='';window.dispatchEvent(new Event('resize'))})")
        page_errors = []
        page.on("pageerror", lambda error, issues=page_errors: issues.append(str(error)))
        try:
            page.goto(
                f"http://127.0.0.1:{args.port}/?" + urlencode({"example": name, "galleryCapture": "1", **resources, **({"volume": "1"} if volume else {})})
            )
            images = {}
            auto = not volume and item["model"].get("transient")
            modes = ["solution", "mesh", "geometry"] if auto else ["geometry", "solution", "mesh"]
            for mode in ["solution"] if guided or solution_only or args.animations_only else modes:
                if guided:
                    page.locator("#solve").click()
                    page.locator(".charts h3").wait_for(timeout=260000)
                    target = page.locator(".charts")
                else:
                    if mode == "solution":
                        if not auto:
                            page.locator(".bar .primary" if volume else "#solve").click()
                        solved = page.locator(".studio-navigation [data-view=result][aria-pressed=true]")
                        failed = page.locator(".studio-status.issue").filter(has_text="Check model")
                        solved.or_(failed).first.wait_for(timeout=260000)
                        if not solved.is_visible():
                            raise ValueError(failed.get_attribute("data-help") or "Solve failed")
                        actual = page.locator("[data-result-field]:visible").first.get_attribute("data-result-field")
                        plot = item["visualization"]
                        if actual != plot["plots"][plot["default"]]["field"]:
                            raise ValueError(f"Unexpected result field {actual}")
                        assembly = page.get_by_role("checkbox", name="Show surrounding assembly", exact=True)
                        if assembly.is_visible():
                            assembly.check()
                        if motion == "redistribution":
                            page.locator("[data-wave-quantity] .field-picker-trigger").click()
                            page.locator(".field-picker").get_by_role("button", name="Scattering", exact=True).click()
                            page.keyboard.press("Escape")
                            width = plot["plots"][plot["default"]].get("line_width", 100)
                            page.get_by_label("Line width", exact=True).fill(str(width))
                            page.locator(".wave-key .flux-label").wait_for()
                            page.locator(".wave-plot").evaluate("plot => plot.requestFullscreen()")
                        elif motion == "wavefield":
                            if item["model"]["physics"] == "scattering":
                                if (page.locator("[data-wave-source]").get_attribute("data-wave-source") != "scattered" or
                                        page.locator("[data-wave-quantity]").get_attribute("data-wave-quantity") != "Propagation"):
                                    raise ValueError("Expected scattered wave propagation")
                                page.locator("[data-grid-quality]").filter(has_text=re.compile("interpolation|CPU fallback")).wait_for()
                            else:
                                if page.locator("[data-wave-quantity]").get_attribute("data-wave-quantity") != "Propagation":
                                    raise ValueError("Expected total wave propagation")
                            page.get_by_label("3D wavefield", exact=True).wait_for()
                        elif motion == "timeline" and plot["plots"][plot["default"]].get("display") == "Deformation":
                            page.get_by_role("button", name="Deformation", exact=True).click()
                            page.get_by_label("Time frame", exact=True).wait_for()
                        elif motion == "deformation":
                            page.get_by_role("button", name="Deformation", exact=True).click()
                            overlay = page.get_by_role("checkbox", name="Mesh overlay", exact=True)
                            if overlay.is_visible():
                                overlay.uncheck()
                            if item["model"].get("physics") == "scattering":
                                page.get_by_role("button", name="Reset isometric view").click()
                                page.locator(".plots3 canvas").first.hover()
                                page.mouse.wheel(0, -320)
                        elif item.get("thumbnail_surface"):
                            surface = page.get_by_role("button", name="Surface", exact=True)
                            surface.click()
                            if surface.get_attribute("aria-pressed") != "true":
                                raise ValueError("Surface view was not selected")
                            if plot["plots"][plot["default"]].get("paths") is None:
                                page.get_by_role("tab", name="Plot", exact=True).click()
                                lines = page.locator(".field-visual").get_by_role("checkbox", name=re.compile(r" lines$"))
                                if lines.count():
                                    lines.uncheck()
                                page.keyboard.press("Escape")
                        if motion in ("directions", "streamlines", "deformation"):
                            # Sample the renderer clock independently of screenshot latency.
                            page.evaluate("""deforming => {
                                const raf = window.requestAnimationFrame.bind(window);
                                window.previewTime = 0;
                                if (deforming) performance.now = () => window.previewTime;
                                window.requestAnimationFrame = cb => raf(() => cb(window.previewTime));
                            }""", motion == "deformation")
                        if motion == "streamlines":
                            page.get_by_role("button", name="Streamlines", exact=True).click()
                            page.wait_for_function("() => +document.querySelector('.flow-scene')?.dataset.lines > 0")
                    elif mode == "geometry" and auto:
                        page.get_by_role("button", name="Geometry", exact=True).first.click()
                    elif mode == "mesh":
                        page.locator(".studio-navigation [data-view=mesh]").click()
                        page.locator(".studio-navigation [data-view=mesh][aria-pressed=true]").wait_for()
                    target = page.locator(
                        (".cad canvas" if mode == "geometry" else ".plots3 canvas") if volume else "#canvas"
                    ).first
                if mode == "solution" and motion in ("wavefield", "redistribution"):
                    target = page.get_by_label("3D wavefield", exact=True)
                target.wait_for()
                if (item["model"].get("wind_tunnel") and mode in ("geometry", "solution")) or (item["model"].get("hardware_design") and mode == "geometry"):
                    page.locator('[data-reference="ready"]').first.wait_for()
                if mode == "solution" and item["kind"] == "section":
                    target.evaluate("""(canvas, show) => {
                        canvas.dataset.thumbnailColorbar = String(show);
                        canvas.dispatchEvent(new Event("capture-resolution"));
                    }""", item.get("thumbnail_colorbar", False))
                page.mouse.move(0, 0)
                page.wait_for_timeout(330 if volume else 140)
                style = (
                    ""
                    if guided
                    else "body * {visibility:hidden!important} #canvas,.plots3 canvas,.wave-plot canvas,.cad canvas {visibility:visible!important}"
                )
                im = Image.open(io.BytesIO(target.screenshot(style=style, animations="disabled")))
                im.thumbnail((768, 470), Image.Resampling.LANCZOS)
                if max(channel[1] - channel[0] for channel in im.getextrema()) < 12:
                    raise ValueError("Empty " + mode + " image")
                if not args.animations_only:
                    images[mode] = im
                if motion and mode == "solution":
                    rotating = motion in ("surface", "orbit", "redistribution")
                    if motion == "surface":
                        page.get_by_role("button", name="Surface", exact=True).click()
                        target = page.locator(".field-lab .scene-view canvas").first
                        target.wait_for()
                    if motion == "directions":
                        page.get_by_role("button", name="Streamlines", exact=True).click()
                        page.wait_for_function("() => +document.querySelector('.stream-overlay')?.dataset.lines > 0")
                    slider = page.get_by_label("Time frame", exact=True)
                    if rotating:
                        # Drag the actual 3D viewport over a small arc. Reuse frames on the return trip.
                        bounds = target.bounding_box()
                        x = bounds["x"] + bounds["width"] * .42
                        y = bounds["y"] + bounds["height"] * .52
                        page.mouse.move(x, y)
                        page.mouse.down()
                        durations = [140] * 15
                    elif motion == "wavefield":
                        # Sample the signed field at the same angles as Play cycle.
                        slider = page.get_by_label("Cycle angle", exact=True)
                        durations = [125] * 30
                    elif motion == "deformation":
                        # Sample the solved shaft response or normalized vibration mode.
                        page.get_by_role("tab", name="Motion", exact=True).click()
                        page.get_by_role("button", name=re.compile(r"^Play (mode|response|rotor( startup)?)$")).click()
                        durations = [100] * 30
                    elif motion == "directions":
                        # Planar direction markers traverse each path in 4.2 seconds.
                        durations = [150] * 28
                    elif motion == "streamlines":
                        # One illustrative FlowScene cycle, excluding the repeated endpoint.
                        intervals = 28
                        durations = [100] * intervals
                    else:
                        last = int(slider.get_attribute("max"))
                        intervals = min(20, last)
                        durations = [round(3000 / intervals)] * intervals + [650]
                    frames = []
                    for i in range(len(durations)):
                        if rotating:
                            turn = (math.sin(math.pi * i / (len(durations) - 1)) if motion == "redistribution"
                                    else math.sin(math.pi * (i / (len(durations) - 1) - .5)))
                            page.mouse.move(x + bounds["height"] * .05 * turn, y - bounds["height"] * .016 * turn)
                        elif motion == "wavefield":
                            slider.fill(str(12 * i))
                        elif motion in ("streamlines", "directions", "deformation"):
                            page.evaluate("ms => {window.previewTime = ms}", i * durations[0])
                        else:
                            slider.fill(str(round(i * last / intervals)))
                        page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
                        if rotating or motion == "directions" or item["model"].get("wind_tunnel"):
                            # Composite only the solved canvas and its registered overlay, excluding controls.
                            pixels = target.evaluate("""(canvas, arrows) => {
                                const out = document.createElement('canvas');
                                out.width = 480;
                                out.height = Math.round(out.width * canvas.clientHeight / canvas.clientWidth);
                                const ctx = out.getContext('2d');
                                ctx.fillStyle = '#131313';
                                ctx.fillRect(0,0,out.width,out.height);
                                ctx.imageSmoothingQuality='high';
                                ctx.drawImage(canvas,0,0,out.width,out.height);
                                if(arrows) ctx.drawImage(document.querySelector('.stream-overlay'),0,0,out.width,out.height);
                                return out.toDataURL().split(',')[1];
                            }""", motion == "directions")
                            frame = Image.open(io.BytesIO(base64.b64decode(pixels))).convert("RGB")
                        else:
                            frame = Image.open(io.BytesIO(target.screenshot(style=style, animations="disabled")))
                            frame.thumbnail((480, 294), Image.Resampling.LANCZOS)
                        frames.append(frame)
                    if rotating:
                        page.mouse.up()
                        if motion == "redistribution":
                            page.evaluate("document.exitFullscreen()")
                        frames += frames[-2:0:-1]
                        durations += durations[-2:0:-1]
                    if all(frame == frames[0] for frame in frames[1:]):
                        raise ValueError("No visible change across time frames")
                    animation = io.BytesIO()
                    frames[0].save(animation, format="WEBP", save_all=True, append_images=frames[1:],
                                   duration=durations, loop=0, quality=84 if rotating else 88)
                    if getattr(Image.open(animation), "n_frames", 1) < 2:
                        raise ValueError("Time preview encoded as a still")

            if page_errors:
                raise ValueError(page_errors)
            if motion:
                (path.parent / "time.webp").write_bytes(animation.getvalue())
            for mode, im in images.items():
                im.save(path.parent / (item["thumbnail"] if mode == "solution" else mode + ".webp"), quality=94)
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
        item = yaml.load(path.read_text(encoding="utf-8"), Loader=loader)
        if not args.example or item["name"] == args.example:
            studies.extend((study, item["model"]) for study in item["studies"])
    if not args.example:
        for path in folder.glob("*.yml"):
            study = yaml.load(path.read_text(encoding="utf-8"), Loader=loader)
            studies.append((study, study["source"]))
    for study, model in [] if args.models_only or args.animations_only or args.motion else studies[args.part :: args.parts]:
        key = study["id"]
        if args.study and key not in args.study:
            continue
        matched += 1
        image = folder / (key + ".webp")
        receipt = image.with_suffix(".json")
        if image.exists() and receipt.exists() and (args.changed or (started is not None and receipt.stat().st_mtime_ns > started)):
            previous = json.loads(receipt.read_text())
            if previous == dict(dashboard(study, model, image), samples=previous.get("samples")):
                continue
        page = browser.new_page(viewport={"width": 1300, "height": 895})
        issues = []
        page.on("pageerror", lambda error, messages=issues: messages.append(str(error)))
        try:
            params = {"study": key, **({"galleryCapture": "1", **resources} if resources else {})}
            page.goto(f"http://127.0.0.1:{args.port}/?" + urlencode(params))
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
            im.thumbnail((960, 592), Image.Resampling.LANCZOS)
            image = folder / (key + ".webp")
            im.save(image, quality=93)
            record = dict(dashboard(study, model, image), samples=int(match[1]))
            image.with_suffix(".json").write_text(json.dumps(record, indent=2) + "\n")
            print("PASS", key, match[0], flush=True)
        except Exception as exc:
            print("FAIL", key, str(exc)[:240], flush=True)
            errors.append(key)
        finally:
            page.close()
    browser.close()
if args.study:
    errors.extend(sorted(set(args.study) - {study["id"] for study, _ in studies}))
if not matched or errors:
    raise SystemExit("Failed to capture: " + ", ".join(errors or [args.example or "no matching entries"]))
