"""Independent Studio browser scenarios. Run this file with -k to select a workflow."""

import base64
import csv
import os
import gzip
import json
import math
import re
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess
import sys
import time
from urllib.request import urlopen
from playwright.sync_api import Error as PlaywrightError, expect, sync_playwright
import pytest

port = int(os.environ.get("STUDIO_TEST_PORT", "8052")) + int(os.getenv("PYTEST_XDIST_WORKER", "gw0")[2:])
url = f"http://127.0.0.1:{port}/?volume"


@pytest.fixture(scope="session")
def browser(tmp_path_factory):
    """Launch a local Studio server and browser for the selected scenarios."""
    server = subprocess.Popen([sys.executable, "-m", "optifem_studio", "--port", str(port)],
                              env={**os.environ, "OPTIFEM_JOB_DIR": str(tmp_path_factory.mktemp("jobs"))})
    try:
        deadline = time.monotonic() + 90
        while time.monotonic() < deadline:
            assert server.poll() is None
            try:
                urlopen(url, timeout=1).close()
                break
            except OSError:
                time.sleep(0.25)
        else:
            pytest.fail(f"Studio did not respond at {url} within 90 seconds")
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(args=["--enable-unsafe-swiftshader"])
            yield browser
            browser.close()
    finally:
        server.terminate()
        server.wait(timeout=10)


def test_hardware_collection(page):
    """Discover the real designs, compare the hand surfaces and solve the editable preset."""
    page.set_default_timeout(45000)
    page.set_viewport_size({"width": 1520, "height": 950})
    page.goto(url.split("?")[0])
    topics = page.get_by_role("complementary", name="Filter by physics")
    topics.get_by_text("Engineering CAD", exact=False).click()
    cards = page.locator(".home-grid button.model:not(.experiment-card)")
    assert cards.count() == 26
    preview = page.get_by_role("group", name="Example preview")
    assert preview.get_by_role("button", name="Geometry").get_attribute("aria-pressed") == "true"
    preview.get_by_role("button", name="Solution").click()
    assert preview.get_by_role("button", name="Solution").get_attribute("aria-pressed") == "true"
    assert "gallery=cad" in page.url
    page.reload()
    cards.get_by_text("Cutaway turbofan engine", exact=True).wait_for()
    topics.get_by_text("Real-world engineering").click()
    assert cards.count() == 34
    assert page.locator(".home-grid .attached-study").count() == 17
    assert "gallery=hardware" in page.url
    page.reload()
    cards.get_by_text("Ada robotic hand", exact=True).click()
    page.locator('.cad[data-reference="ready"]').wait_for()
    assert not page.locator('a[href="/assets/hardware.txt"]').count()
    assert not page.get_by_text("Original design", exact=False).count()
    button = page.get_by_role("button", name="Show medium solver surface")
    button.click()
    page.locator('.cad[data-reference="ready"] button[aria-pressed=true]').wait_for()
    page.locator(".studio-navigation [data-view=physics]").click()
    page.locator('.cad[data-patches="2"]').wait_for()
    assert page.locator('.cad-contact[data-face="y_min"]').inner_text() == "Fixed"
    assert page.locator('.cad-contact[data-face="z_min"]').inner_text() == "1 kPa"
    page.locator(".model-equations > summary").click()
    assert "Div P" in page.locator(".governing").inner_text()
    page.locator(".bar .primary").click()
    page.locator('[data-result-field="Displacement"]').wait_for()
    page.locator(".shape-controls").get_by_text("Static", exact=True).wait_for()


@pytest.mark.parametrize("name", ["DDR5 server heatsink", "Raspberry Pi 5 cooler study", "Stellarator blanket cooling"])
def test_cooling_hardware(page, name):
    """Compare reference CAD and conducting volume and inspect the solved heat load."""
    page.set_default_timeout(60000)
    page.goto(url + "&example=" + name.replace(" ", "%20"))
    page.locator('.cad[data-reference="ready"]').wait_for()
    page.get_by_role("button", name="Show medium solver surface").click()
    page.locator('.cad[data-reference="ready"] button[aria-pressed=true]').wait_for()
    page.locator(".studio-navigation [data-view=materials]").click()
    count = 5 if name.startswith("DDR5") else 2
    page.locator(f'.cad[data-regions="{count}"]').wait_for()
    rows = page.locator(".material-regions button")
    assert rows.count() == count
    assignments = page.locator(".material-regions select")
    assert assignments.count() == count
    colors = rows.locator("i").evaluate_all("dots => dots.map(dot => dot.style.background)")
    assert len(set(colors)) == count
    assert assignments.evaluate_all("els => els.every(el => el.selectedOptions.length === 1)")
    page.get_by_label("Material mesh edges").click()
    page.locator('.cad[data-material-mesh="false"]').wait_for()
    page.get_by_label("Material mesh edges").click()
    page.locator('.cad[data-material-mesh="true"]').wait_for()
    page.get_by_label("Isolate selected region").click()
    page.locator('.cad[data-regions="1"]').wait_for()
    page.get_by_label("Isolate selected region").click()
    page.locator(f'.cad[data-regions="{count}"]').wait_for()
    rows.last.click()
    assert rows.last.get_attribute("aria-pressed") == "true"
    assert page.get_by_label("Thermal k", exact=True).is_editable()
    page.locator(".studio-navigation [data-view=physics]").click()
    page.locator('.cad-contact[data-face="z_max"]').wait_for()
    page.locator(".bar .primary").click()
    page.locator('[data-result-field="Temperature"]').wait_for()
    page.get_by_role("tab", name="Measure", exact=True).click()
    page.get_by_text("Volumetric source power", exact=True).first.wait_for()
    page.get_by_text("Peak above sink", exact=True).first.wait_for()


def test_fitted_material_assignment(page, tmp_path):
    """Pick a fin, use a library material and reopen a project with an independent spreader edit."""
    page.set_default_timeout(30000)
    page.set_viewport_size({"width": 1280, "height": 720})
    page.goto(url + "&example=DDR5%20server%20heatsink")
    page.locator(".studio-navigation [data-view=materials]").click()
    page.locator('.cad[data-regions="5"]').wait_for()
    rows = page.locator(".material-regions button")
    spreaders = rows.filter(has_text="Heat spreaders")
    spreaders.click()
    k = page.get_by_label("Thermal k", exact=True)
    assert k.input_value() == "390"
    page.mouse.click(545, 290)
    assert rows.first.get_attribute("aria-pressed") == "true"
    assert k.input_value() == "175"
    page.get_by_role("button", name="Material library", exact=True).click()
    page.get_by_label("Search materials").fill("Copper")
    page.get_by_role("button", name="Assign to Cooling fins").click()
    assert k.input_value() == "401"
    spreaders.click()
    assert k.input_value() == "390"
    page.evaluate("""() => {
        const cad = document.querySelector(".cad");
        window.materialFrames = [];
        new MutationObserver(() => window.materialFrames.push(cad.dataset.regions))
            .observe(cad, {attributes:true, attributeFilter:["data-regions"]});
    }""")
    k.fill("45")
    k.press("Enter")
    page.wait_for_function("window.materialFrames.length > 0")
    assert set(page.evaluate("window.materialFrames")) == {"5"}
    with page.expect_download() as save:
        page.get_by_title("Save 3D project", exact=True).click()
    archive = tmp_path / "materials.ofem"
    save.value.save_as(archive)
    page.goto(url.split("?")[0])
    page.locator("input[type=file]").first.set_input_files(archive)
    page.locator(".studio-navigation [data-view=materials]").click()
    spreaders.click()
    assert k.input_value() == "45"
    rows.first.click()
    assert k.input_value() == "401"
    page.locator(".bar .primary").click()
    page.locator('[data-result-field="Temperature"]').wait_for()
    page.get_by_role("tab", name="Measure", exact=True).click()
    peak = page.get_by_text("Peak above sink", exact=True).first.locator("..")
    # Independent medium-grid solve with k = 401 for fins and 45 for spreaders.
    assert float(peak.locator("b").inner_text().split()[0]) == pytest.approx(9.34378, rel=1e-4)


@pytest.mark.parametrize(
    "name,coarse",
    [
        ("DDR5 server heatsink", "21,702"),
        ("Raspberry Pi 5 cooler study", "3,000"),
        ("Stellarator blanket cooling", "13,500"),
        ("Ada robotic hand", "6,374"),
        ("Webb mirror thermal drift", "5,337"),
        ("Antonius violin plate", "9,468"),
        ("Rover motor board trace", "6,909"),
        ("Motorcycle wind tunnel", "4,884"),
    ],
)
def test_fitted_inspectors(page, name, coarse):
    """Fixed geometry uses the same inspector and mesh control paths as editable volumes."""
    page.set_default_timeout(45000)
    page.goto(url + "&example=" + name.replace(" ", "%20"))
    inspector = page.locator(".studio-inspector:visible")
    inspector.locator(".geometry-card").wait_for()
    assert not inspector.locator(".geometry-card p, .geometry-card a[href]").count()
    assert inspector.locator(".add3").is_disabled()
    assert inspector.get_by_label("Size x", exact=False).first.is_disabled() == (name == "Motorcycle wind tunnel")
    page.locator(".studio-navigation [data-view=physics]").click()
    inspector.get_by_text("Active physics", exact=True).wait_for()
    assert inspector.get_by_role("button", name="Change physics").is_enabled() == (name == "Ada robotic hand")
    if name.startswith(("Webb", "Rover")):
        inspector.get_by_role("button", name="Boundaries").click()
        inspector.get_by_label("Heat sink temperature", exact=True).wait_for()
        assert not inspector.get_by_role("group", name="Apply boundary to").count()
    page.locator(".studio-navigation [data-view=mesh]").click()
    density = inspector.get_by_role("group", name="Mesh density")
    density.get_by_role("button", name="Coarse").click()
    inspector.locator(".mesh-footer").get_by_text(coarse + " tetrahedra", exact=True).wait_for()
    available = density.locator('button:not([aria-disabled="true"]):enabled')
    available.first.wait_for()
    levels = available.all_inner_texts()
    # Fitted designs expose five densities. A RAM limit can block the finer meshes.
    assert density.locator("button").all_inner_texts() == ["Coarse", "Medium", "Fine", "Extra Fine", "Ultra Fine"]
    assert levels[:3] == ["Coarse", "Medium", "Fine"]
    for button in density.locator('button[aria-disabled="true"]').all():
        assert "limit" in button.get_attribute("aria-description").lower()
    inspector.locator(".mesh-advanced > summary").click()
    inspector.get_by_label("Available RAM share", exact=True).wait_for()
    assert not inspector.get_by_label("Target spacing", exact=True).count()


def test_guided_inspectors(page):
    """Exercise all guided tabs and solve through the standard workspace action."""
    page.set_default_timeout(45000)
    page.goto(url.split("?")[0] + "?example=EME%20cavity")
    inspector = page.locator(".studio-inspector:visible")
    inspector.locator(".geometry-card").get_by_label("Preset", exact=True).wait_for()
    for tab, label in [("physics", "Wavelength"), ("materials", "Core index"), ("study", "Target index")]:
        page.locator(f".studio-navigation [data-view={tab}]").click()
        inspector.get_by_label(label, exact=True).wait_for()
    page.locator(".studio-navigation [data-view=mesh]").click()
    density = inspector.get_by_role("group", name="Mesh density")
    density.get_by_role("button", name="Coarse").click()
    inspector.locator(".mesh-advanced > summary").click()
    assert inspector.get_by_label("Resolution", exact=True).input_value() == "6"
    density.get_by_role("button", name="Medium").click()
    page.locator(".bar .primary").click()
    inspector.get_by_text("90.14%", exact=True).wait_for()
    inspector.get_by_role("button", name="Pin profile").click()
    inspector.get_by_role("button", name="Unpin").wait_for()


def test_aircraft_flow_uses_airframe_boundary(page):
    """A fitted obstacle must not implicitly select the motorcycle reference."""
    references = []
    page.on("request", lambda request: references.append(request.url) if "motorBike.obj" in request.url else None)
    page.goto(url + "&example=Faceted%20aircraft%20scatterer")
    page.locator("[data-view=physics]").click()
    page.get_by_role("button", name="Change physics").click()
    page.get_by_role("group", name="Available physics").get_by_role("button", name="3D fluid flow").click()
    page.locator(".bar .primary").click()
    page.locator(".studio-navigation [data-view=result][aria-pressed=true]").wait_for(timeout=90000)
    if not page.locator(".flow-scene").count():
        page.get_by_role("button", name="Streamlines", exact=True).first.click()
    page.locator(".flow-scene canvas").wait_for()
    assert int(page.locator(".flow-scene").get_attribute("data-lines")) > 0
    assert not page.get_by_role("button", name="Show solver boundary").count()
    assert not references


def test_motorbike(page):
    """Compare the OpenFOAM reference with the actual wall of the solved air domain."""
    page.set_default_timeout(60000)
    page.goto(url.split("?")[0] + "?example=Motorcycle%20wind%20tunnel&volume=1")
    page.locator('[data-reference="ready"]').wait_for()
    page.locator(".bar .primary").click()
    scene = page.locator('.flow-scene[data-reference="ready"]')
    scene.wait_for(timeout=90000)
    assert int(scene.get_attribute("data-lines")) > 0
    page.get_by_role("button", name="Show solver boundary").click()
    page.locator('.flow-scene[data-reference="mesh"]').wait_for()
    page.get_by_role("button", name="Surface", exact=True).click()
    select_plot_field(page, "Pressure")
    page.locator('[data-result-field="Pressure"]').wait_for()


@pytest.fixture
def errors():
    """Fail the responsible scenario on uncaught client errors."""
    messages = []
    yield messages
    assert not messages, messages


@pytest.fixture
def page(*, browser, errors):
    """Isolate local storage, locale and viewport between scenarios."""
    with browser.new_context(locale="nl-NL") as context:
        page = context.new_page()
        assert page.evaluate("(1.5).toLocaleString()") == "1,5"
        page.set_default_timeout(10000)
        page.on("pageerror", lambda error: errors.append(str(error)))
        yield page


@pytest.fixture(scope="session")
def demo_bundle(tmp_path_factory):
    """Build the archived demos separately, without changing the shipped assets."""
    output = tmp_path_factory.mktemp("demo-assets")
    subprocess.run(
        ["node", "build.mjs", "--demo-tests"], cwd="frontend", check=True,
        env={**os.environ, "STUDIO_OUT": str(output)},
    )
    return output


@pytest.fixture
def demo_assets(page, demo_bundle):
    """Serve the demo bundle only to the browser context exercising archived features."""
    page.context.route("**/assets/app.js", lambda route: route.fulfill(path=demo_bundle / "app.js"))
    page.context.route("**/assets/app.css", lambda route: route.fulfill(path=demo_bundle / "app.css"))


@pytest.fixture(scope="session")
def catalog_studies():
    """Read the study definitions used in the packaged gallery."""
    source = Path(__file__).resolve().parents[1] / "frontend" / "src"
    models = json.loads((source / "generated-examples.json").read_text())
    studies = json.loads((source / "generated-studies.json").read_text())
    studies.extend(study for model in models.values() for study in model["studies"])
    return {"/?study=" + study["id"]: study["plan"] for study in studies}


def test_study_gallery(*, page, catalog_studies):
    """Every public study opens in the editor builder, including after following an old link."""
    base = url.split("?")[0]
    requests = []
    page.on("request", lambda request: requests.append(request.url))
    page.goto(base + "?experiment=sheath")
    page.wait_for_url(base + "?gallery=studies")
    key = "ofem:saved-study:archived"
    payload = json.dumps({"source": {"format": "preset", "id": "sheath", "name": "Archived"}})
    page.evaluate("([key,value]) => localStorage.setItem(key,value)", [key, payload])
    page.reload()
    cards = page.locator(".study-card")
    cards.first.wait_for()
    assert not page.locator(".experiment-card, .experiment-page, .saved-study, .study-library [role=alert]").count()
    links = cards.evaluate_all("cards => cards.map(c => c.getAttribute('href'))")
    assert sorted(links) == sorted(catalog_studies)
    for card, link in zip(cards.all(), links, strict=True):
        caption = card.locator(".caption").inner_text()
        samples = int(caption.split()[-2])
        plan = catalog_studies[link]
        expected = (
            plan["draws"] if plan.get("strategy") or plan["method"] == "Monte Carlo"
            else math.prod(axis["count"] for axis in plan["axes"])
        )
        assert samples == expected
        card.click()
        builder = page.get_by_role("dialog", name="Study builder")
        builder.get_by_text(f"· {samples} samples", exact=False).wait_for()
        assert not builder.get_by_role("button", name="Examples", exact=True).count()
        assert builder.locator(".studio-home img").evaluate("img => img.decode().then(() => img.naturalWidth > 0)")
        assert builder.get_by_role("button", name="Start run").is_enabled()
        builder.get_by_role("heading", name="Measurements", exact=True).wait_for()
        model_views = [plot.get("view", {}) for plot in plan.get("plots", []) if plot.get("widget") == "Model"]
        if model_views and all(view.get("mode") == "Field" for view in model_views):
            # Field-only layouts have no geometry pane until a sample is solved.
            waiting = builder.locator(".study-view-empty")
            assert waiting.locator("strong").all_text_contents() == [view["field"] for view in model_views]
            assert waiting.get_by_text("Appears automatically when samples finish.", exact=True).count() == len(model_views)
        else:
            if plan.get("plots") and not model_views:
                # Chart-only dashboards expose the model through the Samples view.
                builder.get_by_role("button", name="Samples", exact=True).click()
            builder.locator(".cad canvas" if "3D" in caption else ".variant-preview").wait_for()
        assert not builder.locator(".system-figure").count()
        builder.get_by_role("button", name="Return to gallery").click()
        builder.wait_for(state="hidden")
    assert not any(path.endswith("/api/devices") for path in requests)
    page.get_by_label("Import study file").set_input_files(
        {"name": "old.ofstudy", "mimeType": "application/json", "buffer": payload.encode()}
    )
    page.get_by_text("Open a study created from a 2D or 3D editor model.").wait_for()
    assert page.evaluate("key => localStorage.getItem(key)", key) == payload
    page.goto(base + "?study=thermal-vias")
    assert builder.locator(".study-inspector").is_visible()
    builder.get_by_role("button", name="Edit study", exact=True).click()
    results = builder.get_by_role("button", name="Expand results", exact=True)
    model = builder.get_by_role("button", name="Expand model", exact=True)
    slot = builder.locator(".plot-slot").first
    slot.get_by_title("Fullscreen").click()
    assert slot.get_attribute("data-full") == "true"
    page.keyboard.press("Escape")
    assert slot.get_attribute("data-full") == "false"
    builder.locator(".run-plan").wait_for()
    builder.locator(".study-cad").wait_for()
    for panel in ("Parameters", "Monitors"):
        button = builder.get_by_role("button", name=panel, exact=True)
        button.click()
        assert not builder.get_by_role("heading", name=panel, exact=True).is_visible()
        button.click()
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Start run").click()
    builder.get_by_text("Completed 21 samples").wait_for(timeout=90000)
    builder.get_by_role("button", name="Samples", exact=True).click()
    assert builder.locator(".study-series circle").count() == 21
    builder.get_by_label("Via 1 · X preview").fill("0.5")
    builder.get_by_text("Sample 11 / 21").wait_for()
    builder.get_by_role("button", name="Previous sample").click()
    builder.get_by_text("Sample 10 / 21").wait_for()
    builder.get_by_role("button", name="Next sample").click()
    assert builder.locator("tbody tr").count() == 21
    for width in (1024, 1152, 1280):
        page.set_viewport_size({"width": width, "height": 800})
        assert builder.evaluate("el => el.scrollWidth <= el.clientWidth")
        results.click()
        assert not builder.locator(".study-cad").is_visible()
        assert builder.locator(".study-table").is_visible()
        builder.get_by_role("button", name="Restore results", exact=True).click()
        model.click()
        assert builder.locator(".study-cad").is_visible()
        assert not builder.locator(".study-table").is_visible()
        builder.get_by_role("button", name="Restore model", exact=True).click()
        assert builder.locator(".study-cad").is_visible()
        assert builder.locator(".study-table").is_visible()
        assert builder.get_by_text("Sample 11 / 21").is_visible()


def test_study_jobs(*, page):
    """Continue outside the editor, compare runs, reuse readings and apply a failure threshold."""
    page.goto(url.split("?")[0] + "?study=current-bottleneck")
    builder = page.locator(".study-builder")
    builder.get_by_role("button", name="Edit study", exact=True).click()
    builder.get_by_label("Samples", exact=True).fill("4")
    builder.get_by_label("Samples", exact=True).blur()
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Start run").click()
    builder.get_by_role("button", name="Return to gallery").click()
    page.locator('[href="/?study=current-bottleneck"]').click()
    builder.get_by_role("button", name="Runs", exact=True).click()
    builder.get_by_text("Completed · 4/4").wait_for(timeout=60000)
    page.once("dialog", lambda dialog: dialog.accept())
    builder.get_by_role("button", name="Reproduce").click()
    assert builder.get_by_label("Samples", exact=True).input_value() == "4"
    builder.get_by_text("Execution ·", exact=False).first.click()
    builder.get_by_label("Reuse matching readings").check()
    sockets = []
    page.on("websocket", lambda socket: sockets.append(socket.url))
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Start run").click()
    builder.get_by_role("button", name="Runs", exact=True).click()
    builder.locator(".run-inspection").get_by_text("Reused 4 readings").wait_for()
    assert not sockets
    builder.get_by_role("button", name="Compare with selected run", exact=True).last.click()
    builder.get_by_text("Matching inputs · Δ 0", exact=False).wait_for()
    assert builder.locator(".study-dashboard").is_visible()
    builder.get_by_role("button", name="Clear", exact=True).click()
    page.goto(url.split("?")[0] + "?study=sphere-spectrum")
    builder.get_by_role("button", name="Edit study", exact=True).click()
    builder.get_by_role("button", name="Solve one sample").click()
    builder.get_by_text("Sample solved · Choose measurements").wait_for(timeout=60000)
    mismatch = float(builder.locator("tbody td").last.inner_text())
    assert ("Failed" in builder.locator("tbody").inner_text()) == (mismatch > 1)


def test_study_snapshots(*, page):
    """Queue two different definitions, then inspect each without replacing the draft."""
    page.goto(url.split("?")[0] + "?study=current-bottleneck")
    builder = page.locator(".study-builder")
    pending = []
    page.route("**/api/runtime", lambda route: pending.append(route))
    for title, count in (("Coarse", 2), ("Fine", 3)):
        builder.get_by_role("button", name="Edit study", exact=True).click()
        builder.get_by_label("Study name").fill(title)
        box = builder.get_by_label("Samples", exact=True)
        box.fill(str(count))
        box.blur()
        builder.get_by_role("button", name="Open study", exact=True).click()
        builder.get_by_role("button", name="Start run").click()
        assert builder.locator(".study-inspector").is_visible()
        assert not box.count()
        assert builder.get_by_label("Run progress").get_attribute("max") == str(count)
    builder.get_by_role("button", name="Edit study", exact=True).click()
    builder.get_by_label("Study name").fill("Next draft")
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Runs", exact=True).click()
    assert len(pending) == 1
    pending[0].continue_()
    page.unroute("**/api/runtime")
    for title, count in (("Coarse", 2), ("Fine", 3)):
        entry = builder.get_by_role("article", name=title)
        entry.get_by_text(f"Completed · {count}/{count}").wait_for(timeout=60000)
        entry.get_by_role("button", name="Analyze", exact=True).click()
        builder.get_by_role("button", name="Samples", exact=True).click()
        assert builder.locator("tbody tr").count() == count
        assert not builder.get_by_label("Samples", exact=True).count()
        builder.get_by_role("button", name="Runs", exact=True).click()

    builder.get_by_role("dialog", name="Runs").get_by_role("button", name="Close", exact=True).click()
    builder.get_by_role("button", name="Edit study", exact=True).click()
    assert builder.get_by_label("Study name").input_value() == "Next draft"
    assert builder.get_by_label("Samples", exact=True).input_value() == "3"


def test_study_adjoint(*, page):
    """Check that the 2D study drives a genuine port optimization and preserves its fields."""
    page.goto(url.split("?")[0] + "?study=adjoint-splitter")
    builder = page.locator(".study-builder")
    builder.get_by_role("button", name="Edit study", exact=True).click()
    builder.get_by_label("Samples", exact=True).fill("2")
    builder.get_by_label("Samples", exact=True).blur()
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Start run").click()
    builder.get_by_text("Completed 2 samples").wait_for(timeout=60000)
    builder.get_by_role("button", name="Samples", exact=True).click()
    with page.expect_download() as exported:
        builder.get_by_role("button", name="Export CSV", exact=True).click()
    rows = list(csv.DictReader(exported.value.path().read_text().splitlines()))
    assert len(rows) == 2
    for row in rows:
        assert float(row["Final loss"]) < float(row["Initial loss"])
        assert float(row["Mean fill (%)"]) <= float(row["Fill cap %"]) + 1e-6
    builder.get_by_label("Model view", exact=True).select_option("Field")
    builder.get_by_role("button", name="Compute missing field").click()
    builder.get_by_role("button", name="Pin field", exact=True).click()
    builder.get_by_role("button", name="Previous sample").click()
    builder.get_by_role("button", name="Compute missing field").click()
    builder.get_by_label("Subtract", exact=False).check(timeout=60000)
    builder.get_by_text("Field difference", exact=False).wait_for()


def test_study_grid_axes(*, page):
    """Inspect locked input definitions and transpose completed grid plots."""
    page.goto(url.split("?")[0] + "?study=bridge-map")
    builder = page.locator(".study-builder")
    builder.get_by_role("button", name="Edit study", exact=True).click()
    cards = builder.locator(".study-parameter")
    second = cards.nth(1).locator(".parameter-heading")
    second.click()
    for box in builder.get_by_label("Samples", exact=True).all():
        box.fill("2")
        box.blur()
    builder.get_by_label("Samples", exact=True).last.fill("3")
    builder.get_by_label("Samples", exact=True).last.blur()
    second.click()
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.evaluate("""root => {
        window.gridFrames = {};
        new MutationObserver(() => {
            const panel = root.querySelector(".plot-panel");
            const progress = root.querySelector(".analysis-tools");
            if (!panel || !progress) return;
            const count = progress.dataset.count;
            window.gridFrames[count] = [panel.dataset.kind,
                                        panel.querySelectorAll("svg polygon").length];
        }).observe(root, {childList:true, subtree:true, attributes:true});
    }""")
    pending = []
    page.route("**/api/runtime", lambda route: pending.append(route))
    output = builder.locator(".study-output")
    scroll = output.evaluate("el => {el.scrollTop = 90; return el.scrollTop}")
    with page.expect_request("**/api/runtime"):
        builder.get_by_role("button", name="Start run").click()
    assert builder.locator(".study-inspector").is_visible()
    assert output.evaluate("el => el.scrollTop") == scroll
    builder.get_by_role("button", name="Edit study", exact=True).click()
    second.click()
    assert second.get_attribute("aria-expanded") == "true"
    samples = cards.nth(1).get_by_label("Samples", exact=True)
    assert samples.is_enabled()
    samples.fill("5")
    samples.blur()
    assert builder.get_by_label("Planned sample", exact=True).locator("option:enabled").count() == 10
    second.press("Enter")
    assert second.get_attribute("aria-expanded") == "false"
    footer = builder.locator(".studio-footer")
    footer.get_by_role("button", name="Queue").click()
    footer.get_by_role("region", name="Queue").get_by_text("Queued · 0 / 6").wait_for()
    page.keyboard.press("Escape")
    assert builder.is_visible() and not footer.locator(".console").count()
    second.click()
    builder.get_by_label("Samples", exact=True).last.fill("3")
    builder.get_by_label("Samples", exact=True).last.blur()
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.locator(".plot-panel").first.wait_for()
    assert pending
    for route in pending:
        route.continue_()
    page.unroute("**/api/runtime")
    builder.locator('.analysis-tools[data-count="6"]').get_by_text("Completed", exact=False).wait_for(timeout=60000)
    panel = builder.locator(".plot-panel").first
    frames = page.evaluate("window.gridFrames")
    assert frames["1"] == ["Surface", 0]
    assert frames["4"] == frames["5"] == ["Surface", 1]
    assert frames["6"] == ["Surface", 2]
    assert panel.locator("svg circle, svg text, svg polyline").count() == 0
    assert "Peak temperature (K)" in panel.locator("polygon title").first.text_content()
    footer.get_by_role("button", name="Diagnostics").click()
    assert "tetrahedra" in footer.get_by_role("region", name="Diagnostics").inner_text()
    footer.get_by_role("button", name="Minimize Diagnostics").click()
    panel.locator("polygon").first.hover()
    assert "Peak temperature (K)" in footer.locator(".context-help").inner_text()
    with page.expect_download() as exported:
        panel.get_by_role("button", name="SVG").click()
    svg = exported.value.path().read_text()
    assert svg.count("<polygon") == 2 and "<circle" not in svg and "<text" not in svg
    assert not builder.locator(".study-map").count()
    assert panel.locator("svg").bounding_box()["height"] <= 220
    builder.get_by_role("button", name="Plot controls", exact=True).click()
    panel.get_by_role("button", name="Expand", exact=True).click()
    assert panel.locator("svg").bounding_box()["height"] > 220
    panel.get_by_role("button", name="Compact", exact=True).click()
    x = panel.get_by_label("Plot X")
    y = panel.get_by_label("Plot Y")
    assert x.locator("option").count() == y.locator("option").count() == 2
    for kind in ("Surface", "Heatmap", "Contour"):
        panel.get_by_label("Plot type").select_option(kind)
        marks = {"Surface": "svg polygon", "Heatmap": "svg g > rect[shape-rendering]", "Contour": "svg circle"}[kind]
        x.select_option("voltage")
        assert y.input_value() == "Neck · Y"
        assert panel.locator(marks).count() == (2 if kind == "Surface" else 6)
        y.select_option("voltage")
        assert x.input_value() == "Neck · Y"
        panel.get_by_label("Plot reading").select_option("Joule power (W)")
        assert panel.locator(marks).count() == (2 if kind == "Surface" else 6)
        if kind == "Heatmap":
            assert panel.locator("..").locator(".slot-bar strong").inner_text() == "Joule power (W)"
            labels = panel.locator("svg text").all_text_contents()
            assert all("…" not in label and "Heatmap" not in label for label in labels)
            assert panel.locator("svg linearGradient stop").count() > 2
            panel.get_by_label("Log scale").check()
            with page.expect_download() as exported:
                panel.get_by_role("button", name="SVG").click()
            svg = exported.value.path().read_text()
            assert "log₁₀ scale" in svg and "<linearGradient" in svg
            panel.get_by_label("Log scale").uncheck()


def test_study_activity(*, page):
    """Use the shared editor footer from both study views."""
    page.goto(url.split("?")[0] + "?study=current-bottleneck")
    builder = page.locator(".study-builder")
    footer = builder.locator(".studio-footer")
    help_text = footer.get_by_role("status", name="Context help")
    builder.get_by_role("button", name="Start run").hover()
    assert "planned samples" in help_text.inner_text()
    builder.get_by_role("button", name="Edit study", exact=True).click()
    builder.get_by_label("Dashboard layout").focus()
    assert "Arrange plots" in help_text.inner_text()
    assert "Joule heating" in footer.locator(".physics-mark").inner_text()
    builder.get_by_label("Samples", exact=True).fill("3")
    builder.get_by_label("Samples", exact=True).blur()
    builder.get_by_text("Verification ·", exact=False).click()
    builder.get_by_role("button", name="Add limit").click()
    builder.get_by_label("Threshold", exact=True).fill("300")
    builder.get_by_label("Threshold", exact=True).blur()
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Start run").click()
    builder.get_by_text("Completed 3 samples", exact=True).wait_for(timeout=60000)
    assert builder.locator(".study-inspector").is_visible()
    footer.get_by_role("button", name="Queue", exact=True).click()
    footer.get_by_text("Performance · 3 profiled samples", exact=True).click()
    assert "MiB received" in footer.get_by_role("region", name="Queue").inner_text()
    footer.get_by_role("button", name="Console").click()
    console = footer.get_by_role("region", name="Console")
    assert "Completed 3 samples" in console.inner_text()
    assert console.locator("time").count() >= 2
    builder.locator(".study-run-status").click()
    builder.get_by_role("dialog", name="Runs").get_by_role("button", name="Close", exact=True).click()
    footer.get_by_role("button", name="Diagnostics").click()
    diagnostics = footer.get_by_role("region", name="Diagnostics")
    assert "Triangle quality" in diagnostics.inner_text()
    assert "1 passed · 2 failed · 0 unchecked" in diagnostics.inner_text()
    diagnostics.get_by_role("button", name="Inspect next failed sample").click()
    assert "Sample 1" in diagnostics.inner_text() and "Triangle quality" in diagnostics.inner_text()
    assert "metrics ·" in diagnostics.inner_text()
    assert diagnostics.locator(".bins span").count() == 10
    builder.get_by_role("button", name="Samples", exact=True).click()
    assert diagnostics.is_visible()
    page.keyboard.press("Escape")
    assert not diagnostics.is_visible()
    assert builder.get_by_role("button", name="Samples", exact=True).get_attribute("aria-pressed") == "true"
    for width in (1024, 1280):
        page.set_viewport_size({"width":width, "height":800})
        assert footer.evaluate("el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().bottom <= innerHeight+1")


def test_study_dashboard_layout(*, page):
    """Design, export and run a two-panel dashboard before any sample is solved."""
    page.goto(url.split("?")[0] + "?study=current-bottleneck")
    builder = page.locator(".study-builder")
    builder.get_by_role("button", name="Edit study", exact=True).click()
    builder.get_by_label("Samples", exact=True).fill("3")
    builder.get_by_label("Samples", exact=True).blur()
    layout = builder.get_by_label("Dashboard layout")
    slots = builder.locator(".plot-slot")
    assert slots.count() == 4 and builder.locator(".study-parameter").count()
    for name, count in (("Single", 1), ("Horizontal", 2), ("Vertical", 2), ("Focus", 3), ("Grid", 4)):
        layout.select_option(name)
        assert slots.count() == count
    slots.nth(1).get_by_title("Panel settings").click()
    builder.get_by_label("Tall", exact=True).check()
    builder.get_by_label("Full row", exact=True).check()
    assert slots.nth(1).get_attribute("data-tall") == "true"
    builder.get_by_label("Full row", exact=True).uncheck()
    builder.get_by_label("Plot title").fill("Temperature")
    slots.nth(1).get_by_title("Duplicate").click()
    builder.get_by_label("Plot title").fill("Distribution")
    builder.get_by_label("Plot type").select_option("Histogram")
    builder.get_by_title("Move earlier").click()
    assert builder.get_by_label("Plot title").input_value() == "Distribution"
    slots.last.get_by_title("Remove plot").click()
    slots.last.get_by_role("button", name="Add plot").click()
    picker = builder.locator(".plot-picker")
    assert not picker.get_by_text("Heatmap", exact=True).count()
    picker.get_by_text("Solved field").click()
    assert not slots.last.get_by_label("Model view").count()
    slots.last.get_by_role("button", name="Preview fields").click()
    slots.last.get_by_label("Displayed field").wait_for(timeout=30000)
    slots.last.get_by_label("Color scale").select_option("Viridis")
    slots.first.locator(".variant-preview").wait_for()
    assert slots.last.locator(".study-legend").count()
    with page.expect_download() as exported:
        builder.get_by_role("button", name="Export study").click()
    saved = json.loads(exported.value.path().read_text())
    assert saved["layout"] == "Grid"
    assert saved["plots"][1]["tall"]
    assert saved["plots"][3]["view"]["palette"] == "Viridis"
    assert [plot["title"] for plot in saved["plots"][1:3]] == ["Temperature", "Distribution"]
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Start run").click()
    builder.get_by_text("Completed 3 samples", exact=True).wait_for(timeout=60000)
    assert slots.locator(".plot-panel svg").count() == 2
    assert not slots.last.get_by_label("Color scale").count()
    slots.last.get_by_title("Panel settings").click()
    assert slots.last.get_by_label("Color scale").input_value() == "Viridis"
    assert not slots.get_by_title("Remove plot").count()
    builder.get_by_role("button", name="Edit study", exact=True).click()
    slots.nth(1).locator("[draggable=true]").drag_to(slots.nth(2).locator(".slot-bar"))
    assert slots.nth(1).locator(".slot-bar strong").inner_text() == "Distribution"
    slots.last.get_by_title("Replace plot").click()
    picker.get_by_text("Sample table").click()
    assert builder.locator(".study-table tbody tr").count() == 3
    slots.last.locator("tbody button").first.click()
    builder.get_by_text("Sample 1 / 3").wait_for()
    page.set_viewport_size({"width": 1024, "height": 780})
    assert builder.evaluate("el => el.scrollWidth <= el.clientWidth")


def test_study_dashboard(*, page):
    """Run a custom sweep, restore a checkpoint and export reproducible results."""
    page.goto(url.split("?")[0] + "?study=current-bottleneck")
    builder = page.locator(".study-builder")
    builder.get_by_role("button", name="Edit study", exact=True).click()
    builder.get_by_role("combobox", name="Spacing", exact=True).select_option("Custom")
    values = builder.locator(".study-parameter textarea")
    values.fill("0 V, invalid")
    values.blur()
    assert values.input_value() == "0 V, invalid"
    values.fill("-2 V, 0 V, 500 mV, 2 V")
    values.blur()
    assert builder.get_by_label("Planned sample", exact=True).locator("option:enabled").count() == 4
    builder.get_by_text("Execution ·", exact=False).first.click()
    builder.get_by_label("Parallel solves").select_option("2")
    builder.get_by_text("Derived measurements ·", exact=False).click()
    builder.get_by_role("button", name="Add measurement").click()
    builder.get_by_label("Measurement name").fill("Offset from 500 K (K)")
    builder.get_by_label("Measurement formula").fill("f1 - 500")
    builder.get_by_text("Verification ·", exact=False).click()
    builder.get_by_role("button", name="Add limit").click()
    builder.get_by_label("Threshold", exact=True).fill("500")
    builder.get_by_label("Threshold", exact=True).blur()
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Start run").click()
    builder.get_by_text("Completed 4 samples").wait_for(timeout=60000)
    builder.get_by_role("button", name="Samples", exact=True).click()
    assert "Passed" in builder.locator("tbody tr").nth(1).inner_text()
    assert builder.locator("tbody tr").count() == 4
    page.reload()
    builder.get_by_role("button", name="Runs", exact=True).click()
    builder.get_by_role("button", name="Analyze", exact=True).first.click()
    builder.get_by_role("button", name="Samples", exact=True).click()
    builder.locator("tbody tr").first.wait_for()
    assert builder.locator("tbody tr").count() == 4
    builder.get_by_role("button", name="Dashboard", exact=True).click()
    panel = builder.locator(".plot-panel").first
    builder.get_by_role("button", name="Plot controls", exact=True).click()
    assert not {"Surface", "Heatmap", "Contour"}.intersection(panel.locator("option").all_text_contents())
    panel.get_by_text("Plot formula", exact=True).click()
    panel.get_by_label("Plot formula", exact=True).fill("f1 - 273.15")
    panel.get_by_label("Plot unit", exact=True).fill("°C")
    assert "°C" in panel.locator("svg").text_content()
    assert not panel.locator("[role=alert]").count()
    panel.get_by_role("button", name="Clear formula").click()
    panel.get_by_label("Plot reading").select_option("Offset from 500 K (K)")
    for kind in ("Histogram", "Box", "Pareto", "Convergence", "Parallel", "Scatter", "Line"):
        panel.get_by_label("Plot type").select_option(kind)
        assert panel.locator("svg").is_visible()
    panel.get_by_text("Overlapping markers", exact=False).wait_for()
    panel.locator("circle").first.click()
    builder.get_by_text("Sample 4 / 4").wait_for()
    panel.locator("circle").first.click()
    builder.get_by_text("Sample 1 / 4").wait_for()
    panel.get_by_label("Plot X").select_option("Left voltage")
    assert panel.locator("circle").count() == 4
    panel.get_by_label("Explore plots").click()
    workspace = page.get_by_role("dialog", name="Plot workspace")
    expect(workspace).to_contain_text("4 samples")
    expect(workspace.get_by_label("Publication preview")).to_contain_text("Left voltage")
    workspace.get_by_label("Close plot workspace").click()
    with page.expect_download() as svg:
        panel.get_by_role("button", name="SVG").click()
    assert "<polyline" in svg.value.path().read_text()
    builder.get_by_role("button", name="Report", exact=True).click()
    report = page.get_by_role("dialog", name="Study report")
    report.get_by_label("Report notes").fill("<b>test</b>")
    with page.expect_download() as html:
        report.get_by_role("button", name="HTML", exact=True).click()
    assert "&lt;b&gt;test" in html.value.path().read_text()
    with page.expect_download() as result:
        report.get_by_role("button", name="JSON", exact=True).click()
    snapshot = json.loads(result.value.path().read_text())
    assert snapshot["run"]["count"] == 4
    assert snapshot["run"]["runtime"]["engine"]
    assert snapshot["rows"][2]["point"]["Left voltage"] == 0.5
    for sample in snapshot["rows"]:
        metrics = sample["metrics"]
        assert metrics["Offset from 500 K (K)"] == pytest.approx(metrics["Peak temperature (K)"] - 500)
    with page.expect_download() as script:
        report.get_by_role("button", name="Python", exact=True).click()
    subprocess.run([sys.executable, script.value.path()], check=True, timeout=60)


def test_study_sampling(*, page):
    """Exercise high-dimensional plans, refinement and sequential sampling."""
    page.goto(url.split("?")[0] + "?study=strip-tolerance")
    builder = page.locator(".study-builder")
    builder.get_by_role("button", name="Edit study", exact=True).click()
    builder.get_by_role("button", name="Add parameter").click()
    assert builder.locator(".parameter-heading").count() == 3
    for design in ("Latin hypercube", "Sobol"):
        builder.get_by_role("combobox", name="Sampling", exact=True).select_option(design)
        assert builder.get_by_label("Planned sample", exact=True).locator("option:enabled").count() == 48
    page.goto(url.split("?")[0] + "?study=current-bottleneck")
    builder.get_by_role("button", name="Edit study", exact=True).click()
    builder.get_by_label("Samples", exact=True).fill("3")
    builder.get_by_label("Samples", exact=True).blur()
    builder.get_by_role("combobox", name="Sampling", exact=True).select_option("Adaptive sweep")
    builder.get_by_label("Budget", exact=True).fill("5")
    builder.get_by_label("Budget", exact=True).blur()
    builder.get_by_text("Verification ·", exact=False).click()
    builder.get_by_label("Mesh check per sample").check()
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Start run").click()
    builder.get_by_text("Completed 5 samples").wait_for(timeout=60000)
    builder.get_by_role("button", name="Samples", exact=True).click()
    assert len(set(builder.locator("tbody tr td:nth-child(3)").all_text_contents())) == 5
    assert "Unchecked" not in builder.locator("tbody").inner_text()


def test_study_insights(*, page, catalog_studies):
    """Preview real inputs, resume a partial sweep and compare readings by original sample ID."""
    base = url.split("?")[0]
    page.goto(base + "?gallery=studies")
    page.get_by_label("Study filter").select_option(label="Design grid")
    links = page.locator(".study-card").evaluate_all("cards => cards.map(c => c.getAttribute('href'))")
    assert sorted(links) == sorted(link for link, plan in catalog_studies.items() if plan["method"] == "Design grid")
    page.get_by_label("Search examples").fill("joule power")
    page.locator('.study-card[href="/?study=bridge-map"]').click()
    builder = page.locator(".study-builder")
    builder.get_by_role("button", name="Edit study", exact=True).click()
    headers = builder.locator(".parameter-heading")
    assert headers.first.get_attribute("aria-expanded") == "true"
    assert headers.last.get_attribute("aria-expanded") == "false"
    headers.first.press("Enter")
    assert builder.get_by_role("combobox", name="Parameter 1", exact=True).count() == 0
    assert builder.get_by_role("button", name="Preview study").count() == 0
    planned = builder.get_by_label("Planned sample", exact=True)
    planned.select_option("24")
    assert planned.locator("option").count() == 25
    assert builder.get_by_role("slider").evaluate_all("els => els.map(el => +el.value)") == [0.7, 3]
    page.goto(base + "?study=strip-tolerance")
    builder.get_by_role("button", name="Edit study", exact=True).click()
    draws = planned.locator("option").all_text_contents()
    page.reload()
    builder.get_by_role("button", name="Edit study", exact=True).click()
    planned.wait_for()
    assert draws == planned.locator("option").all_text_contents()
    # Hold the third request open until Pause closes it, even on a fast local solver.
    sockets = []
    waiting = True

    def interrupt_batch(socket):
        sockets.append(socket.url)
        if waiting and len(sockets) >= 3:
            socket.on_message(lambda message: None)
        else:
            socket.connect_to_server()

    page.route_web_socket("**/api/run", interrupt_batch)
    page.goto(base + "?study=current-bottleneck")
    builder.get_by_role("button", name="Edit study", exact=True).click()
    builder.get_by_label("Samples", exact=True).fill("5")
    builder.get_by_label("Samples", exact=True).blur()
    builder.get_by_label("Planned sample positions").click()
    assert planned.input_value() == "2"
    assert builder.get_by_role("slider").input_value() == "0"
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Start run").click()
    builder.get_by_role("button", name="Runs", exact=True).click()
    builder.get_by_label("Latest readings").locator("dd").first.wait_for(timeout=30000)
    builder.locator(".study-runs-view").get_by_role("button", name="Pause").click()
    resume = builder.get_by_role("button", name="Resume")
    resume.wait_for()
    builder.get_by_role("dialog", name="Runs").get_by_role("button", name="Close", exact=True).click()
    builder.get_by_role("button", name="Samples", exact=True).click()
    retained = builder.locator("tbody tr").all_inner_texts()
    builder.get_by_role("button", name="Runs", exact=True).click()
    waiting = False
    sockets.clear()
    resume.click()
    builder.locator(".run-inspection").get_by_text("Completed 5 samples").wait_for(timeout=60000)
    builder.get_by_role("dialog", name="Runs").get_by_role("button", name="Close", exact=True).click()
    builder.get_by_role("button", name="Samples", exact=True).click()
    assert len(sockets) == 5 - len(retained)
    original = builder.locator("tbody tr").all_inner_texts()
    assert original[:len(retained)] == retained
    builder.get_by_role("button", name="Lowest", exact=False).click()
    builder.get_by_text("Sample 3 / 5").wait_for()
    builder.locator(".sample-comparison summary").click()
    builder.get_by_role("button", name="Expand model").click()
    builder.get_by_role("button", name="Restore model").click()
    changes = builder.locator(".comparison-grid b")
    assert changes.first.is_visible()
    assert float(changes.first.inner_text()) == 2
    delta = float(changes.nth(1).inner_text())
    assert delta < 0
    builder.get_by_role("button", name="Swap samples").click()
    assert float(changes.nth(1).inner_text()) == pytest.approx(-delta)
    page.set_viewport_size({"width": 1024, "height": 780})
    assert builder.locator(".comparison-grid").evaluate("el => el.scrollWidth <= el.clientWidth")
    builder.get_by_label("Sort samples").select_option("low")
    assert builder.locator("tbody tr").first.inner_text() == original[2]
    builder.locator("tbody button").first.click()
    assert builder.locator("tbody tr").first.get_attribute("aria-selected") == "true"
    with page.expect_download() as exported:
        builder.get_by_text("Export CSV").click()
    assert [float(line.split(",")[0]) for line in exported.value.path().read_text().splitlines()[1:]] == [-2, -1, 0, 1, 2]
    builder.get_by_role("button", name="Edit study", exact=True).click()
    builder.get_by_label("Samples", exact=True).fill("3")
    builder.get_by_label("Samples", exact=True).blur()
    assert not resume.count() and not builder.locator("tbody").count()
    assert planned.locator("option").count() == 3


def test_small_study_variations(*, page):
    """Keep tiny changes near a nonzero offset in proportion and preserve the original readings."""
    page.goto(url.split("?")[0] + "?study=current-bottleneck")
    builder = page.get_by_role("dialog", name="Study builder")
    builder.get_by_role("button", name="Edit study", exact=True).click()
    builder.get_by_label("Samples", exact=True).fill("3")
    builder.get_by_label("Samples", exact=True).blur()
    builder.get_by_role("checkbox", name="Field monitor", exact=True).check()
    builder.get_by_label("Expression", exact=True).fill("1 + f1 * 1e-12")
    builder.get_by_role("combobox", name="Measure", exact=True).select_option("Maximum")
    builder.get_by_role("combobox", name="Monitor", exact=True).select_option("Field monitor")
    builder.get_by_role("button", name="Solve one sample").click()
    builder.get_by_text("Sample solved · Choose measurements").wait_for(timeout=60000)
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Start run").click()
    builder.get_by_text("Completed 3 samples").wait_for(timeout=60000)
    builder.get_by_role("button", name="Samples", exact=True).click()
    ticks = builder.locator('.study-series text[text-anchor="end"]')
    assert len(set(ticks.all_text_contents())) == 3
    points = builder.locator(".study-series circle")
    y = points.evaluate_all("nodes => nodes.map(n => n.cy.baseVal.value)")
    assert max(y) - min(y) < 1
    table = builder.locator("tbody").inner_text()
    builder.get_by_text("Show changes from sample 1").click()
    y = points.evaluate_all("nodes => nodes.map(n => n.cy.baseVal.value)")
    assert max(y) - min(y) > 100
    assert builder.locator("tbody").inner_text() == table
    builder.get_by_text("Show absolute values").click()
    assert len(set(ticks.all_text_contents())) == 3


@pytest.mark.parametrize("dimension", [2, 3])
def test_study_builder(*, page, dimension):
    """Preserve sampled inputs in independent project and gallery copies."""
    base = url.split("?")[0]
    page.goto(base + ("?volume&example=Thermal%20vias" if dimension == 3 else "?example=Current%20bottleneck"))
    with page.expect_popup() as popup:
        page.get_by_role("button", name="Create study", exact=True).click()
    designer = popup.value
    assert not page.locator(".study-builder").count()
    builder = designer.locator(".study-builder")
    builder.get_by_role("button", name="Open study", exact=True).wait_for()
    assert not builder.get_by_role("button", name="Start run").count()
    builder.get_by_label("Study name").fill("Probe sweep")
    if dimension == 3:
        canvas = builder.locator(".cad canvas")
        assert canvas.evaluate("el => el.clientWidth > 300 && el.clientHeight > 160")
        builder.get_by_role("combobox", name="Parameter 1", exact=True).select_option(label="Via 1 · X")
    else:
        builder.locator(".variant-preview").wait_for()
    slot = builder.locator(".plot-slot").first
    slot.get_by_title("Replace plot").click()
    builder.locator(".plot-picker").get_by_text("Mesh", exact=True).click()
    slot.get_by_role("button", name="Preview mesh").click()
    cells = "tetrahedra" if dimension == 3 else "triangles"
    builder.locator("small").filter(has_text="nodes ·").filter(has_text=cells).wait_for(timeout=30000)
    if dimension == 3:
        builder.get_by_title("Look along z", exact=True).click()
    else:
        builder.get_by_role("button", name="Zoom in").click()
    slot.get_by_title("Replace plot").click()
    builder.locator(".plot-picker").get_by_text("Solved field", exact=True).click()
    builder.get_by_label("Samples", exact=True).fill("2")
    builder.get_by_label("Samples", exact=True).blur()
    builder.get_by_role("checkbox", name="Field monitor", exact=True).check()
    builder.get_by_label("Expression", exact=True).fill("f1 * 0 + 2")
    builder.get_by_role("combobox", name="Measure", exact=True).select_option("Mean")
    builder.get_by_role("combobox", name="Monitor", exact=True).select_option("Field monitor")
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Start run").click()
    builder.get_by_text("Completed 2 samples").wait_for(timeout=60000)
    if dimension == 3:
        slot.get_by_title("Panel settings").click()
        slot.get_by_label("Field display").select_option("Surface")
        marker = slot.get_by_label("Domain maximum")
        assert not marker.is_checked()
        marker.check()
        slot.get_by_text("Max ·", exact=False).wait_for()
        marker.uncheck()
        slot.get_by_text("Max ·", exact=False).wait_for(state="detached")
    builder.get_by_role("button", name="Samples", exact=True).click()
    assert builder.locator("tbody tr").count() == 2
    assert float(builder.locator("tbody td").last.inner_text()) == pytest.approx(2)
    builder.get_by_label("Model view", exact=True).select_option("Field")
    if dimension == 3:
        builder.get_by_title("Look along z", exact=True).click()
    else:
        builder.get_by_role("button", name="Zoom in").click()
    field = builder.get_by_label("Displayed field")
    field.wait_for()
    assert field.locator("option").count() >= 1
    field.select_option(index=0)
    builder.get_by_label("Mesh overlay").check()
    if dimension == 3:
        builder.get_by_label("Section normal").select_option(label="Y")
        builder.get_by_label("Section position").fill("0.4")
        builder.locator(".scene-view canvas").wait_for()
    else:
        builder.locator(".study-legend").wait_for()
    builder.locator("tbody button").first.click()
    assert builder.locator("tbody tr").first.get_attribute("aria-selected") == "true"
    field.wait_for(timeout=30000)
    assert not builder.get_by_role("button", name="Compute missing field").count()
    assert builder.locator("tbody tr").count() == 2
    builder.get_by_role("button", name="Edit study", exact=True).click()
    builder.get_by_role("button", name="Keep in project").click()
    builder.get_by_text("Study kept", exact=False).wait_for()
    builder.get_by_role("button", name="Publish to gallery").click()
    builder.get_by_text("Saved in this browser", exact=False).wait_for()
    with designer.expect_download() as exported:
        builder.get_by_role("button", name="Export study").click()
    with TemporaryDirectory() as folder:
        study = Path(folder) / "probe.ofstudy"
        exported.value.save_as(study)
        builder.get_by_role("button", name=f"Back to {dimension}D editor").click()
        assert page.locator("[data-view=design]").get_attribute("aria-pressed") == "true"
        with page.expect_download() as save:
            page.get_by_title("Save project" if dimension == 2 else "Save 3D project", exact=True).click()
        archive = Path(folder) / "probe.ofem"
        save.value.save_as(archive)
        payload = json.loads(gzip.decompress(archive.read_bytes()))
        plans = payload["state"]["plans"]
        built_in = "Via width and peak temperature" if dimension == 3 else "Voltage and bridge temperature"
        assert [plan["title"] for plan in plans] == [built_in, "Probe sweep"]
        view = plans[1]["view"]
        assert view["mode"] == "Field" and view["overlay"]
        if dimension == 3:
            assert view["camera"] == "z" and view["axis"] == 1 and view["position"] == 0.4
            assert view["pose"]["eye"]["z"] > 2
        else:
            assert view["zoom"] == 1.25
        page.goto(base)
        page.locator("input[type=file]").first.set_input_files(archive)
        with page.expect_popup() as popup:
            page.get_by_role("button", name="Create study", exact=True).click()
        designer = popup.value
        assert not page.locator(".study-builder").count()
        builder = designer.locator(".study-builder")
        builder.get_by_role("button", name="Open study", exact=True).wait_for()
        assert not builder.get_by_role("button", name="Start run").count()
        builder.get_by_label("Project studies").select_option(label="Probe sweep")
        assert builder.get_by_label("Samples", exact=True).input_value() == "2"
        designer.close()
        builder = page.locator(".study-builder")
        page.goto(base + "?gallery=studies")
        page.locator(".saved-study").get_by_text("Open study").click()
        builder.get_by_role("button", name="Edit study", exact=True).click()
        assert builder.get_by_label("Expression", exact=True).input_value() == "f1 * 0 + 2"
        builder.get_by_role("button", name="← Back").click()
        page.get_by_label("Import study file").set_input_files(study)
        assert builder.get_by_label("Study name").input_value() == "Probe sweep"
        assert "Solved field" in builder.locator(".plot-slot").first.inner_text()


@pytest.mark.usefixtures("demo_assets")
def test_study_preset(*, page):
    """Run a bounded design grid, verify its exported readings and reject invalid bounds."""
    page.goto(url.split("?")[0] + "?gallery=studies")
    page.get_by_role("button", name="Edit study · Mach–Zehnder interferometer").click()
    builder = page.locator(".study-builder")
    builder.get_by_text("Fixed inputs", exact=False).click()
    builder.get_by_label("Wavelength · nm", exact=True).fill("1510")
    builder.get_by_label("Wavelength · nm", exact=True).blur()
    with page.expect_download() as exported:
        builder.get_by_role("button", name="Export study").click()
    assert json.loads(exported.value.path().read_text())["fixed"]["y"] == 1510
    builder.get_by_role("combobox", name="Study type", exact=True).select_option("Design grid")
    builder.locator(".parameter-heading").last.click()
    assert builder.get_by_role("combobox", name="Parameter 2", exact=True).is_visible()
    for box in builder.get_by_label("Samples", exact=True).all():
        box.fill("2")
        box.blur()
    header = builder.locator(".parameter-heading").last
    header.click()
    assert "2 samples · Linear" in builder.locator(".parameter-scale").last.inner_text()
    header.click()
    assert builder.get_by_label("Samples", exact=True).last.input_value() == "2"
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Start run").click()
    builder.get_by_text("Completed 4 samples").wait_for()
    builder.get_by_role("button", name="Samples", exact=True).click()
    assert builder.locator(".matrix button").count() == 4
    page.set_viewport_size({"width": 1024, "height": 780})
    assert builder.locator(".matrix small").evaluate_all(
        "labels => labels.length === 4 && labels.every(el => el.clientHeight <= Math.ceil(parseFloat(getComputedStyle(el).lineHeight)))"
    )
    page.set_viewport_size({"width": 1280, "height": 800})
    with page.expect_download() as csv:
        builder.get_by_text("Export CSV").click()
    assert len(csv.value.path().read_text().splitlines()) == 5
    for method in ("Optimize", "Sensitivity", "Monte Carlo"):
        builder.get_by_role("button", name="Edit study", exact=True).click()
        builder.get_by_role("combobox", name="Study type", exact=True).select_option(method)
        builder.get_by_role("button", name="Open study", exact=True).click()
        builder.get_by_role("button", name="Start run").click()
        builder.locator(".study-run-status").filter(has_text="Completed ").wait_for()
        builder.get_by_role("button", name="Samples", exact=True).click()
        if method == "Optimize":
            builder.get_by_text("Best feasible sample", exact=False).click()
        elif method == "Sensitivity":
            builder.get_by_text("Endpoint slope", exact=False).wait_for()
        else:
            samples = builder.locator("tbody").inner_text()
            builder.get_by_role("button", name="Edit study", exact=True).click()
            builder.get_by_role("button", name="Open study", exact=True).click()
            builder.get_by_role("button", name="Start run").click()
            builder.get_by_text("Completed 12 samples").wait_for()
            builder.get_by_role("button", name="Samples", exact=True).click()
            assert builder.locator("tbody").inner_text() == samples
    builder.get_by_role("button", name="Edit study", exact=True).click()
    builder.get_by_label("Maximum", exact=True).first.fill("0")
    builder.get_by_label("Maximum", exact=True).first.blur()
    assert builder.get_by_role("button", name="Open study", exact=True).is_disabled()


@pytest.mark.usefixtures("demo_assets")
def test_system_figures(*, page):
    """Check all gallery studies and each switchable specimen before a solve is needed."""
    page.goto(url.split("?")[0] + "?gallery=experiments")
    cards = page.locator(".experiment-card")
    cards.first.wait_for()
    ids = cards.evaluate_all("cards => cards.map(c => new URL(c.href).searchParams.get('experiment'))")
    assert len(ids) == 48
    cards.first.click()
    figure = page.locator(".system-figure")
    for index, key in enumerate(ids):
        if index:
            page.locator(".experiment-nav button").nth(index).click()
        assert page.locator(".experiment-nav button[aria-pressed=true]").get_attribute("data-experiment") == key
        figure.get_by_role("img").wait_for()
        assert figure.locator("figcaption b").count() == 2, key
        assert figure.locator("svg").evaluate("svg => svg.getBBox().width > 30 && svg.getBBox().height > 10"), key
        if key in ("inverse", "bands"):
            select = page.get_by_role("combobox", name="Specimen" if key == "inverse" else "Periodic cell")
            variants = set()
            for value in select.locator("option").evaluate_all("opts => opts.map(opt => opt.value)"):
                select.select_option(value)
                variants.add(figure.inner_text())
            assert len(variants) == (4 if key == "inverse" else 3)
        page.set_viewport_size({"width": 1024, "height": 780})
        assert figure.evaluate("el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth"), key
        page.set_viewport_size({"width": 1280, "height": 800})


@pytest.mark.usefixtures("demo_assets")
def test_experiment_gallery(*, page):
    """Keep filtered results when navigating between full-page studies and the gallery."""
    page.goto(url.split("?")[0])
    page.get_by_role("button", name="New 2D drawing").click()
    project_name = page.get_by_label("Project name", exact=True)
    project_name.fill("Drawing in progress")
    page.get_by_role("button", name="Workspace home").click()
    page.get_by_role("button", name="Studies", exact=True).click()
    cards = page.locator(".experiment-card")
    cards.first.wait_for()
    links = cards.evaluate_all("cards => cards.map(card => card.href)")
    assert len(set(links)) == len(links) == 48
    search = page.get_by_label("Search examples")
    search.fill("splitter")
    page.locator('a[href="/?experiment=splitter"]').click()
    page.locator(".experiment-content canvas").first.wait_for(timeout=30000)
    assert not page.locator("dialog[open]").count()
    with page.context.expect_page() as opened:
        page.get_by_role("link", name="Open experiment in new tab").click()
    other = opened.value
    other.locator(".experiment-content canvas").first.wait_for(timeout=30000)
    assert other.url == page.url
    other.close()
    page.go_back()
    assert search.input_value() == "splitter"
    assert page.get_by_role("button", name="Studies", exact=True).get_attribute("aria-pressed") == "true"
    page.go_forward()
    page.set_viewport_size({"width": 1024, "height": 720})
    page.locator('.experiment-nav button[data-experiment="analytical-mzi"]').click()
    page.locator(".response-chart").wait_for()
    assert page.url.endswith("experiment=analytical-mzi")
    assert page.locator(".experiment-page").evaluate("el => el.scrollWidth <= el.clientWidth")
    page.get_by_role("button", name="Back to gallery").click()
    assert search.input_value() == "splitter"
    page.set_viewport_size({"width": 1280, "height": 720})
    page.get_by_role("button", name="Return to editor").click()
    assert project_name.input_value() == "Drawing in progress"


@pytest.mark.usefixtures("demo_assets")
def test_archived_laboratory(*, page):
    """Exercise archived solver demos."""
    page.goto(url.split("?")[0] + "?gallery=studies")
    page.locator('a[href="/?experiment=sheath"]').click()
    capabilities = page.request.get(url.split("?")[0] + "api/devices").json()
    linked = page.context.new_page()
    linked.goto(url.split("?")[0] + "?experiment=sheath")
    linked.get_by_label("Particle time", exact=True).wait_for()
    linked.close()
    page.get_by_role("button", name="3D photonic bands").click()
    page.locator(".band-mode[aria-busy=false]").wait_for()
    page.get_by_label("Band", exact=True).select_option("3")
    page.get_by_role("button", name="|E|", exact=True).click()
    page.get_by_role("button", name="YZ", exact=True).click()
    assert "V/m" in page.locator(".band-mode").inner_text()
    for study in capabilities["laboratory"].values():
        page.get_by_role("button", name=study["title"], exact=True).click()
        canvas = page.locator(".digital-lab [aria-busy=false] canvas")
        canvas.wait_for(timeout=30000)
        assert canvas.evaluate("node => node.getBoundingClientRect().bottom <= document.querySelector('.lab-scale').getBoundingClientRect().top")
        if study["title"].startswith("Cylinder wake"):
            page.get_by_label("Wake frame").fill("12")
            page.get_by_text("Pin reference", exact=True).click()
            assert page.locator(".lab-pair canvas").count() == 2
            page.get_by_text("Clear reference", exact=True).click()
            with page.expect_download() as image:
                page.get_by_text("Figure PNG", exact=True).click()
            assert image.value.path().read_bytes().startswith(b"\x89PNG")
        if study["title"].startswith("Custom physics"):
            page.get_by_label("Reaction",exact=True).fill("-k*u")
            page.get_by_text("Reaction (1/s): -k*u",exact=False).wait_for()
        if study["title"]=="3D sheath focusing":
            if "aperture" in study["controls"]:
                instrument=page.get_by_role("group",name="Instrument settings")
                instrument.get_by_text("Optics",exact=True).click()
                assert page.get_by_label("Laser power slider",exact=True).is_visible()
                instrument.get_by_text("Flow",exact=True).click()
                with page.expect_download() as acquisition:
                    page.get_by_text("Signal CSV").click()
                assert "expected_electrons" in acquisition.value.path().read_text()
            page.get_by_label("Particle time",exact=True).fill("90")
            with page.expect_download() as events:
                page.get_by_text("Crossings CSV").click()
            assert len(events.value.path().read_text().splitlines())==28
            page.get_by_text("Optimize sheath flow").click()
            page.get_by_text("Find rates").click()
            page.get_by_text("Predicted radius",exact=False).wait_for(timeout=30000)
        if study["title"] == "Broadband polarization rotator":
            page.get_by_role("button", name="Apply optimum").click()
            canvas.wait_for(timeout=30000)
            assert page.get_by_role("button", name="Apply optimum").is_disabled()
            with page.expect_download() as spectrum:
                page.get_by_role("button", name="Export Mueller spectrum").click()
            assert len(spectrum.value.path().read_text().splitlines()) == 152
        if study["title"] == "Ring-assisted interferometer":
            page.locator(".circuit-front circle").first.wait_for()
            page.get_by_role("button", name="Apply optimum").click()
            canvas.wait_for(timeout=30000)
            assert page.get_by_role("button", name="Apply optimum").is_disabled()
        if study["title"] == "Add-drop ring filter":
            page.get_by_label("Spectrum sample").fill("4001")
            assert "1550.0025 nm" in page.locator(".lab-spectrum output").inner_text()
            with page.expect_download() as spectrum:
                page.get_by_role("button", name="Export spectrum").click()
            assert len(spectrum.value.path().read_text().splitlines()) == 8002
        metrics = page.locator(".lab-metrics").inner_text()
        page.get_by_role("button", name=study["experiment"], exact=True).click()
        canvas.wait_for(timeout=30000)
        assert metrics != page.locator(".lab-metrics").inner_text()
        if study["title"] == "Inverse-designed splitter":
            comparison = page.get_by_label("Mode power comparison")
            comparison.get_by_text("target 70%", exact=False).wait_for()
            comparison.get_by_text("Seed gradient · 6/6 checks passed").click()
            assert comparison.locator("tbody tr").count() == 6
    page.get_by_role("button", name="Heated microring").click()
    page.get_by_role("button", name="Solve spectrum").click()
    page.locator(".ring-study polygon").first.wait_for(timeout=30000)
    page.locator(".ring-study input[type=checkbox]").uncheck()
    page.get_by_role("button", name="Zoom to resonance").click(timeout=30000)
    page.get_by_role("button", name="Apply optimized gap").click()
    page.get_by_role("button", name="Solve spectrum").wait_for()
    page.get_by_role("button", name="Mach–Zehnder interferometer", exact=True).click()
    page.locator(".response-chart").wait_for()
    page.get_by_role("button", name="Back to gallery").click()


def test_guided_workspace(*, page):
    """Start from the gallery, draw in each editor and inspect a solved field."""
    page.goto(url.split("?")[0])
    page.get_by_label("Search examples").fill("unmatched")
    page.get_by_role("button", name="Learn", exact=True).click()
    assert page.locator(".home-grid > .example-entry").count() == 6
    page.get_by_role("button", name="New 2D drawing").click()
    page.locator(".first-region button").first.click()
    page.locator("#canvas").click()
    assert not page.locator(".first-region").count()
    page.goto(url + "&example=Blank%20volume")
    solids = page.locator(".geometry-card")
    solids.get_by_text("0 bodies", exact=True).wait_for()
    assert not solids.get_by_text("Add your first solid", exact=True).count()
    solids.locator(".add3").click()
    solids.locator(".addlist3").get_by_role("button", name="Box", exact=True).click()
    solids.get_by_text("1 body", exact=True).wait_for()
    page.goto(url + "&example=Melting%20fuse%20film")
    page.locator("[data-view=materials]").click()
    page.get_by_role("button", name="Material library", exact=True).click()
    page.get_by_label("Search materials").fill("Copper")
    assert "401" in page.locator(".property-preview").first.inner_text()
    page.get_by_label("Close dialog").click()
    page.locator("[data-view=study]").click()
    advanced = page.locator(".advanced-settings")
    assert advanced.get_attribute("open") is None
    advanced.locator("summary").click()
    assert advanced.get_by_label("Worker count").is_visible()
    page.locator(".bar .primary").click()
    field = page.get_by_role("combobox", name="3D field", exact=True)
    field.wait_for(timeout=60000)
    assert not page.get_by_label("Filter fields").count()
    field.select_option(value=field.locator("option", has_text="Liquid fraction").first.get_attribute("value"))
    assert field.locator("option").count() > 5
    assert field.locator("option:checked").inner_text().startswith("Liquid fraction")


def test_gallery_collections(page):
    """Keep every model reachable, including variants with their own studies and favorites."""
    page.goto(url.split("?")[0])
    page.emulate_media(reduced_motion="reduce")
    nav = page.get_by_role("group", name="Example collections")
    cards = page.locator(".home-grid button.model")
    assert cards.count() == 12
    assert page.locator(".home-grid .model-scope").count() == 12
    assert page.locator(".home-grid .preview-check").count() == 12
    nav.get_by_text("Learn").click()
    assert cards.count() == 6
    nav.get_by_text("Benchmarks").click()
    assert cards.count() == page.locator(".home-grid .benchmark-link").count() > 0
    nav.get_by_text("Engineering").click()
    assert page.get_by_label("Turbine systems", exact=True).count() == 1
    nav.get_by_text("All examples").click()
    page.reload()
    catalog = json.loads((Path(__file__).parents[1] / "frontend/src/generated-examples.json").read_text())
    names = page.locator(".home-grid .example-entry").evaluate_all("""cards => cards.flatMap(card =>
        card.querySelector("select") ? [...card.querySelectorAll("option")].map(o => o.value)
        : [card.querySelector("strong").textContent.trim()])""")
    assert sorted(names) == sorted(set(catalog) - {"Blank volume"})
    assert page.locator(".model-family").count() == 11
    family = page.locator(".example-entry").filter(has=page.get_by_label("Turbine systems", exact=True))
    family.locator("select").select_option("Jet turbine rotor")
    src = family.locator("img").get_attribute("src")
    assert not family.locator(".attached-study").count()
    family.locator("select").select_option("Cooled turbine airfoil")
    assert family.locator("img").get_attribute("src") != src
    family.get_by_role("button", name="Favorite Cooled turbine airfoil").click()
    page.get_by_role("button", name="Favorites", exact=False).first.click()
    assert cards.count() == 1
    assert cards.locator("strong").inner_text() == "Cooled turbine airfoil"
    nav.get_by_text("Highlights").click()
    page.get_by_label("Search examples").fill("EV traction motor")
    study = page.locator(".home-grid .attached-study").first
    link = study.get_attribute("href")
    study.click()
    assert page.url.endswith(link)


def test_field_engineering_gallery(*, page):
    """Filter the engineering models and load each native field and mesh preview."""
    page.goto(url.split("?")[0])
    page.emulate_media(reduced_motion="reduce")
    topics = page.get_by_role("complementary", name="Filter by physics")
    for topic, models in {
        "Optics": ["Eight-core fiber ring", "Dual-slot refractometer", "Bonded laser interface",
                   "Telecom window coating", "Multimode nitride bus"],
        "Electromagnetics": ["Microwave post filter", "Sandwich radome panel", "Terahertz cross resonator",
                             "Coplanar signal launch", "Twin-lead cable"],
        "DC": ["DC strain gauge bridge", "DC conductivity cell", "Slotted DC busbar",
               "Staggered DC via chain", "Laser-trimmed DC resistor"],
    }.items():
        topics.get_by_role("button", name=topic).click()
        for view in ("Solution", "Geometry", "Mesh"):
            page.get_by_role("group", name="Example preview").get_by_role("button", name=view).click()
            for model in models:
                card = page.locator(".home-grid .model").filter(has_text=model)
                assert card.locator(".preview-check").count() == 1
                image = card.locator("img")
                image.scroll_into_view_if_needed()
                assert image.evaluate("async img => { await img.decode(); return img.naturalWidth > 0 }")


def test_showcase_mesh(*, page):
    """Inspect native section and volume meshes without changing the open project."""
    page.goto(url.split("?")[0])
    cards = page.locator(".showcase-strip article")
    assert cards.count() == 5
    for name in ("Thermo-optic silicon switch", "Plasmonic bowtie nanoantenna"):
        cards.filter(has_text=name).get_by_text("Inspect mesh").click()
        dialog = page.get_by_role("dialog", name=name)
        canvas = dialog.locator("canvas")
        canvas.wait_for(timeout=60000)
        original = canvas.evaluate("el => el.toDataURL()")
        dialog.get_by_text("Feature close-up").click()
        page.wait_for_function("original => document.querySelector('dialog canvas').toDataURL() !== original", arg=original)
        dialog.get_by_label("Quality", exact=True).uncheck()
        if "bowtie" in name:
            dialog.get_by_label("Section normal").select_option("0")
            dialog.get_by_text("physical tetrahedra", exact=False).wait_for()
        else:
            dialog.get_by_text("Run convergence").click()
            dialog.locator("tbody tr").nth(2).wait_for(timeout=90000)
            dialog.get_by_text("Mode splitting", exact=True).wait_for()
        page.keyboard.press("Escape")
        dialog.wait_for(state="detached")


def test_about_runtime(page):
    """Show the running versions without opening a project or changing selection."""
    page.goto(url.split("?")[0])
    versions = page.request.get(url.split("?")[0] + "api/runtime").json()
    button = page.get_by_role("button", name="About OptiFEM Studio")
    button.click()
    panel = page.get_by_role("dialog", name="OptiFEM Studio")
    panel.get_by_text("OptiFEM " + versions["engine"], exact=True).wait_for()
    assert versions["studio"] in panel.inner_text()
    assert "Martin Poinsinet de Sivry-Houle" in panel.inner_text()
    assert "Scientific-Renderer " in panel.inner_text()
    page.keyboard.press("Escape")
    panel.wait_for(state="hidden")
    assert button.evaluate("el => el === document.activeElement")


def test_home_narrow_screen(page):
    page.goto(url.split("?")[0])
    cards = page.locator(".home-create")
    for width in (320, 390, 768):
        page.set_viewport_size({"width": width, "height": 844})
        expect(cards).to_have_count(3)
        assert page.evaluate("document.body.scrollWidth <= innerWidth")
        assert cards.evaluate_all("els => els.every(el => el.getBoundingClientRect().right <= innerWidth)")
    page.get_by_role("button", name="Browse studies").click()
    expect(page.locator(".home-grid .study-card").first).to_be_in_viewport()


def test_home(*, page):
    """Exercise the public gallery and project navigation."""
    page.goto(url.split("?")[0])
    page.set_viewport_size({"width": 1920, "height": 900})
    new_drawing = page.get_by_role("button", name="New 2D drawing")
    new_drawing.click()
    page.locator("#canvas").wait_for()
    assert not page.get_by_text("Start a cross section", exact=True).count()
    close_project = page.get_by_title("Close project", exact=True)
    close_project.click()
    new_drawing.wait_for()
    assert not page.get_by_role("button", name="Return to editor").count()
    new_drawing.click()
    assert close_project.count() == 1
    project_name = page.get_by_label("Project name", exact=True)
    project_name.fill("Keep this drawing")
    page.get_by_role("button", name="New project", exact=True).click()
    assert close_project.count() == 2
    close_project.last.click()
    assert project_name.input_value() == "Keep this drawing"
    page.once("dialog", lambda dialog: dialog.dismiss())
    close_project.click()
    assert project_name.input_value() == "Keep this drawing"
    page.once("dialog", lambda dialog: dialog.accept())
    close_project.click()
    new_drawing.wait_for()
    assert not page.get_by_role("button", name="Return to editor").count()
    layout = page.locator(".home-layout")
    assert layout.evaluate("el => el.clientWidth === el.parentElement.clientWidth")
    assert page.locator(".home-grid").evaluate("el => getComputedStyle(el).gridTemplateColumns.split(' ').length >= 5")
    dimensions = page.get_by_role("group", name="Model dimension")
    for width in (1024, 1100, 1101, 1280):
        page.set_viewport_size({"width": width, "height": 720})
        sizes = page.locator(".home-create").evaluate_all("els => els.map(el => [el.offsetWidth, el.offsetHeight])")
        assert len(sizes) == 3 and all(abs(w - sizes[0][0]) <= 1 and h == sizes[0][1] for w, h in sizes)
        assert page.locator(".home-create").evaluate_all("""cards => cards.every(card => {
            const art = card.querySelector('.home-diagram').getBoundingClientRect();
            return [...card.querySelectorAll('strong, span')].every(label => {
                const text = label.getBoundingClientRect();
                return !text.width || text.right <= art.left || text.top >= art.bottom;
            });
        })"""), f"Project card artwork overlaps text at {width}px"
        top = page.locator(".home-grid").evaluate("el => el.offsetTop")
        for tab in ("2D", "3D", "Studies"):
            dimensions.get_by_role("button", name=tab, exact=True).click()
            assert page.url.endswith("?gallery=" + tab.lower())
            heights = page.locator(".home-actions button").evaluate_all("buttons => buttons.map(b => b.offsetHeight)")
            assert max(heights) - min(heights) <= 1
            assert page.locator(".home-grid").evaluate("el => el.offsetTop") == top
            assert page.locator(".home").evaluate("el => el.scrollWidth <= el.clientWidth")
    for theme in ("dark", "light"):
        colors = []
        for dimension in ("2D", "3D", "Studies"):
            tab = dimensions.get_by_role("button", name=dimension, exact=True)
            tab.click()
            page.reload()
            assert tab.get_attribute("aria-pressed") == "true"
            cards = page.locator(".home-grid .model")
            assert cards.count() > 0
            assert cards.evaluate_all("(cards, dim) => cards.every(card => card.dataset.dimension === dim)", dimension)
            color = cards.first.locator(".caption b").evaluate("el => getComputedStyle(el).color")
            launch = page.locator(f'.home-create[data-dimension="{dimension}"] .home-diagram')
            assert launch.evaluate("el => getComputedStyle(el).color") == color
            colors.append(color)
        assert len(set(colors)) == 3
        page.get_by_role("button", name="Switch theme").click()
    dimensions.get_by_role("button", name="All", exact=True).click()
    page.get_by_text("Browse studies").click()
    assert dimensions.get_by_role("button", name="Studies").get_attribute("aria-pressed") == "true"
    dimensions.get_by_role("button", name="All", exact=True).click()
    search = page.get_by_label("Search examples")
    topics = page.get_by_role("complementary", name="Filter by physics")
    assert topics.get_by_text("All physics").locator("span").inner_text() == page.locator(".home-tools [role=status]").inner_text()
    page.locator(".home-grid .model").last.scroll_into_view_if_needed()
    assert page.locator(".home-tools").bounding_box()["y"] >= 0
    topics.get_by_role("button", name="Metamaterials").click()
    assert int(topics.get_by_text("Metamaterials").locator("span").inner_text()) == page.locator(".home-grid .model").count()
    assert page.locator(".home-grid button.model:not(.experiment-card)").count() == 7
    assert page.locator('.home-grid .attached-study[href="/?study=cloak-design"]').count() == 1
    assert not page.locator(".experiment-card").count()
    search.fill("ring")
    page.get_by_text("Split-ring metamaterial", exact=True).wait_for()
    picture = page.locator(".home-grid .model img").first
    page.get_by_role("button", name="Pause previews").click()
    assert picture.evaluate("""async img => {
        await img.decode();
        return img.src.includes("split-ring-metamaterial-thumbnail.webp") &&
            !img.dataset.motion && img.naturalWidth >= img.clientWidth && img.naturalHeight >= img.clientHeight;
    }""")
    page.get_by_role("button", name="Animate previews").click()
    topics.get_by_role("button", name="All physics").click()
    search.fill("flagship")
    examples = json.loads((Path(__file__).parents[1] / "frontend/src/generated-examples.json").read_text())
    catalog_flagships = [
        name for name, example in examples.items() if example.get("mesh_reference") or example.get("refinement") or example["model"].get("windTunnel")
    ]
    matches = page.locator(".home-grid .model:not(.experiment-card)")
    assert matches.count() == 8 + len(catalog_flagships)
    for name in catalog_flagships:
        assert matches.get_by_text(name, exact=True).count() == 1
    assert not page.locator(".home-grid .experiment-card").count()
    search.fill("photonic crystals")
    page.get_by_role("button", name="3D", exact=True).click()
    topics.get_by_role("button", name="Photonics").click()
    assert page.locator(".home-grid .model").count() == 5
    search.fill("")
    topics.get_by_role("button", name="Photonic crystals").click()
    crystals = [name for name, entry in examples.items() if entry.get("kind") == "volume" and name.startswith("Photonic crystal ")]
    assert page.locator(".home-grid .model").count() == len(crystals)
    for name in crystals:
        assert page.locator(".home-grid .model").get_by_text(name, exact=True).count() == 1
    page.get_by_text("Photonic crystal woodpile", exact=True).wait_for()
    topics.get_by_role("button", name="All physics").click()
    search.fill("plume")
    page.get_by_text("Buoyant cavity", exact=True).wait_for()
    search.fill("no-such-example-9773")
    page.get_by_text("No matching examples.", exact=False).wait_for()
    page.get_by_role("button", name="Clear filters").click()


def test_graded_waveguide(*, page):
    """Edit a graded layer mesh, reopen it and solve the saved model."""
    base = url.split("?")[0]
    page.goto(base + "?example=Directional%20coupler")
    page.locator("[data-view=mesh]").click()
    page.locator(".mesh-advanced > summary").click()
    grading = page.get_by_label("Grade horizontal layers", exact=True)
    grading.click()
    page.get_by_text("24 × 14", exact=True).wait_for(timeout=20000)
    page.get_by_text("87.7 – 148 nm", exact=True).wait_for()
    growth = page.get_by_label("Row growth", exact=True)
    growth.fill("1.5")
    growth.press("Enter")
    page.get_by_text("73.7 – 166 nm", exact=True).wait_for()
    assert grading.is_checked()
    with TemporaryDirectory() as folder:
        with page.expect_download() as save:
            page.get_by_title("Save project", exact=True).click()
        destination = Path(folder) / "graded.ofem"
        save.value.save_as(destination)
        page.goto(base)
        page.locator("input[type=file]").first.set_input_files(destination)
        page.locator("[data-view=mesh]").click()
        page.locator(".mesh-advanced > summary").click()
        page.get_by_text("73.7 – 166 nm", exact=True).wait_for(timeout=20000)
        assert growth.input_value() == "1.5"
    page.locator("#solve").click()
    page.locator('[data-view=result][aria-pressed=true]').wait_for(timeout=60000)
    page.locator("[data-view=mesh]").click()
    page.locator(".mesh-advanced > summary").click()
    page.get_by_text("73.7 – 166 nm", exact=True).wait_for()
    page.get_by_role("button", name="Adaptive refinement", exact=True).click()
    growth.wait_for(state="hidden", timeout=20000)
    assert not grading.is_checked()


def test_planar_workspace(*, page):
    """Exercise planar workspace."""
    page.goto(url.split("?")[0])
    search = page.get_by_label("Search examples")
    search.fill("Current bottleneck")
    page.locator('.home-grid .model[data-dimension="2D"]').click()
    assert not page.locator("footer .node-count, footer .element-count").count()
    view_controls = page.get_by_role("group", name="Viewport controls")
    assert view_controls.get_by_role("button", name="Export", exact=True).count() == 1
    view_controls.get_by_role("button", name="Zoom in").click()
    assert view_controls.get_by_role("button", name="Fit view").inner_text() == "125%"
    view_controls.get_by_role("button", name="Fit view").click()
    section = page.locator("#canvas")
    bounds = section.bounding_box()
    center = {"x": (bounds["width"] - 325) / 2 + 6, "y": bounds["height"] / 2 - 15}
    section.click(position=center)
    page.locator('.model2 input[aria-label="Object name"]').wait_for()
    assert page.get_by_label("Object name", exact=True).input_value() == "Neck"
    bounds = section.bounding_box()
    scale = min((bounds["width"] - 325 - 86) / 3.2, (bounds["height"] - 238) / 2)
    x = bounds["x"] + center["x"] + scale * 0.4
    y = bounds["y"] + center["y"]
    page.mouse.move(x, y, steps=6)
    assert section.evaluate("el => el.style.cursor") == "ew-resize", (bounds, section.get_attribute("title"))
    page.mouse.down()
    page.mouse.move(x - scale * 0.2, y, steps=6)
    page.mouse.up()
    assert float(page.get_by_label("Width", exact=True).input_value()) < 0.8
    page.keyboard.press("Control+z")
    section.click(position=center)
    assert float(page.get_by_label("Width", exact=True).input_value()) == 0.8
    activity = page.locator("footer .activity-tabs")
    assert "Undo history" not in activity.inner_text()
    viewport = page.locator(".stage")
    original = viewport.bounding_box()
    for name in ("Console", "Queue", "Diagnostics"):
        activity.get_by_role("button", name=name).click()
        page.locator(".console").get_by_role("region", name=name).wait_for()
        assert viewport.bounding_box() == original
    page.keyboard.press("Escape")
    assert not page.locator(".console").count()
    page.locator("[data-view=mesh]").click()
    density = page.get_by_role("group", name="Mesh density")
    quality = page.get_by_role("region", name="Mesh quality")
    assert density.locator("[aria-pressed=true]").inner_text() == "Fine"
    page.get_by_role("button", name="Inspect mesh quality").click()
    quality.get_by_text("20,480", exact=True).wait_for()
    assert density.locator("svg").count() == 5
    assert density.evaluate("el => [...el.children].every(button => button.scrollWidth <= button.clientWidth + 1)")
    density.get_by_text("Extra Fine", exact=True).click()
    page.wait_for_function("document.querySelector('.mesh-presets [aria-pressed=true]')?.textContent === 'Extra Fine'")
    assert page.get_by_label("Resolution", exact=True).input_value() == "256"
    density.get_by_text("Medium", exact=True).click()
    quality.get_by_text("5,248", exact=True).wait_for()
    assert page.get_by_label("Resolution", exact=True).input_value() == "64"
    assert quality.locator(".quality-bars span").count() == 10
    assert "Triangles" in quality.inner_text()
    assert not page.get_by_role("button", name="Generate mesh").count()
    density.get_by_text("Fine", exact=True).click()
    quality.get_by_text("20,480", exact=True).wait_for()
    page.locator("[data-view=design]").click()
    help_box = page.locator("footer").get_by_role("status", name="Context help")
    page.locator(".studio-navigation [data-view=physics]").hover()
    assert "boundary conditions" in help_box.inner_text()
    assert page.locator("main").bounding_box()["y"] + page.locator("main").bounding_box()["height"] <= help_box.bounding_box()["y"] + 1
    page.get_by_role("button", name="Parameters", exact=True).click()
    dialog = page.locator("dialog[open]")
    dialog.locator("textarea").focus()
    assert "one value per line" in dialog.get_by_role("status", name="Context help").inner_text()
    dialog.locator("textarea").fill("neck = 700 nm")
    dialog.get_by_label("Binding target").select_option("2")
    dialog.get_by_label("Size expression x").fill("neck")
    neck = dialog.locator(".cad-preview [data-selected=true] rect")
    initial_width = neck.bounding_box()["width"]
    dialog.get_by_label("Vary neck").press("ArrowLeft")
    assert neck.bounding_box()["width"] < initial_width
    dialog.get_by_label("Size expression x").fill("neck * neck")
    assert dialog.get_by_role("button", name="Apply parameters").is_disabled()
    page.keyboard.press("Escape")
    page.locator(".studio-navigation [data-view=physics]").click()
    assert not page.get_by_role("group", name="Canvas tools").count()
    page.locator(".model-equations > summary").click()
    equations = page.get_by_role("region", name="Governing equations")
    assert "σ|∇V|²" in equations.inner_text()
    assert not page.get_by_role("button", name="Add physics", exact=True).count()
    workspace = page.locator(".work2:visible")
    assert workspace.get_attribute("data-physics") == "joule"
    joule_color = workspace.evaluate("el => getComputedStyle(el).getPropertyValue('--physics-accent')")
    choices = page.get_by_role("group", name="Available physics")
    picker = page.get_by_role("button", name="Add or replace physics")
    assert not choices.count()
    picker.click()
    assert "Temperature T" in equations.inner_text()
    choices.get_by_role("button", name="Replace DC conduction with Electrostatics").click()
    assert workspace.get_attribute("data-physics") == "coupled"
    assert page.locator(".studio-bar").get_attribute("data-physics") == "coupled"
    assert workspace.evaluate("el => getComputedStyle(el).getPropertyValue('--physics-accent')") != joule_color
    assert "ε∇V" in equations.inner_text() and "σ|∇V|²" not in equations.inner_text()
    picker.click()
    choices.get_by_role("button", name="Replace Electrostatics with DC conduction").click()
    picker.click()
    choices.get_by_role("button", name="Optical modes").press("Space")
    assert "∇×∇×E" in equations.inner_text()
    page.get_by_role("button", name="Remove Optical modes").click()
    assert "∇×∇×E" not in equations.inner_text()
    page.locator(".transfer-map").get_by_role("button", name="Current to Heat via Joule").click()
    assert "σ|∇V|²" not in equations.inner_text()
    page.locator(".physics-sections").get_by_role("button", name="Boundaries", exact=True).click()
    page.locator(".physics-sections button[aria-pressed=true]:has-text('Boundaries')").wait_for()
    edges = page.get_by_role("group", name="Domain edge")
    edges.get_by_role("button", name="Bottom").click()
    assert page.locator(".face:visible").count() == 2
    assert "∇T" in equations.inner_text()
    edges.get_by_role("button", name="All").click()
    assert page.locator(".face:visible").count() == 8
    page.locator(".studio-navigation [data-view=design]").click()
    page.keyboard.press("Control+k")
    page.get_by_label("Search commands").fill("Neck select")
    page.keyboard.press("ArrowDown")
    page.keyboard.press("Enter")
    page.locator(".tree-row.active").filter(has_text="Neck").wait_for()
    library = page.get_by_role("button", name="Material library", exact=True)
    manager = page.get_by_role("dialog")
    assert not library.count()
    page.locator("[data-view=materials]").click()
    library.click()
    manager.get_by_label("Search materials").fill("Cu")
    assert "59.6 MS/m" in manager.inner_text()
    manager.get_by_role("button", name="My templates").click()
    manager.get_by_label("Material name").fill("Test conductor")
    manager.get_by_label("Conductivity", exact=True).fill("151")
    manager.get_by_role("button", name="Save template").click()
    manager.get_by_role("button", name="Test conductor", exact=True).wait_for()
    manager.get_by_label("Close dialog").click()
    page.locator("[data-view=materials]").click()
    regions = page.get_by_role("region", name="Material regions")
    assert regions.locator("[aria-pressed=true]").inner_text().startswith("Neck")
    assert page.get_by_text("Electrical properties", exact=True).is_visible()
    assert page.get_by_text("Thermal properties", exact=True).is_visible()
    conductivity = page.locator(".model2 .inspector").get_by_label("Conductivity", exact=True)
    assert conductivity.input_value() == "150"
    assert conductivity.is_editable()
    assign_copy = page.get_by_role("combobox", name="Material for Neck")
    assign_copy.select_option(label="Test conductor")
    assert conductivity.input_value() == "151"
    page.get_by_role("button", name="Undo", exact=True).click()
    regions.get_by_role("button", name="Neck").click()
    assert conductivity.input_value() == "150"
    regions.get_by_role("button", name="Left contact").click(modifiers=["Shift"])
    assert regions.locator("[aria-pressed=true]").count() == 2
    library.click()
    manager.get_by_label("Search materials").fill("Copper")
    manager.get_by_role("button", name="Assign to 2 regions").click()
    regions.get_by_role("button", name="Neck").click()
    assert conductivity.input_value() == "59.6"
    assert "MS/m" in page.locator(".model2 .inspector").inner_text()
    page.get_by_role("button", name="Undo", exact=True).click()
    regions.get_by_role("button", name="Neck").click()
    page.locator("[data-view=design]").click()
    page.get_by_text("Transform and combine", exact=True).click()
    page.get_by_label("Promote dimension to parameter").select_option(index=3)
    page.locator("#solve").click()
    page.locator(".studio-navigation [data-view=result][aria-pressed=true]").wait_for(timeout=30000)
    select_plot_field(page, "Potential")
    assert "Potential" in page.locator(".plot-field option:checked").inner_text()
    domain = page.locator(".domain-range").inner_text()
    assert "Auto · Viridis" in page.locator(".palette option:checked").text_content()
    page.get_by_role("button", name="Edit minimum color limit").click()
    minimum = page.get_by_label("Minimum", exact=True)
    minimum.fill("-1.5")
    minimum.press("Enter")
    assert page.locator(".domain-range").inner_text() == domain
    page.get_by_role("button", name="Auto range").click()
    select_plot_field(page, "Temperature")
    assert "Auto · Inferno" in page.locator(".palette option:checked").text_content()
    canvas = page.locator("#canvas")
    arrows = page.get_by_role("button", name="Heat flux arrows", exact=True)
    assert arrows.get_attribute("aria-pressed") == "true"
    # Check rendering work directly, independent of CI machine speed.
    assert arrows.evaluate("""async toggle => {
        const canvas = document.querySelector("#canvas");
        const context = canvas.getContext("2d");
        const original = canvas.toDataURL();
        let fills = 0;
        context.fill = function (...args) {
            fills++;
            return CanvasRenderingContext2D.prototype.fill.apply(this, args);
        };
        try {
            toggle.click();
            await new Promise(requestAnimationFrame);
            const hidden = canvas.toDataURL();
            toggle.click();
            await new Promise(requestAnimationFrame);
            return hidden !== original && canvas.toDataURL() === original && fills === 0;
        } finally {
            delete context.fill;
        }
    }""")
    canvas.hover()
    page.locator(".live-scale i").wait_for()
    assert "Temperature" in page.locator(".context-help").inner_text()
    page.get_by_role("tab", name="Measure", exact=True).click()
    page.get_by_role("button", name="Probes", exact=True).click()
    bounds = canvas.bounding_box()
    probe_tool = page.locator(".drawer-body").get_by_role("button", name="Place probe", exact=True)
    assert not page.locator("[data-results]").get_by_role("button", name="Place probe").count()
    probe_tool.click()
    page.get_by_role("tab", name="Measure", exact=True).click()
    page.get_by_role("button", name="Probes", exact=True).click()
    assert not probe_tool.count()
    page.get_by_role("tab", name="Measure", exact=True).click()
    page.get_by_role("button", name="Probes", exact=True).click()
    assert probe_tool.get_attribute("aria-pressed") == "false"
    coordinate = page.locator(".probe-location input").first
    initial_x = coordinate.input_value()
    visible_width = page.locator(".studio-inspector").bounding_box()["x"] - bounds["x"]
    visible_height = page.locator(".results-drawer").bounding_box()["y"] - canvas.bounding_box()["y"]
    target = {"x": visible_width * 0.54, "y": visible_height * 0.45}
    canvas.click(position=target)
    assert coordinate.input_value() == initial_x
    probe_tool.click()
    canvas.click(position=target)
    assert probe_tool.get_attribute("aria-pressed") == "false"
    placed_x = coordinate.input_value()
    assert placed_x != initial_x
    canvas.click(position={"x": visible_width * 0.5, "y": visible_height * 0.5})
    assert coordinate.input_value() == placed_x
    page.get_by_role("tab", name="Measure", exact=True).click()
    page.get_by_role("button", name="Profile", exact=True).click()
    page.get_by_text("Draw path", exact=True).click()
    bounds = canvas.bounding_box()
    visible_height = page.locator(".results-drawer").bounding_box()["y"] - bounds["y"]
    for horizontal, vertical in [(0.47, 0.43), (0.5, 0.47), (0.54, 0.43)]:
        canvas.click(position={"x": visible_width * horizontal, "y": visible_height * vertical})
    path_label = page.locator(".profile header small").first.inner_text()
    assert "µm" in path_label, (path_label, bounds)
    with TemporaryDirectory() as folder:
        with page.expect_download() as save:
            page.get_by_title("Save project", exact=True).click()
        destination = Path(folder) / "path.ofem"
        save.value.save_as(destination)
        page.goto(url.split("?")[0])
        page.locator("input[type=file]").first.set_input_files(destination)
        page.locator(".profile .graph").wait_for()
        assert page.locator(".profile header small").first.inner_text() == path_label
    page.get_by_role("tab", name="Compare", exact=True).click()
    page.get_by_role("button", name="Keep as reference").click()
    page.locator(".studio-navigation [data-view=study]").click()
    assert "Study setup" not in page.locator(".model2").inner_text()
    assert "Study settings" not in page.locator(".model2").inner_text()
    assert not page.locator(".quick-study").count()
    page.locator(".studio-navigation [data-view=result]").click()
    assert not page.locator(".quick-study").count()
    page.get_by_role("tab", name="Measure", exact=True).click()
    inputs = page.locator(".run-inputs")
    inputs.locator("summary").click()
    assert "Left voltage" in inputs.inner_text()
    assert not inputs.locator("input, select, button").count()
    page.locator("#solve").click()
    page.locator(".plots.paired").wait_for(timeout=30000)
    assert page.locator(".plots.paired canvas").count() == 2
    page.get_by_role("tab", name="Compare", exact=True).click()
    page.get_by_role("button", name="Δ / local (%)").click()
    page.locator("dialog .field-map svg").wait_for()
    page.get_by_label("Close dialog").click()


def open_editor_tool(page, name):
    with page.expect_popup() as popup:
        page.locator("[data-view=create-study]").click()
    builder = popup.value.locator(".study-builder")
    builder.locator(".editor-study-tools summary").click()
    # The tool calls window.close() synchronously. Chromium can destroy the
    # popup before Playwright acknowledges the click. Observe closure first
    # and keep the caller's checks of the requested tool in the parent tab.
    with popup.value.expect_event("close"):
        try:
            builder.get_by_role("button", name=name, exact=True).click(no_wait_after=True)
        except PlaywrightError as error:
            if not popup.value.is_closed() or "Target page, context or browser has been closed" not in str(error):
                raise


@pytest.mark.parametrize("volume", [False, True])
def test_streamline_sources(page, volume):
    """Check coverage and source controls on solved maps and volumes."""
    page.goto(url + "&example=Thermal%20vias" if volume else url.split("?")[0] + "?example=Twin%20heaters")
    page.locator(".bar .primary" if volume else "#solve").click()
    page.locator('.studio-navigation [data-view=result][aria-pressed=true]').wait_for(timeout=45000)
    page.get_by_role("button", name="Streamlines", exact=True).click()
    card = page.locator(".stream-settings:visible")
    assert card.count() == 1
    assert not page.get_by_text("Streamlines settings", exact=True).count()
    card.locator("summary").first.click()
    if volume:
        assert card.get_by_label("Animate direction").is_visible()
    source = card.get_by_label("Seed from")
    assert source.input_value() == "domain"
    plot = ".flow-scene" if volume else "canvas.stream-overlay"
    page.wait_for_function("s => +document.querySelector(s)?.dataset.lines > 0", arg=plot)
    source.select_option("plane")
    if not volume:
        card.get_by_label("Seed line position").wait_for()
    source.select_option("boundary")
    card.get_by_label("Seed face" if volume else "Seed edge").wait_for()
    for density in [4, 9]:
        card.get_by_label("Line density").select_option(str(density))
        expected = density**2 if volume else density * 3
        page.locator(f'{plot}[data-lines="{expected}"]').wait_for()
    source.select_option("probes")
    card.get_by_text("Place probes" if volume else "Place a probe").wait_for()
    source.select_option("domain")
    page.wait_for_function("s => +document.querySelector(s)?.dataset.lines > 0", arg=plot)


def choose_wavefield(page, value):
    """Choose one quantity, source or component in the Wavefield picker."""
    page.locator("[data-wave-quantity] .field-picker-trigger").click()
    popup = page.locator(".field-picker:popover-open")
    box = popup.bounding_box()
    popup.locator(f'button[value="{value}"]').click()
    assert popup.bounding_box() == box
    page.keyboard.press("Escape")
    expect(popup).to_be_hidden()


def test_layered_wavefield(page):
    """Start with wave propagation, then inspect the axial redistribution."""
    page.goto(url + "&example=Photonic%20crystal%20cavity")
    page.locator(".bar .primary").click()
    page.locator('.studio-navigation [data-view=result][aria-pressed=true]').wait_for(timeout=90000)
    card = page.locator(".wave-controls")
    assert page.locator("[data-wave-quantity]").get_attribute("data-wave-quantity") == "Propagation"
    choose_wavefield(page, "Scattering")
    page.get_by_label("3D wavefield").wait_for()
    assert "Along z" not in card.inner_text()
    assert card.get_by_label("Show", exact=True).input_value() == "lines"
    assert "ΔS" in page.locator(".wave-key").inner_text()
    assert "Scattered |E|²" not in page.locator(".wave-key").inner_text()
    with page.expect_download() as image:
        page.get_by_role("tab", name="Export", exact=True).click()
        page.get_by_role("button", name="Still image PNG").click()
    page.get_by_role("tab", name="Plot", exact=True).click()
    assert image.value.path().read_bytes().startswith(b"\x89PNG")
    page.set_viewport_size({"width": 1024, "height": 844})
    assert page.get_by_label("3D wavefield").is_visible()


def test_wavefield_quantity(page, tmp_path):
    """Select a quantity directly and retain its settings across tabs and project reloads."""
    page.goto(url + "&example=Photonic%20crystal%20channel")
    page.locator(".bar .primary").click()
    quantity = page.locator("[data-wave-quantity]")
    quantity.wait_for(timeout=90000)
    assert not page.locator(".wave-controls").get_by_label("Preset", exact=True).count()
    choose_wavefield(page, "Intensity")
    cutoff = page.get_by_label("Volume cutoff")
    cutoff.fill("24")
    page.get_by_role("tab", name="Measure", exact=True).click()
    page.get_by_role("tab", name="Plot", exact=True).click()
    assert quantity.get_attribute("data-wave-quantity") == "Intensity" and cutoff.input_value() == "24"
    with page.expect_download() as save:
        page.get_by_title("Save 3D project", exact=True).click()
    project = tmp_path / "wavefield.ofem"
    save.value.save_as(project)
    page.goto(url.split("?")[0])
    page.locator("input[type=file]").first.set_input_files(project)
    expect(quantity).to_have_attribute("data-wave-quantity", "Intensity", timeout=30000)
    assert cutoff.input_value() == "24"
    choose_wavefield(page, "Propagation")
    expect(page.get_by_label("Cycle angle")).to_be_visible()
    mask = page.get_by_label("Amplitude mask")
    expect(mask).to_be_hidden()
    page.get_by_text("Volume & scale", exact=True).click()
    expect(mask).to_be_visible()


def test_split_ring_wavefield(page):
    """Combine solved Maxwell layers, advance the cycle and export the camera view."""
    page.goto(url + "&example=Split-ring%20metamaterial")
    page.locator(".bar .primary").click()
    page.locator('.studio-navigation [data-view=result][aria-pressed=true]').wait_for(timeout=90000)
    bar = page.get_by_role("group", name="Field view", exact=True)
    tab = bar.get_by_role("button", name="Wavefield", exact=True)
    wave_position = tab.bounding_box()
    assert tab.get_attribute("aria-pressed") == "true"
    assert page.locator("[data-wave-quantity]").get_attribute("data-wave-quantity") == "Propagation"
    choose_wavefield(page, "Scattering")
    assert page.get_by_label("Line width").input_value() == "55"
    bar.get_by_role("button", name="Slice", exact=True).click()
    assert tab.bounding_box() == wave_position
    settings = page.get_by_role("tab", name="Plot", exact=True)
    settings.click()
    page.locator("#plot-settings .plot-layers > summary").click(timeout=60000)
    opacity = page.get_by_label("Shell opacity")
    canvas = page.locator(".scene-view canvas").first
    opacity.fill("0.01")
    outline = canvas.screenshot()
    opacity.fill("0.95")
    assert canvas.screenshot() != outline
    page.get_by_text("Transparent solids", exact=True).click()
    opacity.wait_for(state="hidden")
    assert canvas.screenshot() != outline
    settings.click()
    tab.click()
    lab = page.locator(".wave-controls")
    scene = page.get_by_label("3D wavefield")
    scene.wait_for()
    assert tab.get_attribute("aria-pressed") == "true"
    assert bar.locator('[aria-pressed=true]').count() == 1
    assert page.get_by_role("dialog", name="Wavefield").count() == 0
    assert page.get_by_role("button", name="Plot settings").count() == 0
    assert lab.get_by_label("Cycle angle").count() == 0
    key = page.locator(".wave-key")
    choose_wavefield(page, "Signed")
    assert "Ey" in key.inner_text()
    choose_wavefield(page, "Scattering")
    assert "ΔS" in key.inner_text() and "Scattered |E|²" not in key.inner_text()
    assert "No scattered" not in key.inner_text()
    assert "Reflected" not in lab.inner_text() and "Transmitted" not in key.inner_text()
    assert lab.get_by_label("Cycle angle").count() == 0
    redistribution = scene.screenshot()
    lab.get_by_label("Line width").fill("50")
    thin = scene.screenshot()
    assert thin != redistribution
    lab.get_by_label("Density", exact=True).select_option(label="Medium")
    assert scene.screenshot() != thin
    lab.get_by_label("Show", exact=True).select_option(label="Both")
    assert "ΔS" in key.inner_text() and "Scattered |E|²" in key.inner_text()
    lab.get_by_label("Show", exact=True).select_option(label="Field")
    assert "ΔS" not in key.inner_text() and "Scattered |E|²" in key.inner_text()
    assert lab.get_by_label("Line width").count() == 0
    lab.get_by_label("Show", exact=True).select_option(label="Lines")
    assert lab.get_by_label("Line width").input_value() == "50"
    choose_wavefield(page, "Signed")
    assert "Ey" in key.inner_text()
    # Along z both sheets cover the centre. Reversing the field swaps
    # their signs, and the farther sheet still contributes to the pixel.
    page.emulate_media(reduced_motion="reduce")
    page.get_by_role("button", name="Look along z", exact=True).click()
    lab.get_by_label("Isosurface level").fill("1")
    for angle in ("0", "180"):
        lab.get_by_label("Cycle angle").fill(angle)
        scene.screenshot()
        red, green, blue, _ = scene.evaluate("""canvas => {
            const ctx = document.createElement("canvas").getContext("2d");
            ctx.drawImage(canvas, 0, 0, 128, 128);
            return [...ctx.getImageData(64, 64, 1, 1).data];
        }""")
        if angle == "0":
            assert blue > red > 55
        else:
            assert red > blue > green
    lab.get_by_label("Isosurface level").fill("28")
    page.get_by_role("button", name="Reset isometric view").click()
    choose_wavefield(page, "Ez")
    lab.get_by_label("Cycle angle").fill("90")
    assert "Ez" in key.inner_text() and "90°" in key.inner_text()
    before = scene.screenshot()
    lab.get_by_role("button", name="Play cycle").click()
    page.wait_for_function("""() => document.querySelector('[aria-label="Cycle angle"]').value !== '90'""")
    lab.get_by_role("button", name="Pause cycle").click()
    choose_wavefield(page, "Intensity")
    assert lab.get_by_label("Cycle angle").count() == 0
    assert scene.screenshot() != before
    # A camera parallel to a box axis must still integrate the field.
    page.emulate_media(reduced_motion="reduce")
    page.get_by_role("button", name="Look along z", exact=True).click()
    page.wait_for_function("""() => {
        const canvas = document.querySelector(".wave-plot canvas");
        const ctx = document.createElement("canvas").getContext("2d");
        ctx.drawImage(canvas, 0, 0, 128, 128);
        const pixels = ctx.getImageData(0, 0, 128, 128).data;
        let warm = 0;
        for (let i=0; i<pixels.length; i+=4) if (pixels[i] > pixels[i+2]+15) warm++;
        return warm > 50;
    }""")
    lab.get_by_label("Volume cutoff").fill("45")
    lab.get_by_role("checkbox", name="Power flow").check()
    assert "V²/m²" in key.inner_text() and "paths" in key.inner_text() and "· 0 paths" not in key.inner_text()
    with page.expect_download(timeout=60000) as image:
        page.get_by_role("tab", name="Export", exact=True).click()
        page.get_by_role("button", name="Still image PNG").click(timeout=60000)
    page.get_by_role("tab", name="Plot", exact=True).click()
    assert image.value.path().read_bytes().startswith(b"\x89PNG")
    page.set_viewport_size({"width": 1024, "height": 844})
    assert lab.evaluate("e => e.scrollWidth <= e.clientWidth")
    assert bar.evaluate("e => e.scrollWidth <= e.clientWidth")
    bar.get_by_role("button", name="Slice", exact=True).click()
    scene.wait_for(state="hidden")
    page.locator("#plot-settings").wait_for()
    tab.click()
    assert lab.get_by_label("Volume cutoff").input_value() == "45"
    assert lab.get_by_role("checkbox", name="Power flow").is_checked()


def test_editor_workflows(*, page):
    """Exercise editor workflows."""
    search = page.get_by_label("Search examples")
    density = page.get_by_role("group", name="Mesh density")
    quality = page.get_by_role("region", name="Mesh quality")
    help_box = page.locator("footer").get_by_role("status", name="Context help")
    equations = page.locator(".studio-inspector .governing")
    choices = page.get_by_role("group", name="Available physics")
    library = page.get_by_role("button", name="Material library", exact=True)
    manager = page.get_by_role("dialog")
    regions = page.get_by_role("region", name="Material regions")
    probe_tool = page.locator(".drawer-body").get_by_role("button", name="Place probe", exact=True)
    page.goto(url.split("?")[0] + "?example=Current%20bottleneck")
    workspace = page.locator(".work2:visible")
    assert workspace.get_attribute("data-physics") == "joule"
    joule_color = workspace.evaluate("el => getComputedStyle(el).getPropertyValue('--physics-accent')")
    page.goto(url.split("?")[0])
    for example, button in (("Drifting plume", "#solve.primary"), ("Thermal vias", ".bar .primary")):
        search.fill(example)
        page.locator(".home-grid .model").get_by_text(example, exact=True).click()
        page.locator(".studio-navigation [data-view=design][aria-pressed=true]").wait_for()
        bar = page.locator("header.studio-bar")
        assert bar.locator(".dimension").inner_text() == ("3D" if example == "Thermal vias" else "2D")
        assert bar.get_by_role("button", name="Workspace home").count() == 1
        for width in (1024, 1150, 1151, 1366):
            page.set_viewport_size({"width": width, "height": 800})
            dock = page.locator('[data-dock="true"]:visible')
            dock.wait_for()
            assert dock.bounding_box()["y"] > 400
            assert dock.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
            if width >= 1151:
                assert bar.locator(".file-actions span:visible").all_text_contents() == ["New", "Open", "Save"]
            assert bar.evaluate("""header => {
                const title = header.querySelector(".project-title input").getBoundingClientRect();
                const solve = header.querySelector(".primary").getBoundingClientRect();
                const files = header.querySelector(".file-actions");
                const history = header.querySelector(".bar-history");
                return files.scrollWidth <= files.clientWidth &&
                    files.getBoundingClientRect().right <= history.getBoundingClientRect().left &&
                    header.scrollWidth <= header.clientWidth && title.width > 70 &&
                    title.right <= solve.left && Math.abs(title.top - solve.top) <= 3 &&
                    solve.right <= innerWidth && header.clientHeight < 85;
            }"""), (example, width)
            assert not bar.get_by_role("button", name="Examples", exact=True).count()
            for action in ("Open", "Save", "New project", "Studio settings"):
                assert bar.get_by_role("button", name=action, exact=True).is_visible()
        rail = page.get_by_role("group", name="Workspace", exact=True)
        assert not rail.locator(".rail-toggle").count()
        assert rail.bounding_box()["height"] < 55 and rail.bounding_box()["width"] == 1366
        assert rail.locator("button:is([data-view=design],[data-view=materials],[data-view=physics],[data-view=mesh],[data-view=study],[data-view=result]) span").evaluate_all("labels => labels.every(el => el.offsetWidth > 0)")
        assert rail.get_by_role("button", name="Geometry", exact=True).get_attribute("aria-pressed") == "true"
        assert rail.get_by_role("button", name="Physics", exact=True).is_visible()

        for destination in ("Geometry", "Materials", "Physics", "Mesh", "Study", "Results", "Checks"):
            assert rail.get_by_role("button", name=destination, exact=True).count() == 1, destination
        assert not page.locator(".model-rail, .inspect-button, [title='Add tab'], [title='Reset view']").count()
        assert page.locator("[data-view=result]").is_disabled()
        assert not equations.count()
        assert not page.locator("[data-view=settings], .edit-material").count()
        if example == "Drifting plume":
            drawing = page.locator(".plots canvas").first
            geometry_tree = page.locator(".tree")
            geometry_tree.get_by_text("Domain", exact=True).click()
            bounds = drawing.bounding_box()
            assert bounds and not page.locator(".context-tools").count()
            geometry_tree.get_by_role("button", name="Hide Injector in drawing").click()
            geometry_tree.get_by_role("button", name="Show Injector in drawing").click()
            geometry_tree.get_by_text("Injector", exact=True).click()
            selection = page.get_by_role("group", name="Selection actions")
            selection.wait_for()
            assert drawing.bounding_box() == bounds
            selection.get_by_role("button", name="Paste", exact=True).click()
            notice = page.locator("footer [role=alert]")
            assert "Copy a region first" in notice.inner_text()
            assert drawing.bounding_box() == bounds
            notice.get_by_role("button", name="Dismiss message").click()
            assert not notice.count()
            geometry_tree.get_by_text("Domain", exact=True).click()
            assert drawing.bounding_box() == bounds
        if example == "Thermal vias":
            rail.get_by_role("button", name="Mesh", exact=True).click()
            toolbar = page.get_by_role("group", name="Mesh view", exact=True)
            camera = page.locator(".studio-mesh-row .viewport-tools").bounding_box()
            assert camera["y"] == toolbar.bounding_box()["y"]
            assert camera["x"] + camera["width"] <= toolbar.bounding_box()["x"]
            modes = [toolbar.get_by_role("button", name=name, exact=True) for name in ("Full mesh", "Solids", "Section")]
            positions = [mode.bounding_box() for mode in modes]
            for mode in (modes[1], modes[2], modes[0]):
                mode.click()
                assert mode.get_attribute("aria-pressed") == "true"
                assert [button.bounding_box() for button in modes] == positions
                assert page.locator(".v-controls[data-mesh]").get_by_label("Plane position").is_visible() == (mode is modes[2])
            rail.get_by_role("button", name="Geometry", exact=True).click()
            solid_canvas = page.locator('canvas[aria-label="3D model"][aria-busy="false"]')
            move_tool = page.get_by_role("button", name="Move", exact=True)
            assert not page.locator("footer .node-count, footer .element-count").count()
            bounds = solid_canvas.bounding_box()
            center = {"x": (bounds["width"] - 325) / 2, "y": bounds["height"] / 2}
            solid_canvas.click(position=center)
            assert move_tool.get_attribute("aria-pressed") == "true"
            assert not page.locator(".cad-size:visible").count()
            # Pick the heater's upper face away from the translation arrows.
            bounds = solid_canvas.bounding_box()
            x = bounds["x"] + center["x"] - 70
            y = bounds["y"] + bounds["height"] / 2 - 93
            page.mouse.click(x, y)
            page.mouse.move(x + 2, y)
            assert "+Z" in page.locator(".cad-hint").inner_text()
            page.mouse.down()
            page.mouse.move(x + 2, y - 22, steps=6)
            page.mouse.up()
            depth = float(page.get_by_label("Depth", exact=True).input_value())
            center_z = float(page.get_by_label("Center z", exact=True).input_value())
            assert depth > 0.2 and abs(center_z - depth / 2 - 0.4) < 1e-5
            page.keyboard.press("Control+z")
            page.mouse.click(x, y)
            assert float(page.get_by_label("Depth", exact=True).input_value()) == 0.2
            solid_canvas.click(position=center, modifiers=["Meta"])
            assert page.get_by_role("button", name="Scale", exact=True).get_attribute("aria-pressed") == "true"
            assert page.locator(".cad-dimension").count() == 3
            page.locator(".tree3").get_by_text("Via 1", exact=True).click()
            page.get_by_role("button", name="Create array", exact=True).click()
            page.get_by_role("button", name="Mirror", exact=True).click()
            page.get_by_label("Plane X",exact=True).wait_for()
            page.get_by_role("button", name="Circular", exact=True).click()
            page.get_by_label("Instances", exact=True).fill("3")
            page.get_by_label("Instances", exact=True).press("Tab")
            page.get_by_role("button", name="Add 2 copies").click()
            assert page.locator(".tree3 > div").count() == 6
            page.keyboard.press("Control+z")
            assert page.locator(".tree3 > div").count() == 4
            page.locator(".tree3").get_by_text("Via 1", exact=True).click()
            assert move_tool.get_attribute("aria-pressed") == "true"
            for width in (1024, 1366):
                page.set_viewport_size({"width": width, "height": 800})
                header = page.locator(".title3")
                assert header.evaluate("""el => {
                    const bounds = el.getBoundingClientRect();
                    const buttons = [...el.querySelectorAll("button")].map(b => b.getBoundingClientRect());
                    return buttons.length === 2 && buttons[0].right <= buttons[1].left &&
                        buttons.every(b => b.top >= bounds.top && b.bottom <= bounds.bottom);
                }""")
                vectors = page.locator(".geometry-vector")
                assert vectors.count() == 2
                assert not vectors.locator("legend small").count()
                assert vectors.locator(".number > div > small").all_inner_texts() == ["µm"] * 6
                assert vectors.locator(".number > div > small").evaluate_all("""units => units.every(unit => {
                    const rect = unit.getBoundingClientRect();
                    const box = unit.parentElement.getBoundingClientRect();
                    return rect.width > 0 && rect.left >= box.left && rect.right <= box.right;
                })""")
                assert vectors.evaluate_all("rows => rows.every(el => el.scrollWidth <= el.clientWidth)")
            assert page.get_by_label("Center x", exact=True).input_value() == "-1"
            assert page.get_by_label("Size x", exact=True).input_value() == "0.5"
            page.locator(".tree3").get_by_text("Domain", exact=False).first.click()
        page.locator(".studio-navigation [data-view=materials]").click()
        assert library.count() == (0 if example == "Drifting plume" else 1)
        if example == "Drifting plume":
            regions.get_by_role("button", name="Injector").click()
            assert "10000" in page.locator(".region-coefficients").inner_text()
        else:
            regions.get_by_role("button", name="Via 1").click()
            material = regions.get_by_label("Material for Via 1", exact=True)
            material.select_option(label="Via 2 material")
            assert not page.locator(".view-corner").count()
            assert not page.locator(".assignment-list").count()
            assert material.input_value() == regions.get_by_label("Material for Via 2", exact=True).input_value()
            library.click()
            manager.get_by_label("Search materials").fill("Copper")
            manager.get_by_role("button", name="Assign to Via 1").click()
            assert page.locator(".material-values").get_by_label("Thermal k").input_value() == "401"
            material.select_option(label="Via 2 material")
            library.click()
            manager.get_by_role("button", name="Project materials").click()
            assert "Via 1, Via 2" in manager.inner_text()
            assert not manager.get_by_role("checkbox").count()
            manager.get_by_title("Duplicate material").click()
            manager.get_by_text("Unassigned", exact=True).wait_for()
            conductivity = manager.get_by_label("Thermal k", exact=True)
            conductivity.fill("65")
            conductivity.press("Enter")
            manager.get_by_label("Close dialog").click()
            assert regions.locator("[aria-pressed=true]").get_attribute("aria-label") == "Via 1"
            assert not page.locator(".region-editor strong").count()
            assert page.locator(".material-values").get_by_label("Thermal k").input_value() == "80"
            material.select_option(label="Via 2 material copy")
            assert material.input_value() != regions.get_by_label("Material for Via 2", exact=True).input_value()
            assert page.locator(".material-values").get_by_label("Thermal k").input_value() == "65"
            regions.get_by_role("button", name="Via 2", exact=False).last.click()
            assert page.locator(".material-values").get_by_label("Thermal k").input_value() == "80"
            regions.get_by_role("button", name="Via 1").click()
            material.select_option(label="Via 1 material")
        page.locator(".studio-navigation [data-view=physics]").click()
        if example == "Thermal vias":
            page.locator(".model-equations > summary").click()
        equations.wait_for()
        assert ("b·∇" if example == "Drifting plume" else "∇T") in equations.inner_text()
        if example == "Thermal vias":
            heater = page.get_by_label("Heater", exact=True)
            suffix = heater.locator("..").locator("small")
            assert (heater.input_value(), suffix.inner_text()) == ("300", "TW/m³")
            heater.fill("500 GW/m³")
            assert suffix.inner_text() == "TW/m³"
            heater.press("Enter")
            assert (heater.input_value(), suffix.inner_text()) == ("500", "GW/m³")
            heater.fill("1 V")
            heater.press("Enter")
            assert heater.input_value() == "500"
            heater.fill("300000")
            heater.press("Enter")
            assert (heater.input_value(), suffix.inner_text()) == ("300", "TW/m³")
            sections = page.get_by_role("group", name="Physics settings")
            sink = page.get_by_role("combobox", name="Region", exact=True)
            assert not sink.count()
            solid_canvas.click(button="right")
            page.get_by_role("group", name="Assign boundary").get_by_role("button", name="Heat sink").click()
            page.get_by_role("button", name="Reset surfaces").click()
            assert "∇T" in equations.inner_text()
            sink.select_option(label="Via 1")
            page.get_by_role("button", name="+X", exact=True).click()
            assert "Via 1 · +X" in page.locator(".bc3").inner_text()
            page.get_by_role("button", name="Reset surfaces").click()
            sections.get_by_role("button", name="Model").click()
            assert not sink.count()
            page.locator("[data-view=mesh]").click()
            assert density.locator("[aria-pressed=true]").inner_text() == "Coarse"
            page.locator(".mesh-advanced > summary").click()
            quality.get_by_text("11,520", exact=True).wait_for()
            assert "Tetrahedra" in quality.inner_text()
            assert not page.get_by_role("button", name="Rebuild mesh").count()
            assert not page.locator(".mesh-axes summary").count()
            for axis in ("Nx", "Ny", "Nz"):
                assert page.get_by_label(axis, exact=True).is_visible()
            assert page.get_by_label("Nx", exact=True).input_value() == "16"
            page.get_by_label("Choose a region").click()
            page.get_by_label("Refinement region").select_option(label="Via 1")
            via = page.get_by_role("group", name="Via 1 refinement")
            assert not via.locator("input").count()
            finer = via.get_by_role("button", name="More refinement for Via 1")
            page.mouse.move(2, 2)  # Keep hover help off the inspector while checking keyboard focus.
            finer.focus()
            assert "20%" in help_box.inner_text()
            page.keyboard.press("Tab")
            page.locator("[data-view=study]").hover()
            assert "vary parameters" in help_box.inner_text()
            via.get_by_role("button", name="More refinement for Via 1").click()
            via.get_by_text("0.2 µm", exact=True).wait_for()
            quality.get_by_text("13,552", exact=True).wait_for()
            assert via.get_by_role("button", name="Via 1", exact=True).get_attribute("aria-pressed") == "true"
            page.get_by_text("1 override", exact=True).wait_for()
            displays = page.locator(".v-tools button[aria-pressed]")
            assert displays.all_inner_texts() == ["Elements", "Quality", "Cell size"]
            assert not page.get_by_role("button", name="Inspect cells").count()
            for display in ("Quality", "Cell size", "Elements"):
                control = page.locator(".v-tools").get_by_role("button", name=display, exact=True)
                control.click()
                assert control.get_attribute("aria-pressed") == "true"
                assert quality.locator(".quality-bars").is_visible()
                assert "Poor" in quality.inner_text()
            assert not page.get_by_role("group", name="Via 2 refinement").count()
            via.get_by_role("button", name="Less refinement for Via 1").click()
            via.get_by_text("0.25 µm", exact=True).wait_for()
            via.get_by_role("button", name="Reset Via 1 to automatic sizing").click()
            via.get_by_role("button", name="Reset Via 1 to automatic sizing").wait_for(state="detached")
            via.get_by_text("0.25 µm", exact=True).wait_for()
            less = via.get_by_role("button", name="Less refinement for Via 1")
            expect(less).to_be_disabled()
            less.hover()
            expect(help_box).to_contain_text("base mesh spacing")
            page.locator("[data-view=physics]").click()
            page.get_by_role("button", name="Change physics").click()
            choices.get_by_role("button", name="Full-wave Maxwell").click()
            assert not page.get_by_role("combobox", name="Linear solver").count()
            page.locator("[data-view=study]").click()
            assert page.get_by_role("combobox", name="Linear solver").is_visible()
            page.locator("[data-view=physics]").click()
            wave = page.get_by_text("The wave travels along", exact=False)
            assert page.get_by_text("Reflection and transmission count only", exact=False).is_visible()
            inspector = page.locator(".v-left")
            panel_width = inspector.bounding_box()["width"]
            for width in (1024, 1152, 1366):
                page.set_viewport_size({"width": width, "height": 800})
                inspector.scroll_into_view_if_needed()
                panel = inspector.bounding_box()
                assert panel["width"] == panel_width
                assert panel["x"] >= 0 and panel["x"] + panel["width"] <= width
                wave.hover()
                assert "perfect electric conductors" in help_box.inner_text()
                assert help_box.evaluate("""el => {
                    const bounds = el.getBoundingClientRect();
                    const layout = document.querySelector(".v-layout").getBoundingClientRect();
                    return layout.bottom <= bounds.top + 1 && bounds.bottom <= innerHeight + 1 &&
                        el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight;
                }""")
            page.get_by_label("Output", exact=True).focus()
            assert "absorbs outgoing waves" in help_box.inner_text()
            page.locator("[data-view=mesh]").click()
            page.locator("[data-action=checks].has-findings").wait_for()
            for width in (1024, 1366):
                page.set_viewport_size({"width": width, "height": 800})
                page.get_by_role("button", name="Checks", exact=True).click()
                warning = page.locator("dialog .issue").filter(has_text="Under six intervals")
                warning.wait_for()
                assert warning.evaluate("el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth")
                page.keyboard.press("Escape")
            page.locator("[data-view=physics]").click()
            page.get_by_role("button", name="Change physics").click()
            assert choices.get_by_role("button").evaluate_all(
                "buttons => buttons.every(button => button.scrollHeight <= button.clientHeight + 1)"
            )
            choices.get_by_role("button", name="Electrothermal feedback", exact=True).click()
            slope = page.get_by_label("Resistivity slope α", exact=True)
            assert slope.input_value() == "0.0039"
            assert page.locator(".work3").get_attribute("data-physics") == "electrothermal"
            page.locator(".model-equations > summary").click()
            assert "ρ(T)" in equations.inner_text()
            assert not page.get_by_role("checkbox", name="Temperature → resistivity").count()
            slope.fill("0.004")
            slope.press("Enter")
            assert slope.input_value() == "0.004"
            page.get_by_role("button", name="Change physics").click()
            assert not choices.get_by_role("button", name="Electrothermal feedback", exact=True).count()
            choices.get_by_role("button", name="Joule heating", exact=True).press("Enter")
            assert "ρ(T)" not in equations.inner_text() and not slope.count()
            assert page.locator(".work3").get_attribute("data-physics") == "joule"
            assert page.locator(".work3").evaluate("el => getComputedStyle(el).getPropertyValue('--physics-accent')") == joule_color
            assert "σ|∇V|²" in equations.inner_text()
            bias = page.get_by_label("Terminal bias", exact=True)
            temperature = page.get_by_label("Heat sink temperature", exact=True)
            assert not bias.count() and not temperature.count()
            sections.get_by_role("button", name="Boundaries").click()
            assert "0 V" in page.locator(".bc3").filter(has_text="Ground").inner_text()
            original_bias = bias.input_value()
            bias.fill("3.5")
            bias.press("Enter")
            assert page.get_by_role("button", name="Terminal bias", exact=False).get_attribute("aria-pressed") == "true"
            temperature.focus()
            assert page.get_by_role("button", name="Heat sink", exact=False).get_attribute("aria-pressed") == "true"
            page.get_by_role("button", name="−X", exact=True).click()
            assert page.locator(".bc3").get_by_text("Domain · −X", exact=True).count() == 2
            page.get_by_role("button", name="Reset surfaces").click()
            assert bias.input_value() == "3.5"
            bias.fill(original_bias)
            bias.press("Enter")
            sections.get_by_role("button", name="Model").click()
            page.get_by_role("button", name="Change physics").click()
            choices.get_by_role("button", name="Heat transfer").click()
            page.locator("[data-view=study]").click()
            assert page.get_by_role("heading", name="Solver settings").is_visible()
            assert page.get_by_role("combobox", name="Compute").is_visible()
            page.get_by_text("CPU workers").wait_for()
            page.locator("[data-view=physics]").click()
            assert not temperature.count()
            sections.get_by_role("button", name="Boundaries").click()
            assert not bias.count()
            assert temperature.get_attribute("type") == "text"
            original = temperature.input_value()
            temperature.fill("293,25")
            assert temperature.input_value() == "293.25"
            temperature.press("Enter")
            assert temperature.input_value() == "293.25"
            temperature.fill("-1.5")
            temperature.press("Enter")
            assert temperature.input_value() == "293.25"
            temperature.fill("2.935e2")
            temperature.press("Enter")
            assert temperature.input_value() == "293.5"
            temperature.fill(original)
            temperature.press("Enter")
        if example == "Drifting plume":
            page.get_by_role("button", name="Edit equations").click()
            page.get_by_text("Apply equations", exact=True).wait_for()
            page.get_by_label("Close dialog").click()
            page.locator(".studio-navigation [data-view=mesh]").click()
            page.locator(".mesh-advanced > summary").click()
            page.get_by_text("Refine to target", exact=False).click()
            page.get_by_text("Run refinement").click()
            page.locator(".study-lab .sample-list button").nth(2).wait_for(timeout=30000)
            page.locator(".study-lab .primary").wait_for(timeout=30000)
            assert not page.locator(".study-lab .design-methods").count()
            page.get_by_label("Close dialog").click()
            open_editor_tool(page, "Compare design candidates")
            page.get_by_text("Design grid", exact=True).click()
            page.get_by_text("Run 9 designs").click()
            page.locator(".study-lab .sample-list button").nth(8).wait_for(timeout=60000)
            page.get_by_text("Highest sample", exact=False).click()
            page.locator(".study-lab").get_by_role("button", name="Optimize", exact=True).click()
            page.get_by_label("Design budget", exact=True).fill("4")
            page.get_by_label("Design budget", exact=True).press("Enter")
            page.get_by_text("Run 4 designs", exact=True).click()
            page.locator(".study-lab .sample-list button").nth(3).wait_for(timeout=60000)
            page.locator(".study-lab .primary").wait_for()
            assert page.locator(".study-lab .sample-list button[aria-pressed=true]").count() == 1
            page.get_by_label("Close dialog").click()
            page.locator(".studio-navigation [data-view=design]").click()
        page.locator(".studio-navigation [data-view=mesh]").click()
        page.locator(".studio-navigation [data-view=mesh][aria-pressed=true]").wait_for()
        page.locator(button).click(timeout=30000)
        page.locator(".studio-navigation [data-view=result][aria-pressed=true]").wait_for(timeout=30000)
        footer = page.locator("footer.studio-footer:visible")
        slots = footer.locator(".studio-status, .context-help, .physics-mark")
        assert slots.count() == 3
        assert not footer.locator(".node-count, .element-count").count()
        assert footer.locator(".physics-mark").inner_text()
        for width in (1024, 1366):
            page.set_viewport_size({"width": width, "height": 800})
            baseline = None
            for destination in ("design", "physics", "materials", "mesh", "study", "result"):
                page.locator(f".studio-navigation [data-view={destination}]").click()
                layout = slots.evaluate_all("""items => items.map(el => {
                    const {x, y, width, height} = el.getBoundingClientRect();
                    return [x, y, width, height, el.matches('.context-help') ? null : el.innerText];
                })""")
                assert len(layout) == 3 and all(slot[2] > 0 and slot[3] > 0 for slot in layout)
                if baseline is None:
                    baseline = layout
                assert layout == baseline, (example, width, destination)
        assert not equations.is_visible()
        page.get_by_role("tab", name="Measure", exact=True).click()
        assert not page.locator(".result-measure").get_by_text("Governing equations", exact=True).count()
        page.get_by_role("tab", name="Plot", exact=True).click()
        assert page.locator("select:visible:not(.plot-field select)").evaluate_all(
            "menus => menus.every(menu => menu.querySelectorAll('option:not(:disabled)').length > 2)"
        )
        if example == "Thermal vias":
            assert page.get_by_role("button", name="Surface", exact=True).get_attribute("aria-pressed") == "true"
            page.get_by_role("button", name="Slice", exact=True).click()
            page.get_by_role("tab", name="Plot", exact=True).click()
            select_plot_field(page, "Heat flux")
            assert page.locator(".plot-field option:checked").inner_text().startswith("Heat flux")
            select_plot_field(page, "Temperature")
            page.get_by_role("tab", name="Measure", exact=True).click()
            page.get_by_role("button", name="Integrals", exact=True).click()
            assert page.get_by_role("heading", name="Integrals", exact=True).is_visible()
            assert page.get_by_role("group", name="Volume", exact=True).inner_text().count("Volume") == 1
            assert "m²" in page.get_by_role("group", name="Surface", exact=True).inner_text()
            page.get_by_role("tab", name="Measure", exact=True).click()
            page.get_by_role("button", name="Probes", exact=True).click()
            assert page.locator(".probe-grid .number > div > small").all_inner_texts() == ["µm"] * 3
            assert page.locator(".probe-grid label > span").all_inner_texts() == ["X", "Y", "Z"]
            page.get_by_role("tab", name="Measure", exact=True).click()
            page.get_by_role("button", name="Probes", exact=True).click()
            page.get_by_role("tab", name="Plot", exact=True).click()
            plot = page.locator(".plots3 .scene-view canvas").first
            plot.wait_for()
            page.get_by_role("button", name="Look along y").click()
            page.wait_for_timeout(400)
            box = plot.bounding_box()
            center_x = box["x"] + box["width"] / 2
            center_y = box["y"] + box["height"] / 2
            page.mouse.move(center_x, center_y)
            page.mouse.down()
            page.mouse.move(center_x + 45, center_y + 15, steps=5)
            page.mouse.up()
            page.mouse.wheel(0, -90)
            slider = page.get_by_role("slider", name="Plane position")
            track = slider.bounding_box()
            views = []
            for key in (None, "ArrowRight", "ArrowLeft"):
                if key:
                    slider.press(key)
                assert slider.bounding_box() == track
                with page.expect_download() as saved:
                    page.get_by_title("Save 3D project", exact=True).click()
                with gzip.open(saved.value.path()) as archive:
                    views.append(json.load(archive)["state"]["options"]["pose"])
            assert views[0] == views[1] == views[2]
            original_canvas = plot.element_handle()
            for representation in ("Volume", "Isosurface", "Slice"):
                page.get_by_role("button", name=representation, exact=True).click()
                assert plot.evaluate("(node, original) => node === original", original_canvas)
                if representation == "Volume":
                    plane = page.get_by_label("Oblique plane")
                    settings = page.get_by_role("tab", name="Plot", exact=True)
                    settings.click()
                    plane.check()
                    page.get_by_label("Plane position").press("ArrowRight")
                    assert plot.evaluate("(node, original) => node === original", original_canvas)
                    settings.click()
                    plane.uncheck()
                if representation != "Slice":
                    threshold = page.get_by_role("slider", name="Threshold")
                    for nested in ([False, True] if representation == "Isosurface" else [False]):
                        if nested:
                            settings.click()
                            page.locator("#plot-settings .field-visual > summary").click()
                            page.get_by_label("Three levels").check()
                        threshold.focus()
                        threshold.scroll_into_view_if_needed()
                        track = threshold.bounding_box()
                        for value in ("0.01", "0.5", "0.99", "0.45"):
                            threshold.fill(value)
                            page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
                            assert threshold.bounding_box() == track
                        if nested:
                            settings.click()
                            page.get_by_label("Three levels").uncheck()
            with page.expect_download() as exported:
                page.get_by_role("tab", name="Export", exact=True).click()
                page.get_by_role("button", name="Still image PNG").click()
            assert exported.value.path().read_bytes().startswith(b"\x89PNG")
            page.get_by_role("tab", name="Measure", exact=True).click()
            page.get_by_role("button", name="Measure slice region").click()
            page.mouse.move(center_x-45, center_y-30)
            page.mouse.down()
            page.mouse.move(center_x+45, center_y+30, steps=4)
            page.mouse.up()
            page.get_by_role("button", name="Clear region").click()
            page.get_by_role("tab", name="Measure", exact=True).click()
            page.get_by_role("button", name="Integrals", exact=True).click()
            assert not page.locator(".drawer-body").count()
            assert not page.get_by_role("button", name="Place probe", exact=True).count()
            page.get_by_role("tab", name="Measure", exact=True).click()
            page.get_by_role("button", name="Probes", exact=True).click()
            # Aim at the visible slice, excluding the docked inspector.
            page.get_by_role("button", name="Look along y").click()
            page.wait_for_timeout(400)
            box = plot.bounding_box()
            right = min(box["x"] + box["width"], inspector.bounding_box()["x"])
            center_x = (box["x"] + right) / 2
            center_y = (box["y"] + min(box["y"] + box["height"], page.locator(".results-drawer").bounding_box()["y"])) / 2
            probe_tool.click()
            page.mouse.move(center_x-40, center_y)
            page.mouse.down()
            page.mouse.move(center_x+40, center_y, steps=4)
            page.mouse.up()
            page.get_by_role("button", name="Export profile").wait_for()
            page.get_by_role("tab", name="Measure", exact=True).click()
            page.get_by_role("button", name="Probes", exact=True).click()
            assert page.locator(".v-probe").count() == 2
            for index in (2,1):
                page.get_by_role("button", name=f"Remove probe {index}").click()
            page.mouse.click(center_x, center_y)
            assert not page.locator(".v-probe").count()
            probe_tool.click()
            page.keyboard.press("Escape")
            assert probe_tool.get_attribute("aria-pressed") == "false"
            probe_tool.click()
            page.mouse.click(center_x, center_y)
            page.locator(".v-probe").wait_for()
            assert probe_tool.get_attribute("aria-pressed") == "false"
            before_drag = page.locator(".v-probe code").inner_text()
            page.locator('.scene-view [data-pin="1"]').hover()
            page.mouse.down()
            page.mouse.move(center_x+45, center_y+15, steps=4)
            page.mouse.up()
            assert page.locator(".v-probe code").inner_text() != before_drag
            # Click the visible slice, away from the floating color scale.
            plot.click(position={"x": center_x - box["x"], "y": center_y - box["y"]})
            assert page.locator(".v-probe").count() == 1
            page.get_by_role("button", name="Remove probe 1").click()
            page.get_by_label("Probe X", exact=True).fill("0.5")
            page.get_by_role("button", name="Add probe", exact=True).click()
            page.locator(".plots3 .annotation-text").first.wait_for()
            reading = page.locator(".v-probe")
            assert "0.5, 0, 0 µm" in reading.inner_text() and " K" in reading.inner_text()
            page.get_by_role("tab", name="Plot", exact=True).click()
            select_plot_field(page, "Heat flux")
            assert "W/m²" in reading.inner_text()
            page.get_by_role("button", name="Remove probe 1").click()
            assert not reading.count()
            select_plot_field(page, "Temperature")
            settings = page.get_by_role("tab", name="Plot", exact=True)
            settings.click()
            page.locator("#plot-settings .field-visual > summary").click(timeout=60000)
            page.get_by_role("checkbox", name="Linked section").check()
            page.locator("#plot-settings .plot-layers > summary").click(timeout=60000)
            page.get_by_label("Isolines", exact=True).check()
            page.keyboard.press("Escape")
            section = page.locator("canvas.cut-map")
            section_box = section.bounding_box()
            legend = page.locator(".live-scale:visible").bounding_box()
            assert section_box["y"] + section_box["height"] <= legend["y"] + 1
            target = {"x": section_box["width"]/2, "y": section_box["height"]/2 - 30}
            section.click(position=target)
            assert not reading.count()
            probe_tool.click()
            section.click(position=target)
            reading.wait_for()
            assert " K" in reading.inner_text()
            page.get_by_role("button", name="Remove probe 1").click()
            page.get_by_role("button", name="Streamlines", exact=True).click()
            page.locator(".flow-scene canvas").wait_for()
            settings.click()
            page.locator("#plot-settings .field-visual > summary").click()
            page.get_by_label("Animate direction").check()
            page.keyboard.press("Escape")
            assert "W/m²" in page.locator(".live-scale small").inner_text()
            select_plot_field(page, "Temperature")
            assert page.get_by_role("button", name="Streamlines", exact=True).get_attribute("aria-pressed") == "true"
            assert "Heat flux lines" in page.locator(".result-caption").inner_text()
            assert "K" in page.locator(".live-scale small").inner_text()
            settings.click()
            assert page.get_by_label("Animate direction").is_checked()
            page.keyboard.press("Escape")
        page.set_viewport_size({"width": 1024, "height": 800})
        tabs = page.get_by_role("group", name="Workspace", exact=True)
        assert tabs.evaluate("el => el.scrollWidth <= el.clientWidth")
        assert tabs.evaluate("""el => [...el.querySelectorAll("[data-view]")].filter(button=>button.offsetWidth).every(button =>
            button.scrollWidth <= button.clientWidth + 1 && button.getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom)""")
        assert tabs.locator("[data-view]:visible").evaluate_all("els=>els.map(el=>el.dataset.view)") == ["design", "materials", "physics", "mesh", "study", "result", "verification", "create-study"]
        page.set_viewport_size({"width": 1366, "height": 800})
        page.goto(url.split("?")[0])
    page.get_by_role("button", name="Resume 3D draft").click()
    page.locator(".tree3").wait_for()
    assert not equations.count()


@pytest.mark.parametrize("perspective", [True, False])
def test_picking(*, browser, errors, perspective):
    """Pick the same capacitor faces in geometry and mesh under both projections."""
    comb = browser.new_page(viewport={"width": 1466, "height": 712})
    comb.on("pageerror", lambda error: errors.append(str(error)))
    comb.goto(url + "&example=Comb%20capacitor")
    viewport = comb.locator('canvas[aria-label="3D model"][aria-busy="false"]')
    # Keep the calibrated picking canvas independent of the shared navigation width.
    initial = viewport.bounding_box()
    comb.set_viewport_size({"width": 1466 + 1298 - round(initial["width"]), "height": 712 + 605 - round(initial["height"])})
    comb.wait_for_function("""() => {
        const canvas = document.querySelector('canvas[aria-label="3D model"]');
        return canvas?.clientWidth === 1298 && canvas.clientHeight === 605;
    }""", timeout=5000)
    bounds = viewport.bounding_box()
    assert (bounds["width"], bounds["height"]) == (1298, 605)
    projection = comb.get_by_role("switch", name="Perspective projection")
    assert projection.is_checked()
    if not perspective:
        projection.click()
    # Top faces in the isometric view. The first finger's move
    # handle overlaps the second finger at this point.
    for x, y, part in (
        (332, 266, "Drive"),
        (418, 309, "Drive finger 1"),
        (460, 283, "Drive finger 2"),
        (502, 265, "Drive finger 3"),
        (332, 266, "Drive"),
    ):
        viewport.hover(position={"x": x, "y": y})
        assert comb.locator(".cad-hint").inner_text() == part
        viewport.click(position={"x": x, "y": y})
        assert comb.locator(".tree3 [aria-pressed=true]").inner_text().split(" · ")[-1] == part
    comb.locator("[data-view=mesh]").click()
    comb.locator(".mesh-advanced > summary").click()
    comb.locator(".mesh-sizing:not([disabled])").wait_for()
    active_part = comb.locator(".mesh-region[aria-pressed=true]")
    mesh_canvas = comb.locator(".work3 canvas:visible")
    for x, y, part in (
        (332, 266, "Drive"),
        (418, 275, "Drive finger 1"),
        (460, 249, "Drive finger 2"),
        (502, 229, "Drive finger 3"),
    ):
        mesh_canvas.click(position={"x": x, "y": y})
        assert active_part.inner_text() == part
    comb.get_by_label("Choose a region").click()
    comb.get_by_label("Refinement region").select_option(label="Return finger 2")
    assert active_part.inner_text() == "Return finger 2"
    comb.get_by_label("Choose a region").click()
    comb.get_by_label("Refinement region").select_option(label="Drive finger 3")
    comb.get_by_role("button", name="More refinement for Drive finger 3", exact=True).click()
    comb.locator(".mesh-sizing:not([disabled])").wait_for()
    assert active_part.inner_text() == "Drive finger 3"
    comb.get_by_label("Wall layers", exact=True).click()
    comb.get_by_label("First thickness", exact=True).wait_for()
    comb.locator(".mesh-sizing:not([disabled])").wait_for()
    assert comb.get_by_label("Wall layers", exact=True).is_checked()
    comb.get_by_label("Wall layers", exact=True).click()
    comb.get_by_label("First thickness", exact=True).wait_for(state="hidden")
    comb.close()


def test_supplied_mesh_verdict(page):
    """Use all three fitted meshes and distinguish a missed target from success."""
    page.goto(url + "&example=Stellarator%20blanket%20cooling")
    page.locator(".bar .primary").click()
    page.get_by_role("button", name="Verification", exact=True).click()
    panel = page.locator(".verification-workspace")
    verify = panel.get_by_role("button", name="Verify from coarser mesh")
    verify.click()
    heading = panel.locator(".verify-heading")
    panel.locator(".mesh-steps").wait_for(timeout=90000)
    assert page.locator(".verify-chart circle").count() >= 3
    assert "Target met" in panel.locator(".verification-checks").inner_text()
    panel.get_by_role("button", name="Settings", exact=True).click()
    expect(panel).not_to_contain_text("The current run stays in Runs.")
    verify.hover()
    expect(page.locator(".context-help:visible")).to_contain_text("supplied meshes")
    target = panel.get_by_role("button", name="2%", exact=True)
    target.focus()
    expect(page.locator(".context-help:visible")).to_contain_text("Two successive changes")
    target.click()
    verify.click()
    panel.locator(".mesh-steps").wait_for(timeout=90000)
    assert "Target met" in heading.locator("..").locator(".verification-checks").inner_text()


def test_verification_repair_switch(page):
    page.goto(url.split("?")[0] + "?example=Hollow-core%20antiresonant%20fiber")
    page.locator("#solve").click()
    nav = page.get_by_role("group", name="Workspace", exact=True)
    nav.get_by_role("button", name="Verification", exact=True).click(timeout=120000)
    switch = page.get_by_role("checkbox", name="Repair flagged triangles")
    expect(switch).to_be_checked()
    assert switch.evaluate("el => el.offsetWidth <= 36 && el.offsetHeight <= 24")
    switch.click()
    expect(switch).not_to_be_checked()
    switch.press("Space")
    expect(switch).to_be_checked()
    for mode in ("verification", "physics"):
        if mode == "physics":
            nav.locator("[data-view=physics]").click()
        for width in (1024, 1151, 1201, 1326, 1440):
            page.set_viewport_size({"width":width, "height":820})
            assert nav.evaluate("el => el.scrollWidth <= el.clientWidth + 1"), (mode, width)


@pytest.mark.parametrize("query,width", [("?example=Twin%20heaters", 1024), ("?volume&example=Thermal%20vias", 1390)])
def test_verification_drawer(page, query, width):
    """Stream readings into the plot, preserve the study and restore the result tools."""
    page.set_viewport_size({"width":width, "height":820})
    page.goto(url.split("?")[0] + query)
    page.locator(".bar .primary" if "volume" in query else "#solve").click()
    verify = page.get_by_role("button", name="Verification", exact=True)
    verify.click()
    sidebar = page.locator(".studio-inspector .verification-workspace")
    sidebar.wait_for()
    assert not page.locator("dialog[open]").count()
    assert verify.get_attribute("aria-pressed") == "true"
    quality = sidebar.locator(".verification-checks details").filter(has_text="Mesh quality")
    quality.locator("summary").click()
    assert quality.get_by_role("button", name="Inspect mesh").count() == 0
    sidebar.get_by_role("button", name="Settings", exact=True).click()
    assert not quality.is_visible()
    sidebar.get_by_role("button", name="Custom").click()
    target = sidebar.get_by_label("Change target", exact=True)
    target.fill("2.5")
    target.press("Enter")
    sidebar.get_by_role("button", name="Checks", exact=True).click()
    assert "2.5% target" in sidebar.locator(".mesh-action").inner_text()
    sidebar.get_by_role("button", name="Run mesh check", exact=True).click()
    drawer = page.get_by_role("region", name="Mesh convergence graph")
    plot = drawer.get_by_role("img", name="Change in percent by mesh level")
    plot.wait_for(timeout=60000)
    sidebar.locator(".verification-checks .mesh-steps").wait_for(timeout=90000)
    assert plot.locator(".target-label").text_content() == "Target 2.5%"
    steps = plot.locator("circle").count() + 1
    assert steps >= 3
    drawer.get_by_role("button", name="Value", exact=True).click()
    assert drawer.locator("circle").count() == steps
    drawer.get_by_role("button", name="Table").click()
    assert drawer.locator("tbody tr").count() == steps
    drawer.get_by_role("button", name="Convergence", exact=True).click()
    assert not drawer.locator("table").count()
    page.get_by_role("button", name="Results", exact=True).click()
    page.get_by_role("tab", name="Plot").wait_for()
    verify.click()
    plot.wait_for()
    assert plot.locator("circle").count() == steps-1
    plot.locator("circle[role=button]").first.click()
    sidebar.get_by_role("button", name="Return to study", exact=False).click(timeout=30000)
    plot.wait_for()
    for size in (1280, 1024):
        page.set_viewport_size({"width":size, "height":820})
        page.wait_for_function("""() => [...document.querySelectorAll('.verification-workspace,.convergence-slot')].every(
            e => e.scrollWidth <= e.clientWidth+1)""")
        assert plot.is_visible()
    page.get_by_label("Close verification").click()
    drawer.wait_for(state="hidden")


def test_verification_stage_progress(*, page):
    """Keep the mesh number when a worker sends stages without live measurements."""

    streams = []

    def legacy_worker(socket):
        server = socket.connect_to_server()

        def progress(payload):
            if json.loads(payload)["action"]!="refine":
                server.send(payload)
                return
            streams.append(socket)
            for stage in ("Mesh 1/4 · Baseline", "Mesh 2/4 · Global", "3D Maxwell · edge assembly and sparse solve"):
                socket.send(json.dumps({"stage": stage}))

        socket.on_message(progress)

    page.route_web_socket("**/api/run", legacy_worker)
    page.goto(url + "&example=Photonic%20crystal%20cavity")
    page.locator(".bar .primary").click()
    page.get_by_role("button", name="Verification", exact=True).click()
    panel = page.locator(".verification-workspace")
    panel.get_by_role("button", name="Run mesh check", exact=True).click()
    panel.get_by_text("Mesh 2 of 4", exact=False).wait_for()
    panel.get_by_text("3D Maxwell", exact=False).wait_for()
    assert "0 meshes complete" not in panel.inner_text()
    assert "This solver reports values" in panel.inner_text()
    for step, elements, value, change in [("Baseline", 40, 1, None), ("Global", 160, 1.03, 3)]:
        streams[-1].send(json.dumps({"sample": dict(step=step, elements=elements, value=value, change=change)}))
    graph = page.get_by_role("region", name="Mesh convergence graph")
    graph.locator("circle").wait_for()
    assert "Running · 2 meshes" in graph.inner_text()
    panel.get_by_role("button", name="Cancel verification").click()
    panel.get_by_text("Verification cancelled.", exact=False).wait_for()


def test_maxwell_verification_retry(*, page):
    """Retry a failed Maxwell refinement with the original target and completed readings intact."""
    requests = []

    def worker(socket):
        server = socket.connect_to_server()

        def receive(payload):
            if json.loads(payload)["action"]!="refine":
                server.send(payload)
                return
            requests.append(json.loads(payload)["project"])
            if len(requests)>1:
                server.send(payload)
                return
            socket.send(json.dumps({"sample": {"step": "Baseline", "elements": 4608, "value": 0.996247, "change": None}}))
            socket.send(json.dumps({"stage": "Mesh 2/4 · Global"}))
            socket.send(json.dumps({"error": "Maxwell matrix_free solve missed tolerance 1e-08"}))

        socket.on_message(receive)

    page.route_web_socket("**/api/run", worker)
    page.goto(url + "&example=Photonic%20crystal%20cavity")
    page.locator(".bar .primary").click()
    page.get_by_role("button", name="Verification", exact=True).click()
    panel = page.locator(".verification-workspace")
    panel.get_by_role("button", name="Run mesh check", exact=True).click()
    panel.locator("[role=alert]").first.wait_for()
    assert "Verification stopped at mesh 2" in panel.inner_text(), panel.inner_text()
    assert "0.996247" in panel.inner_text()
    panel.get_by_role("button", name="Retry with Auxiliary GMRES").click()
    panel.locator(".verification-checks .mesh-steps").wait_for(timeout=90000)
    assert requests[1]["model"]["linearSolver"] == "auxiliary"
    assert requests[1]["tolerance"] == requests[0]["tolerance"] == 1
    page.get_by_role("group", name="Convergence view").get_by_text("Table").click()
    assert page.locator(".verify-table tbody tr").count() == 4


@pytest.mark.parametrize("name", ["Acoustic cavity modes", "Driven acoustic cavity"])
def test_acoustic_cycle(page, name):
    """Scrub one pressure period and verify the underlying frequency-domain solve."""
    page.goto(url.replace("?volume", "?example=" + name.replace(" ", "%20")))
    page.locator("#solve").click()
    frame = page.get_by_label("Time frame", exact=True)
    frame.wait_for(timeout=30000)
    frame.fill("6")
    assert frame.input_value() == "6"
    page.get_by_role("tab", name="Measure", exact=True).click()
    page.locator(".quality-card:not([open]) > summary .card-title").click()
    page.get_by_role("button", name="Verify solution", exact=True).click()
    panel = page.locator(".verification-workspace")
    panel.locator(".verification-checks .mesh-steps").wait_for(timeout=90000)
    evidence = panel.inner_text()
    assert "Target met" in evidence and "Incomplete evidence" not in evidence, evidence
    assert "Unreported" not in evidence


def test_violin_plate_shading(page):
    """The flat wood between the sound holes should have no triangle-shaped shadows."""
    page.set_viewport_size({"width": 1200, "height": 800})
    page.goto(url + "&example=Antonius%20violin%20plate")
    for view in ("design", "materials"):
        page.locator(f"[data-view={view}]").click()
        page.locator("[data-reference=ready]").wait_for()
        if view == "design":
            page.mouse.move(550, 360)
            page.mouse.wheel(0, -340)
        page.mouse.move(30, 60)
        page.wait_for_timeout(650)
        patch = page.screenshot(clip={"x": 315, "y": 390, "width": 300, "height": 55})
        low, high = page.evaluate("""async png => {
            const image = new Image();
            image.src = "data:image/png;base64," + png;
            await image.decode();
            const canvas = document.createElement("canvas");
            canvas.width = image.width;
            canvas.height = image.height;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(image, 0, 0);
            const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
            const green = pixels.filter((_, i) => i % 4 === 1).sort();
            return [.05, .95].map(q => green[Math.floor(q * green.length)]);
        }""", base64.b64encode(patch).decode())
        assert high > 100 and high - low < 12, (view, low, high)


def test_turbofan_films_and_expansion(page):
    """Edit a passage temperature from the model and play the coupled deformation."""
    page.goto(url + "&example=Cutaway%20turbofan%20engine")
    page.locator("[data-view=physics]").click()
    coolant = page.locator('.cad-contact[data-face="coolant"]')
    coolant.click()
    page.locator('input[aria-label="Blade coolant"]:focus').wait_for()
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.type("395")
    page.keyboard.press("Enter")
    coolant.filter(has_text="395 K").wait_for()
    page.locator('.cad-contact[data-face="liner"]').click()
    assert page.get_by_label("Combustor gas", exact=True).input_value() == "1350"
    page.locator(".bar .primary").click()
    page.locator('[data-result-field="Temperature"]').wait_for(timeout=90000)
    page.get_by_role("button", name="Deformation", exact=True).click()
    page.locator(".shape-controls").get_by_text("Static", exact=True).wait_for()
    page.get_by_role("button", name="Play deformation").wait_for()


def test_violin_solver_modes(page):
    """Request several shapes and switch the displayed mode within a single run."""
    page.goto(url + "&example=Antonius%20violin%20plate")
    page.locator("[data-view=study]").click()
    count = page.get_by_role("spinbutton", name="Eigenmodes")
    assert count.input_value() == "6"
    count.fill("4")
    count.press("Enter")
    page.get_by_role("button", name="Export solver report").wait_for()
    assert page.locator(".study-overview .overview-link").all_inner_texts() == ["Export solver report"]
    page.locator(".bar .primary").click()
    modes = page.get_by_label("Eigenmode", exact=True)
    modes.wait_for(timeout=60000)
    assert modes.locator("option").count() == 4
    assert modes.input_value() == "1"
    page.locator("#plot-settings .plot-layers > summary").click(timeout=60000)
    overlay = page.get_by_role("checkbox", name="Mesh overlay", exact=True)
    assert overlay.is_checked()
    canvas = page.locator(".v-canvas canvas").first
    before = canvas.screenshot()
    modes.select_option("3")
    assert "814" in modes.locator("option:checked").inner_text()
    assert canvas.screenshot() != before
    assert overlay.is_checked()


def test_quick_verification(*, page):
    """Keep the original planar solve and export the refined measurement."""
    page.goto(url.replace("?volume", "?example=Twin%20heaters"))
    page.locator("#solve").click()
    readings = []
    page.on("websocket", lambda socket: socket.on(
        "framereceived", lambda frame: readings.append(json.loads(frame)["sample"])
        if isinstance(frame, str) and frame.startswith('{"sample":') else None
    ))
    page.get_by_role("tab", name="Measure", exact=True).click()
    page.locator(".quality-card:not([open]) > summary .card-title").click()
    page.get_by_role("button", name="Verify solution", exact=True).click()
    panel = page.locator(".verification-workspace")
    panel.locator(".verification-checks .mesh-steps").wait_for(timeout=90000)
    panel.get_by_role("button", name="History", exact=True).click()
    assert panel.locator(".mesh-reading").count() >= 3
    panel.get_by_text("Inspect mesh comparison").click()
    panel.locator(".verify-meshes canvas").nth(1).wait_for()
    with page.expect_download() as exported:
        panel.get_by_role("button", name="Export verification").click()
    report = json.loads(exported.value.path().read_text())
    assert report["refinement"]["sourceRun"] == 1
    history = report["refinement"]["history"]
    assert len(history) >= 3
    assert readings == [{key: row[key] for key in ("step", "value", "elements", "change")} for row in history]


def test_microbridge(*, browser, errors):
    """Exercise microbridge."""
    bridge = browser.new_page(viewport={"width": 1440, "height": 920})
    bridge.on("pageerror", lambda error: errors.append(str(error)))
    bridge.goto(url + "&example=Perforated%20bridge")
    bridge.locator(".bar .primary").click()
    bridge.locator("[data-view=result][aria-pressed=true]").wait_for()
    bridge.get_by_role("button", name="Verification", exact=True).click()
    panel = bridge.locator(".verification-workspace")
    panel.get_by_role("button", name="History", exact=True).click()
    assert "Starting mesh" in panel.inner_text()
    panel.get_by_role("button", name="Checks", exact=True).click()
    panel.get_by_role("button", name="Run mesh check", exact=True).click()
    panel.get_by_text("Verification in progress", exact=True).wait_for()
    assert not panel.locator(".verify-heading").is_visible()
    assert not panel.get_by_role("button", name="Export verification").is_visible()
    panel.locator(".verification-checks .mesh-steps").wait_for(timeout=90000)
    panel.get_by_role("button", name="Settings", exact=True).click()
    expect(panel.locator(".verify-verdict")).to_have_text(re.compile("Verification passed|Mesh target met with warnings"))
    assert panel.get_by_role("button", name="1%", exact=True).get_attribute("aria-pressed") == "true"
    bridge.get_by_role("group", name="Convergence view").get_by_text("Table").click()
    history = bridge.locator(".verify-table").inner_text()
    assert "Local · Bridge" in history and "Global" in history
    panel.get_by_role("button", name="History", exact=True).click()
    assert panel.locator(".mesh-reading").count() >= 3
    panel.get_by_text("Inspect mesh comparison").click()
    panel.locator(".verify-meshes canvas").first.wait_for()
    assert panel.locator(".verify-meshes canvas").count() == 2
    panel.get_by_role("button", name="Show refinement indicator").click()
    assert bridge.locator("[data-result-field]:visible").first.get_attribute("data-result-field") == "Flux jump indicator"
    bridge.get_by_role("button", name="Clip", exact=True).click()
    bridge.get_by_label("Clipping box", exact=True).check()
    limit = bridge.get_by_label("X maximum", exact=True)
    limit.press("ArrowRight")
    assert limit.input_value() == "36"
    assert not bridge.get_by_label("Plane position", exact=True).is_visible()
    bridge.get_by_role("button", name="Reset bounds").click()
    assert limit.input_value() == "50"
    bridge.get_by_label("Clipping box", exact=True).uncheck()
    bridge.get_by_role("button", name="Publish", exact=True).click()
    for label, marker in (("HTML report", "Baseline"), ("VTK", "UNSTRUCTURED_GRID"), ("LaTeX", "ensuremath")):
        with bridge.expect_download() as exported:
            bridge.get_by_text(label + " ↓", exact=True).click()
        assert marker in exported.value.path().read_text(encoding="utf-8")
        if label == "HTML report":
            with TemporaryDirectory() as directory:
                report = Path(directory) / "study.html"
                exported.value.save_as(report)
                offline = browser.new_page(offline=True)
                offline.goto(report.as_uri())
                before = offline.locator("#cut").evaluate("canvas => canvas.toDataURL()")
                offline.select_option("#normal", "0")
                offline.locator("#depth").fill("200")
                offline.wait_for_function("before => document.querySelector('#cut').toDataURL() !== before", arg=before)
                assert "µm" in offline.locator("#distance").inner_text()
                offline.close()
    bridge.goto(url + "&example=Self-heating%20microbridge")
    bridge.locator("[data-view=study]").click()
    bridge.get_by_role("group", name="Study type", exact=True).get_by_role("button", name="Transient", exact=True).click()
    bridge.locator(".bar .primary").click()
    frames = bridge.get_by_label("Time frame", exact=True)
    frames.wait_for(timeout=60000)
    assert frames.input_value() == "20"
    frames.fill("7")
    bridge.get_by_role("tab", name="Measure").click()
    bridge.get_by_text("Time history", exact=True).click()
    with bridge.expect_download() as trace:
        bridge.get_by_text("Export trace", exact=True).click()
    rows = trace.value.path().read_text().splitlines()
    assert len(rows) == 22 and rows[8].startswith("350,")
    bridge.get_by_role("tab", name="Plot").click()
    bridge.get_by_text("Isosurface", exact=True).click()
    assert "µm³" in bridge.locator(".v-controls output").inner_text()
    with bridge.expect_download() as save:
        bridge.get_by_title("Save 3D project", exact=True).click()
    with TemporaryDirectory() as folder:
        snapshot = Path(folder) / "microbridge.ofem"
        save.value.save_as(snapshot)
        bridge.goto(url.split("?")[0])
        bridge.locator("input[type=file]").first.set_input_files(snapshot)
        frames.wait_for()
        assert frames.input_value() == "7"
    bridge.goto(url.split("?")[0] + "?example=Directional%20coupler")
    open_editor_tool(bridge, "Sweep and inspect fields")
    bridge.locator("#solve").click()
    export = bridge.get_by_text("Export dispersion", exact=True)
    export.wait_for(timeout=90000)
    assert "Minimum overlap" in bridge.locator(".model2").inner_text()
    with bridge.expect_download() as table:
        export.click()
    rows = table.value.path().read_text().splitlines()
    assert len(rows) == 4 and float(rows[2].split(",")[0]) == 1550
    bridge.close()


def test_dielectric_sphere(*, browser, errors):
    """Exercise dielectric sphere."""
    sphere = browser.new_page(viewport={"width": 1366, "height": 768})
    sphere.on("pageerror", lambda error: errors.append(str(error)))
    sphere.goto(url.split("?")[0])
    sphere.get_by_label("Search examples").fill("Dielectric sphere")
    sphere.locator(".home-grid .model").click()
    sphere.locator("[data-view=physics]").click()
    sphere.locator(".physics-sections").get_by_text("Boundaries").click()
    sphere.get_by_role("group", name="Region", exact=True).get_by_text("Sphere", exact=True).click()
    options = sphere.get_by_role("group", name="Apply boundary to")
    assert options.get_by_role("button").all_inner_texts() == ["Entire surface", "Individual triangles"]
    options.get_by_text("Entire surface").click()
    sphere.locator(".bc3").get_by_text("Sphere · Entire surface").wait_for()
    options.get_by_text("Individual triangles").click()
    canvas = sphere.locator('canvas[aria-label="3D model"][aria-busy="false"]')
    bounds = canvas.bounding_box()
    # Pick the visible sphere above its terminal badge.
    badge = sphere.get_by_role("button", name="Inspect terminal").first.bounding_box()
    canvas.click(position={"x": badge["x"] + badge["width"]/2 - bounds["x"], "y": badge["y"] - 10 - bounds["y"]})
    sphere.locator(".bc3").get_by_text("1 triangle", exact=True).wait_for()
    sphere.close()


def test_scattering_post(*, browser, errors):
    """Exercise scattering post."""
    post = browser.new_page(viewport={"width": 1366, "height": 768})
    post.on("pageerror", lambda error: errors.append(str(error)))
    post.goto(url.split("?")[0])
    post.get_by_label("Search examples").fill("Scattering post")
    post.locator(".home-grid .model").click()
    post.locator("[data-view=study]").click()
    post.get_by_role("combobox", name="Linear solver").select_option("direct")
    post.locator("[data-view=mesh]").click()
    post.locator(".mesh-advanced > summary").click()
    post.get_by_label("Choose a region").click()
    post.get_by_label("Refinement region").select_option(label="Cylinder")
    cylinder = post.get_by_role("group", name="Cylinder refinement")
    more = cylinder.get_by_role("button", name="More refinement for Cylinder")
    sizing = post.locator(".mesh-sizing:not([disabled])")
    counts = post.get_by_role("region", name="Mesh quality")
    for _ in range(8):
        sizing.wait_for()
        if more.is_disabled():
            break
        previous = counts.inner_text()
        spacing = cylinder.locator("output").inner_text()
        more.click()
        assert counts.is_visible()
    # The admission limit depends on available RAM and the selected solver.
    cylinder.get_by_text(re.compile(r"Mesh kept · (?:limit of [\d,]+ tetrahedra|next step exceeds budget)")).wait_for(timeout=10000)
    assert counts.inner_text() == previous
    assert cylinder.locator("output").inner_text() == spacing
    assert more.is_disabled() and post.locator(".bar .primary").is_enabled()
    assert not post.get_by_text("Fit mesh to budget").count()
    post.locator("[data-view=study]").click()
    solver_choice = post.get_by_role("combobox", name="Linear solver")
    solver_choice.wait_for()
    assert solver_choice.input_value() == "direct"
    post.locator("[data-view=mesh]").click()
    post.locator(".mesh-advanced > summary").click()
    cylinder.get_by_role("button", name="Less refinement for Cylinder").click()
    sizing.wait_for()
    assert more.is_enabled() and not cylinder.locator(".mesh-note").count()
    post.locator("[data-view=study]").click()
    solver_choice.select_option("auto")
    post.locator("[data-view=physics]").click()
    post.get_by_role("combobox", name="Ports", exact=True).select_option("both")
    post.locator("[data-view=mesh]").click()
    post.locator(".mesh-advanced > summary").click()
    post.get_by_label("Nz", exact=True).fill("90")
    post.get_by_label("Nz", exact=True).press("Tab")
    post.get_by_text("Matrix-free GMRES", exact=True).wait_for(timeout=15000)
    post.close()


def test_newton_history(page):
    """Choose load control and inspect an actual nonlinear equilibrium."""
    from inspect import signature
    from OptiFEM.device_physics import loaded_solid

    if "continuation" not in signature(loaded_solid).parameters:
        pytest.skip("This engine predates continuation diagnostics")
    page.goto(url + "&example=Compression%20twist%20coupling")
    page.get_by_role("button", name="Physics", exact=True).click()
    control = page.get_by_label("Continuation", exact=True)
    assert control.input_value() == "auto"
    control.select_option("load")
    page.locator(".bar .primary").click()
    page.locator("[data-view=result][aria-pressed=true]").wait_for(timeout=120000)
    page.get_by_role("tab", name="Measure", exact=True).click()
    page.get_by_text("Solver diagnostics", exact=True).click()
    page.get_by_text("Newton history", exact=False).click()
    page.locator("summary").filter(has_text="Load 100%").click()
    page.get_by_role("columnheader", name="Damping").wait_for()


@pytest.mark.parametrize("name,scale", [("Compression twist coupling", "3×"), ("Double diamond flexure", "2.5×")])
def test_compression_preview(page, name, scale):
    """Check that the magnified preview can be compared with the true motion."""
    page.goto(url + "&example=" + name.replace(" ", "%20"))
    page.locator(".bar .primary").click()
    page.locator("[data-view=result][aria-pressed=true]").wait_for(timeout=120000)
    factor = page.get_by_role("button", name=scale, exact=True)
    factor.click()
    page.get_by_role("button", name="True scale", exact=True).click()
    assert factor.is_visible()
    page.locator(".shape-controls").get_by_text("Static", exact=True).wait_for()
    page.get_by_role("button", name="Play deformation").wait_for()
    export = page.get_by_role("tab", name="Export", exact=True)
    assert not page.get_by_role("button", name="Camera path").count()
    export.click()
    assert not page.get_by_role("button", name="Animated GIF").count()
    page.set_viewport_size({"width": 1024, "height": 844})
    button = page.get_by_role("button", name="Still image PNG", exact=True)
    assert button.is_visible()
    assert button.evaluate("el => el.getBoundingClientRect().right <= innerWidth")


def test_gear_deformation_pause(page):
    page.goto(url + "&example=Coaxial%20magnetic%20gear")
    page.locator(".bar .primary").click()
    page.get_by_role("button", name="Deformation", exact=True).click(timeout=90000)
    page.get_by_role("tab", name="Motion", exact=True).click()
    preview = page.locator(".viewport-preview")
    slider = preview.get_by_label("Displayed deformation percentage")
    canvas = page.locator(".plots3 canvas").first
    angle = page.get_by_label("Inspect angle", exact=True)
    orientation = angle.input_value()
    for _ in range(2):
        start = slider.input_value()
        position = slider.bounding_box()
        preview.get_by_role("button", name="Play deformation").click()
        page.wait_for_function(
            "([slider, start]) => Math.abs(slider.value - start) > 10",
            arg=[slider.element_handle(), start], timeout=10000,
        )
        assert slider.bounding_box() == position
        preview.get_by_role("button", name="Pause deformation").click()
        paused = slider.input_value()
        expect(preview.locator(".motion-heading span")).to_have_text(paused + "%")
        image = canvas.evaluate("c => c.toDataURL()")
        page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))")
        assert canvas.evaluate("c => c.toDataURL()") == image
        assert slider.input_value() == paused
        assert angle.input_value() == orientation
    slider.fill("40")
    expect(preview.locator(".motion-heading span")).to_have_text("40%")
    preview.get_by_role("button", name="Reset deformation").click()
    expect(slider).to_have_value("100")


def test_recorded_deformation(page):
    """The Plot button and timeline control the same recorded motion."""
    page.goto(url + "&example=Pulse-loaded%20cantilever")
    page.locator(".bar .primary").click()
    page.get_by_role("tab", name="Motion", exact=True).click()
    play = page.get_by_role("button", name="Play deformation")
    play.wait_for(timeout=90000)
    play.click()
    frame = page.get_by_label("Time frame", exact=True)
    page.wait_for_function("input => +input.value > 0 && +input.value < +input.max", arg=frame.element_handle())
    page.get_by_role("button", name="Pause deformation").click()
    assert play.is_visible()
    assert page.locator(".time-strip").get_by_role("button", name="Play", exact=True).is_visible()


def test_volume_physics(*, page):
    """Exercise volume physics."""
    page.goto(url + "&example=Thermal%20vias")
    page.locator("[data-view=mesh]").click()
    page.get_by_role("button", name="Adaptive refinement", exact=True).click()
    page.locator(".mesh-advanced > summary").click()
    page.get_by_text("Change target", exact=True).wait_for()
    page.get_by_role("button",name="High",exact=True).click()
    assert float(page.get_by_label("Change target",exact=True).input_value())==0.1
    page.get_by_role("button", name="Adaptive refinement", exact=True).click()
    page.get_by_role("button", name="Coarse", exact=True).click()
    page.locator("[data-view=physics]").click()
    page.get_by_text("Thermal expansion", exact=True).click()
    page.locator(".bar .primary").click()
    page.locator("[data-view=result][aria-pressed=true]").wait_for(timeout=30000)
    # Thermal studies open on the temperature surface even with expansion enabled.
    assert page.get_by_role("button", name="Surface", exact=True).get_attribute("aria-pressed") == "true"
    page.get_by_role("button", name="Deformation", exact=True).click()
    page.locator(".shape-controls").get_by_text("Static", exact=True).wait_for()
    page.get_by_role("button", name="Play deformation").wait_for()
    page.goto(url + "&example=Twin%20bead%20capacitor")
    page.locator(".studio-navigation [data-view=physics]").click()
    labels = page.locator(".cad-contact")
    labels.nth(1).wait_for()
    assert labels.all_inner_texts() == ["1 V", "⏚ 0 V"]
    # Sample the anode just above its voltage label. A second fitted
    # skin used to expose blue material patches through the orange.
    label = labels.first.bounding_box()
    sample = page.screenshot(clip=dict(x=label["x"], y=label["y"]-16, width=label["width"], height=14))
    orange = page.evaluate("""async png => {
        const image = new Image();
        image.src = "data:image/png;base64," + png;
        await image.decode();
        const ctx = document.createElement("canvas").getContext("2d");
        ctx.drawImage(image, 0, 0);
        const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
        let count = 0;
        for (let i=0; i<pixels.length; i+=4) if (pixels[i] > pixels[i+2]) count++;
        return count / (pixels.length / 4);
    }""", base64.b64encode(sample).decode())
    assert orange > 0.98
    for index, text in [(1, "Assign ground · Cathode"), (0, "Assign terminal · Anode")]:
        label = labels.nth(index).bounding_box()
        page.mouse.click(label["x"]-6, label["y"]+10)
        page.get_by_text(text, exact=True).wait_for()
    page.locator(".bar .primary").click()
    page.locator("[data-view=result][aria-pressed=true]").wait_for(timeout=45000)
    page.get_by_role("button", name="Streamlines", exact=True).click()
    page.get_by_role("tab", name="Plot", exact=True).click()
    page.locator("#plot-settings .field-visual > summary").click()
    page.get_by_text("Trace positive charges", exact=True).click()
    page.get_by_text("Drift window", exact=False).first.wait_for()
    page.goto(url.split("?")[0] + "?volume&example=Expanding%20photonic%20pillar")
    page.locator(".studio-navigation [data-view=physics]").click()
    page.get_by_text("Index / strain", exact=True).first.wait_for()
    page.locator(".model-equations > summary").first.click()
    assert "∇·u" in page.locator(".governing").first.inner_text()
    page.locator(".bar .primary").click()
    page.wait_for_selector("footer:has-text('Solved'),[role=alert]", timeout=95000)
    assert "Solved" in page.locator("footer").inner_text()
    page.goto(url.split("?")[0] + "?volume&example=Mie%20sphere")
    page.locator(".bar .primary").click()
    page.wait_for_selector("footer:has-text('Solved'),[role=alert]", timeout=95000)
    print(page.locator("footer").inner_text())
    assert "Solved" in page.locator("footer").inner_text()


def test_equation_archives(*, page):
    """Exercise equation archives."""
    with TemporaryDirectory() as folder:
        for dimension in (2, 3):
            page.goto(url.split("?")[0] + ("?editor" if dimension == 2 else "?volume"))
            page.locator(".studio-navigation [data-view=physics]").click()
            page.locator(".custom-equations summary").click()
            page.get_by_role("button", name="Create equations").click()
            pane = page.get_by_role("dialog")
            face = pane.get_by_label("Boundary condition −X", exact=True)
            face.select_option("flux")
            assert face.input_value() == "flux"
            face.select_option("exchange")
            pane.get_by_label("Transfer h −X").fill("250")
            face.select_option("fixed")
            boundary = pane.get_by_label("Boundary value +X", exact=True)
            pane.get_by_text("Nonlinear source",exact=True).click()
            pane.get_by_label("Nonlinear source",exact=True).fill("-k1*u**2")
            boundary.fill("1,0")
            assert boundary.input_value() == "1.0"
            pane.get_by_text("Apply equations", exact=True).click()
            page.locator("#solve" if dimension == 2 else ".bar .primary").click()
            page.locator(".studio-navigation [data-view=result][aria-pressed=true]").wait_for(timeout=30000)
            field = page.get_by_role("combobox", name="Field" if dimension == 2 else "3D field", exact=True)
            assert field.is_visible() and field.get_by_role("option").count() == 1
            assert not page.locator(".domain-range").is_visible()
            page.get_by_role("tab", name="Measure", exact=True).click()
            assert page.locator(".domain-range dt").all_text_contents() == ["Minimum", "Maximum", "Mean"]
            assert not page.locator(".domain-range button").count()
            page.get_by_role("tab", name="Plot", exact=True).click()
            solve = page.locator("#solve" if dimension == 2 else ".bar .primary")
            solve.click()
            page.locator(".results-caption").get_by_text("Run 2", exact=True).wait_for(timeout=30000)
            page.get_by_role("tab", name="Compare", exact=True).click()
            page.get_by_role("button", name="Keep as reference").click()
            solve.click()
            page.get_by_role("tab", name="Plot", exact=True).click()
            page.locator(".results-caption").get_by_text("Run 3", exact=True).wait_for(timeout=30000)
            page.get_by_role("button", name="Runs", exact=True).click()
            pane.get_by_text("Add field", exact=True).click()
            with page.expect_download() as save:
                page.get_by_title("Save project" if dimension == 2 else "Save 3D project", exact=True).click()
            destination = Path(folder) / f"test{dimension}.ofem"
            save.value.save_as(destination)
            archive = json.loads(gzip.decompress(destination.read_bytes()))
            runs = archive["state"]["runs"]
            assert [entry["run" if dimension == 2 else "id"] for entry in runs] == [3, 2]
            result = runs[0]["data"]
            assert abs(float(result["metrics"][0][1]) - 0.5) < 1e-8
            assert len(result["fields"]) == 2
            page.goto(url.split("?")[0])
            page.locator("input[type=file]").first.set_input_files(destination)
            page.locator(".studio-navigation [data-view=result][aria-pressed=true]").wait_for()


@pytest.mark.parametrize("example,field,other,last", [
    ("Transient%20microheater", "Temperature", "Heat flux", 24),
    ("Processor%20power%20burst", "Temperature", "Heat flux", 20),
    ("Power%20connector%20pulse", "Temperature", "Heat flux", 20),
    ("Coolant%20filter%20fouling", "Speed", "Pressure", 8),
    ("Lid-driven%20cavity", "Speed", "Pressure", 6),
])
def test_volume_time_playback(page, example, field, other, last):
    """Restart from the final frame, pause, scrub and recover from a final-only field."""
    page.goto(url + "&example=" + example)
    page.locator(".bar .primary").click()
    frame = page.get_by_label("Time frame", exact=True)
    frame.wait_for(timeout=60000)
    assert frame.input_value() == str(last)
    play = page.get_by_role("button", name="Play", exact=True)
    assert play.is_visible() and page.locator(".time-strip").filter(has=frame).get_by_role("button", name="Play", exact=True).count() == 1
    play.click()
    page.wait_for_function("""() => {
        const slider = document.querySelector('[aria-label="Time frame"]')
        return +slider.value > 0 && +slider.value < +slider.max
    }""")
    page.get_by_role("button", name="Pause", exact=True).click()
    frame.press("Home")
    assert frame.input_value() == "0"
    select_plot_field(page, other)
    assert not frame.count()
    assert not play.count()
    page.get_by_role("button", name=f"Show {field} playback").click()
    frame.wait_for()
    frame.press("End")
    assert frame.input_value() == str(last)


def test_gallery_framing(page):
    """Keep centered captures intact and remove the reserved margin from editor views."""
    page.emulate_media(reduced_motion="no-preference")
    page.goto(url.split("?")[0])
    showcases = page.locator(".showcase-strip article")
    busbar = showcases.filter(has_text="EV battery module busbar").locator("img")
    expect(busbar).to_have_css("object-view-box", "inset(0px 26% 0px 0px)")
    cards = page.locator(".home-grid .model")
    rotor = cards.filter(has_text="Jet turbine rotor").locator("img")
    fiber = cards.filter(has_text="Hollow-core antiresonant fiber").locator("img")
    fiber.scroll_into_view_if_needed()
    expect(fiber).to_have_attribute("data-motion", "surface")
    expect(fiber).to_have_css("object-view-box", "inset(8% 0px)")
    expect(rotor).to_have_css("object-view-box", "inset(25% 15% 5%)")
    page.get_by_role("button", name="Pause previews").click()
    expect(rotor).to_have_css("object-view-box", "inset(25% 15% 5%)")
    expect(fiber).to_have_css("object-view-box", "none")
    modes = page.get_by_role("group", name="Example preview")
    for mode in ("Geometry", "Mesh"):
        modes.get_by_role("button", name=mode, exact=True).click()
        expect(rotor).to_have_css("object-view-box", "none")


def test_visible_gallery_previews(page):
    """Scrolling loads clips on demand and drops the previous row back to posters."""
    page.set_viewport_size({"width": 1280, "height": 800})
    page.emulate_media(reduced_motion="no-preference")
    clips = set()
    page.on("request", lambda r: clips.add(r.url) if "-time.webp" in r.url else None)
    page.goto(url.split("?")[0] + "?gallery=3d")
    pictures = page.locator(".home-grid .model img.native-preview")
    moving = page.locator(".home-grid img[data-motion]")
    moving.first.wait_for()
    first = moving.first.element_handle()
    assert 0 < len(clips) < pictures.count() / 2
    assert "thumbnail.webp" in pictures.last.get_attribute("src")
    pictures.last.scroll_into_view_if_needed()
    page.wait_for_function("img => img.src.includes('thumbnail.webp')", arg=first)
    moving.first.wait_for()
    assert moving.evaluate_all("imgs => imgs.every(img => img.getBoundingClientRect().bottom > 0)")
    page.get_by_role("button", name="Pause previews").click()
    assert moving.count() == 0


@pytest.mark.parametrize("name", ["Transient microheater", "Ceramic feedthrough", "Thermal vias", "Reinforced trim tab", "300 GHz grating mirror", "Photonic crystal channel", "Split-ring metamaterial"])
def test_animated_gallery(page, name):
    """Animated previews respect pause, mesh view and reduced motion."""
    page.emulate_media(reduced_motion="no-preference")
    page.goto(url.split("?")[0] + "?gallery=3d")
    page.get_by_label("Search examples").fill(name)
    picture = page.locator(".home-grid .model").filter(has_text=name).first.locator("img")
    page.wait_for_function("img => img.src.includes('time.webp')", arg=picture.element_handle())
    picture.evaluate("img => img.decode()")
    assert "time.webp" in picture.get_attribute("src")
    if name in {"300 GHz grating mirror", "Photonic crystal channel", "Split-ring metamaterial"}:
        assert picture.get_attribute("data-motion") == "wavefield"
        assert picture.get_attribute("alt") == "Wave propagation"
        assert picture.get_attribute("data-full-frame") == "false"
    first = picture.screenshot()
    page.wait_for_timeout(950)
    assert picture.screenshot() != first
    page.get_by_role("button", name="Pause previews").click()
    assert "thumbnail.webp" in picture.get_attribute("src")
    page.get_by_role("button", name="Animate previews").click()
    assert "time.webp" in picture.get_attribute("src")
    modes = page.get_by_role("group", name="Example preview")
    modes.get_by_role("button", name="Mesh").click()
    assert "mesh.webp" in picture.get_attribute("src")
    modes.get_by_role("button", name="Solution").click()
    page.emulate_media(reduced_motion="reduce")
    page.get_by_role("button", name="Animate previews").wait_for()
    assert "thumbnail.webp" in picture.get_attribute("src")


def test_heat_pulses(*, page):
    """Exercise heat pulses."""
    page.goto(url.split("?")[0])
    page.get_by_label("Search examples").fill("Heat pulses")
    page.locator('.home-grid .model[data-dimension="2D"]').click()
    timeline = page.get_by_role("slider", name="Time frame")
    timeline.wait_for()
    assert timeline.input_value() == "40"
    # The time label must never move the track as the digit count changes.
    track = timeline.bounding_box()
    viewport = page.locator(".plots .viewport:visible").first
    final_frame = viewport.screenshot(animations="disabled")
    page.get_by_role("tab", name="Measure", exact=True).click()
    page.get_by_role("button", name="Distribution", exact=True).click()
    page.get_by_role("button", name="Export distribution").wait_for()
    page.get_by_label("Histogram bins").select_option("16")
    page.get_by_label("Field threshold").fill("0")
    assert "100% of area" in page.locator(".measure-grid").inner_text()
    with page.expect_download() as exported:
        page.get_by_role("button", name="Export distribution").click()
    bins = list(csv.DictReader(exported.value.path().read_text().splitlines()))
    assert len(bins) == 16 and sum(float(b["area_fraction"]) for b in bins) == pytest.approx(1)
    page.get_by_role("tab", name="Measure", exact=True).click()
    page.get_by_role("button", name="Distribution", exact=True).click()
    page.get_by_role("button", name="Play", exact=True).click()
    page.wait_for_function("document.querySelector('.time-strip input').valueAsNumber < 40")
    page.get_by_role("button", name="Pause", exact=True).click()
    timeline.press("Home")
    assert timeline.get_attribute("aria-valuetext") == "0 ns"
    assert timeline.bounding_box() == track
    assert viewport.screenshot(animations="disabled") != final_frame
    page.get_by_role("button", name="Next frame").click()
    assert timeline.input_value() == "1"
    page.get_by_role("button", name="Previous frame").click()
    page.get_by_role("tab", name="Plot", exact=True).click()
    page.get_by_label("Smooth within materials").check()
    page.locator("#plot-settings .map-layers > summary").click(timeout=60000)
    page.get_by_label("Isolines").check()
    page.keyboard.press("Escape")
    page.get_by_role("slider", name="Upper color limit").press("ArrowLeft")
    page.get_by_role("button", name="Auto range").click()
    page.get_by_role("button", name="Reverse playback").click()
    page.get_by_role("button", name="Loop playback").click()
    page.get_by_role("button", name="Play", exact=True).click()
    page.wait_for_function("document.querySelector('.time-strip input').valueAsNumber > 0")
    page.get_by_role("button", name="Pause", exact=True).click()
    timeline.press("Home")
    page.get_by_role("tab", name="Measure", exact=True).click()
    page.locator(".domain-range").wait_for()
    page.get_by_text("Time history", exact=True).click()
    page.get_by_role("img", name="Point probe over time").wait_for()
    with TemporaryDirectory() as folder:
        with page.expect_download() as save:
            page.get_by_title("Save project", exact=True).click()
        destination = Path(folder) / "pulses.ofem"
        save.value.save_as(destination)
        page.goto(url.split("?")[0])
        page.locator("input[type=file]").first.set_input_files(destination)
        timeline.wait_for()
        assert timeline.input_value() == "0"
    page.get_by_role("tab", name="Compare", exact=True).click()
    page.get_by_role("button", name="Keep as reference").click()
    page.locator(".studio-navigation [data-view=study]").click()
    page.get_by_role("button", name="More time steps").click()
    page.get_by_text("Steady", exact=True).click()
    assert not page.get_by_label("Duration", exact=True).count()
    page.get_by_text("Transient", exact=True).click()
    page.locator("#solve").click()
    timeline.wait_for()
    assert timeline.input_value() == "50"
    # The reference was captured at zero on a different time grid.
    time_labels = page.locator(".plots.paired .run-label")
    time_labels.nth(1).wait_for()
    timeline.fill("25")
    midpoint = [label.split(" · ")[-1] for label in time_labels.all_inner_texts()]
    assert len(midpoint) == 2 and midpoint[0] == midpoint[1] and midpoint[0] != "0 ns"
    timeline.press("Home")
    assert all(label.endswith(" · 0 ns") for label in time_labels.all_inner_texts())


@pytest.mark.parametrize(("name", "fps"), [("Particle flow cell", 5), ("Elliptical fiber", 15)])
def test_planar_gif(page, name, fps):
    """Export a time history or a vector cycle without changing the selected frame."""
    page.goto(url.split("?")[0] + "?example=" + name.replace(" ", "%20"))
    page.locator("#solve").click()
    if name == "Particle flow cell":
        slider = page.get_by_label("Time frame", exact=True)
        slider.fill("20", timeout=90000)
    else:
        page.get_by_role("group", name="Field view").get_by_role("button", name="Vectors", exact=True).click(timeout=60000)
    page.get_by_role("tab", name="Export", exact=True).click()
    rate = page.get_by_role("combobox", name="GIF frame rate")
    assert rate.input_value() == "10"
    rate.select_option(str(fps))
    with page.expect_download(timeout=90000) as clip:
        page.get_by_role("button", name="Animated GIF").click()
    assert_gif_timing(clip.value.path(), fps)
    if name == "Particle flow cell":
        assert slider.input_value() == "20"


def test_optical_phase(*, page):
    """Exercise optical phase."""
    page.goto(url.split("?")[0] + "?example=Elliptical%20fiber")
    page.locator("#solve").click()
    views = page.get_by_role("group", name="Field view")
    views.wait_for(timeout=60000)
    map_button = views.get_by_role("button", name="Map", exact=True)
    initial_position = map_button.bounding_box()
    views.get_by_role("button", name="Surface", exact=True).click()
    page.locator(".field-lab .scene-view canvas").wait_for()
    page.get_by_role("button", name="Look along x").click()
    export_view = page.get_by_role("tab", name="Export", exact=True)
    formats = page.locator(".result-files")
    export_view.click()
    assert formats.is_visible() and not formats.get_by_text("Animated SVG").count()
    page.get_by_role("tab", name="Plot", exact=True).click()
    assert not formats.is_visible()
    assert views.get_by_role("button", name="Surface", exact=True).get_attribute("aria-pressed") == "true"
    assert map_button.bounding_box() == initial_position
    views.get_by_role("button", name="Vectors", exact=True).click()
    page.locator(".vector-view").wait_for()
    page.locator(".field-picker-trigger").click()
    page.locator(".field-picker").get_by_text("H", exact=True).click()
    page.keyboard.press("Escape")
    vector = page.get_by_role("group", name="Vector field", exact=True)
    assert vector.get_by_role("button", name="H", exact=True).get_attribute("aria-pressed") == "true"
    assert views.get_by_role("button", name="Vectors", exact=True).get_attribute("aria-pressed") == "true"
    vector.get_by_role("button", name="E", exact=True).click()
    page.locator(".field-picker-trigger").click()
    assert page.locator(".field-picker").get_by_text("E", exact=True).get_attribute("aria-pressed") == "true"
    page.keyboard.press("Escape")
    page.get_by_role("button", name="Zoom in").click()
    assert page.get_by_role("button", name="Fit view").inner_text() == "125%"
    page.get_by_role("button", name="Fit view").click()
    export_view.click()
    with page.expect_download() as image:
        formats.get_by_text("SVG", exact=True).click()
    assert "<svg" in image.value.path().read_text()
    page.get_by_role("tab", name="Plot", exact=True).click()
    assert not formats.is_visible()
    export_view.click()
    with page.expect_download() as animation:
        formats.get_by_text("Animated SVG", exact=True).click()
    assert "<animate" in animation.value.path().read_text()
    page.get_by_role("tab", name="Plot", exact=True).click()
    assert not formats.is_visible()
    page.get_by_role("button", name="Play phase").click()
    page.wait_for_function("document.querySelector('.lab-tools input[type=range]').valueAsNumber > 0")
    page.get_by_role("button", name="Pause phase").click()
    page.keyboard.press("Escape")
    page.locator("#canvas").wait_for()
    assert map_button.get_attribute("aria-pressed") == "true"


def test_live_preview(*, page):
    """Exercise live preview."""
    page.goto(url.split("?")[0] + "?example=Current%20bottleneck")
    page.locator(".tree").get_by_text("Neck", exact=True).click()
    preview = page.locator(".live-design")
    assert not preview.count()
    open_editor_tool(page, "Compare design candidates")
    page.get_by_text("Sensitivity ↗", exact=True).click()
    preview.locator(".design-rank").wait_for(timeout=30000)
    assert "Possible contact loss" in preview.inner_text()
    height = page.get_by_label("Height", exact=True)
    height.fill("0.3 µm")
    height.press("Tab")
    preview.get_by_text("Height 0.25 → 0.3 µm", exact=True).wait_for()
    page.wait_for_function(
        """() => {
            const rows = document.querySelectorAll('.live-design .design-row');
            return rows.length === 2 && rows[0].lastChild.textContent !== rows[1].lastChild.textContent;
        }""", timeout=30000,
    )
    page.locator("#solve").click()
    page.get_by_text("Coupling sequence", exact=True).click(timeout=30000)
    path = page.get_by_role("list", name="Coupled fields")
    assert not path.locator("button,select").count()
    field = page.get_by_role("combobox", name="Field", exact=True)
    for name in ("Joule heating", "Temperature"):
        field.select_option(value=field.locator("option").filter(has_text=name).first.get_attribute("value"))
        assert path.locator("[aria-current=step]").inner_text().endswith(name)
    page.get_by_text("Hotspot ·", exact=False).first.wait_for()


def test_fluidics(*, page):
    """Exercise fluidics."""
    page.goto(url.split("?")[0] + "?example=Cylinder%20wake")
    page.locator(".studio-navigation [data-view=study]").click()
    duration = page.get_by_label("Duration", exact=True)
    duration.fill("10 µs")
    duration.press("Tab")
    page.locator("#solve").click()
    report = page.get_by_role("region", name="Diagnostics")
    report.get_by_text("Recording window too short").wait_for()
    assert "10 µs" in report.inner_text()
    report.get_by_text("Numerical details").click()
    assert "cells per step" in report.inner_text()
    assert "Recording window" not in page.locator("footer .studio-status").inner_text()
    assert "cells per step" not in page.locator("footer .studio-status").inner_text()
    report.get_by_role("button", name="Study → Duration").click()
    page.locator('input[aria-label="Duration"]:focus').wait_for()
    duration.fill("210 ms")
    duration.press("Tab")
    page.locator("#solve").click()
    frame = page.get_by_label("Time frame", exact=True)
    frame.wait_for(timeout=90000)
    assert "St ≈" in page.locator(".reading").first.inner_text()
    page.locator(".plot-field select").get_by_role("option", name=re.compile(r"^Vorticity\b")).first.wait_for(state="attached")
    initial_frame = frame.input_value()
    page.get_by_role("button", name="Play", exact=True).click()
    page.wait_for_function("previous => document.querySelector('.time-strip input').value !== previous", arg=initial_frame)
    page.get_by_role("button", name="Pause", exact=True).click()
    page.goto(url.split("?")[0] + "?example=Turbulent%20channel")
    page.locator("#solve").click()
    page.locator(".plot-field select").get_by_role("option", name=re.compile(r"^Eddy viscosity ratio\b")).first.wait_for(state="attached")
    page.locator(".studio-navigation [data-view=study]").click()
    page.get_by_label("Duration", exact=True).wait_for()
    page.goto(url.split("?")[0] + "?example=Particle%20flow%20cell")
    page.locator("[data-view=mesh]").click()
    page.get_by_role("button", name="Adaptive refinement", exact=True).click()
    page.locator(".mesh-advanced > summary").click()
    page.get_by_role("button", name="High", exact=True).click()
    assert float(page.get_by_label("Change target", exact=True).input_value()) == 0.1
    page.locator("#solve").click()
    page.get_by_label("Time frame", exact=True).wait_for(timeout=90000)
    checks = page.get_by_role("button", name="Verification", exact=True)
    checks.click()
    page.get_by_role("group", name="Convergence view").get_by_text("Table").click()
    assert "paths" in page.locator(".verify-table").inner_text()
    page.get_by_label("Close verification").click()
    page.get_by_role("tab", name="Measure", exact=True).click()
    convergence = page.get_by_role("button", name="Convergence", exact=True)
    convergence.click()
    assert page.locator(".refinement-row").count() >= 2
    convergence.click()
    frame=page.get_by_label("Time frame",exact=True)
    frame.wait_for()
    frame.fill("0")
    assert frame.get_attribute("aria-valuetext")=="0 ms"
    page.get_by_role("button",name="Play",exact=True).click()
    page.wait_for_function("""() => +document.querySelector('[aria-label="Time frame"]').value > 1""")
    page.get_by_role("button",name="Pause",exact=True).click()
    assert not page.locator(".tools").get_by_text("Explore").count()
    page.get_by_role("tab", name="Plot", exact=True).click()
    for overlay in ("Streamlines", "Mesh overlay"):
        toggle = page.get_by_role("group", name="Field overlays").get_by_role("button", name=overlay, exact=True)
        state = toggle.get_attribute("aria-pressed")
        toggle.click()
        assert toggle.get_attribute("aria-pressed") != state
        toggle.click()
    page.get_by_role("button",name="Publish",exact=True).click()
    with page.expect_download() as paths:
        page.get_by_role("button",name="Paths CSV").click()
    assert ",exit" in paths.value.path().read_text()
    with page.expect_download() as detector_file:
        page.get_by_role("button",name="Detector CSV").click()
    assert detector_file.value.path().read_text().startswith("particle,time_ms")
    page.get_by_label("Close dialog").click()
    page.get_by_role("button",name="Physics",exact=True).click()
    assert page.get_by_label("Particles",exact=True).input_value()=="13"


def test_local_refinement_limits(page):
    page.goto(url.split("?")[0] + "?example=Current%20bottleneck")
    page.locator("[data-view=mesh]").click()
    picker = page.get_by_label("Choose a region")
    prompt = "Select a region in the model"
    expect(page.locator(".studio-inspector:visible")).not_to_contain_text(prompt)
    picker.hover()
    expect(page.locator(".context-help:visible")).to_contain_text(prompt)
    picker.click()
    page.get_by_label("Refinement region").select_option(label="Neck")
    less = page.get_by_label("Less local refinement")
    more = page.get_by_label("More local refinement")
    expect(less).to_be_disabled()
    less.hover()
    expect(page.locator(".context-help:visible")).to_contain_text("Minimum refinement reached")
    for value in (2, 3, 4):
        more.click()
        expect(page.locator(".refinement-steps output")).to_have_text(f"{value}×")
    expect(more).to_be_disabled()
    page.mouse.move(10, 10)
    more.hover()
    expect(page.locator(".context-help:visible")).to_contain_text("Maximum local refinement reached")
    less.click()
    expect(more).to_be_enabled()


def test_commands_and_layout(*, page):
    """Exercise commands and layout."""
    regions = page.get_by_role("region", name="Material regions")
    page.goto(url.split("?")[0] + "?example=Current%20bottleneck")
    page.keyboard.press("Control+k")
    page.get_by_label("Search commands").fill("Neck select")
    page.keyboard.press("ArrowDown")
    page.keyboard.press("Enter")
    page.locator(".tree-row.active").filter(has_text="Neck").wait_for()
    page.locator("[data-view=mesh]").click()
    page.get_by_text("20,480 triangles", exact=True).wait_for()
    page.get_by_label("More local refinement").click()
    page.get_by_text("2×", exact=True).wait_for()
    page.locator("[data-view=materials]").click()
    assert regions.locator("[aria-pressed=true]").inner_text().startswith("Neck")
    assert not page.locator(".region-editor strong").count()
    for query, panel in [("?volume&example=Blank%20volume", ".v-left"), ("?editor", ".model2")]:
        page.goto(url.split("?")[0] + query)
        page.locator(".studio-navigation [data-view=materials]").click()
        regions.get_by_text("Background", exact=True).wait_for()
        assert page.locator(panel).inner_text().count("Background") == 1
        assert not regions.get_by_role("button").count()
        assert not regions.locator(".material-columns").count()
        if panel == ".v-left":
            assert not page.get_by_label("Assigned material", exact=True).count()
            assert page.locator(".material-values").get_by_label("Thermal k").input_value() == "1.4"
            page.locator("[data-view=design]").click()
            assert not page.locator(".tree3 button").count()
            page.locator("[data-view=physics]").click()
            page.get_by_label("Selected fields").get_by_text("Heat transfer", exact=True).wait_for()
            page.locator("[data-view=study]").click()
            page.get_by_role("contentinfo").get_by_label("Heat transfer", exact=True).wait_for()
            assert not page.locator(".v-tools").is_visible()
        visible_panel = page.locator(panel)
        original = page.viewport_size
        for width in (1340, 1024):
            page.set_viewport_size({"width": width, "height": 810})
            minimize = page.get_by_role("button", name="Minimize panel", exact=True)
            reopen = page.get_by_role("button", name="Show panel", exact=True)
            minimize.click()
            assert visible_panel.is_hidden()
            assert reopen.get_attribute("aria-expanded") == "false"
            page.locator(".studio-navigation [data-view=physics]").click()
            assert visible_panel.is_visible()
            minimize.click()
            page.locator(".studio-navigation [data-view=physics]").click()
            assert visible_panel.is_visible()
            minimize.click()
            reopen.click()
            assert visible_panel.is_visible()
            assert minimize.get_attribute("aria-expanded") == "true"
            page.keyboard.press("Shift+f")
            reopen.wait_for()
            page.keyboard.press("Shift+f")
            minimize.wait_for()
        page.set_viewport_size(original)


def test_optimization(*, page):
    """Exercise optimization."""
    page.goto(url + "&example=Comb%20capacitor")
    open_editor_tool(page, "Sweep and inspect fields")
    page.get_by_role("group", name="Study type", exact=True).get_by_role("button", name="Optimize", exact=True).click()
    page.get_by_text("Include adjacent samples", exact=True).click()
    page.get_by_role("button", name="Run study", exact=True).click()
    page.get_by_role("tab", name="Measure", exact=True).click(timeout=40000)
    page.locator('[aria-label="Sampled objective"]').wait_for(timeout=40000)
    assert page.get_by_text("★ 1.05 V", exact=True).count() == 1
    page.goto(url + "&example=Comb%20capacitor")
    open_editor_tool(page, "Sweep and inspect fields")
    page.get_by_role("group", name="Study type", exact=True).get_by_role("button", name="Optimize", exact=True).click()
    page.get_by_label("Second parameter", exact=True).select_option("size1")
    page.get_by_role("button", name="Run study", exact=True).click()
    page.get_by_role("tab", name="Measure", exact=True).click(timeout=40000)
    page.locator('[aria-label="Objective map"]').wait_for(timeout=40000)
    assert page.locator('[aria-label="Objective map"] button').count()==15
    page.goto(url.split("?")[0] + "?example=Current%20bottleneck")
    page.locator("#solve").click()
    page.get_by_role("tab", name="Plot", exact=True).click()
    page.get_by_role("button", name="Texture", exact=True).click()
    page.keyboard.press("Escape")
    page.wait_for_function("""() => {
        const c = document.querySelector("canvas.stream-overlay");
        return c && c.getContext("2d").getImageData(0,0,c.width,c.height).data.some(v=>v>0);
    }""")
    page.goto(url + "&example=Comb%20capacitor")
    assert not page.get_by_role("button", name="Experiments", exact=True).count()
    page.get_by_role("button", name="Solve", exact=True).click()
    page.locator("[data-view=result][aria-pressed=true]").wait_for()


@pytest.mark.usefixtures("demo_assets")
def test_archived_tutorial(*, page):
    """Keep the original guided lesson reproducible."""
    page.goto(url + "&example=Comb%20capacitor")
    page.get_by_role("button", name="Experiments", exact=True).click()
    page.get_by_text("Halve the voltage", exact=True).click()
    assert page.locator(".lesson-chart svg").bounding_box()["height"] > 80
    page.get_by_text("Run experiment", exact=True).click()
    page.locator(".tutorial output").wait_for(timeout=60000)
    assert "0.09188" in page.locator(".lesson-chart").inner_text()
    page.get_by_text("Open in Results", exact=True).click()
    page.locator("[data-view=result][aria-pressed=true]").wait_for()
    page.get_by_role("button", name="Verification", exact=True).click()
    with page.expect_download() as verification:
        page.get_by_role("button", name="Export verification").click()
    report = json.loads(verification.value.path().read_text())
    assert report["schema"] == "optifem-verification/1" and report["mesh"]["nodes"] > 0
    page.get_by_label("Close verification").click()
    page.get_by_role("button", name="Publish", exact=True).click()
    with page.expect_download() as downloaded:
        page.get_by_role("button", name="Jupyter notebook").click()
    notebook = json.loads(downloaded.value.path().read_text())
    assert notebook["nbformat"] == 4
    for cell in notebook["cells"]:
        if cell["cell_type"] == "code":
            compile(cell["source"], "export.ipynb", "exec")


@pytest.mark.parametrize("volume", [False, True])
def test_workspace_overview(page, volume):
    """Refinement presets use the same inputs as Mesh, and the dashboard follows solved fields."""
    page.set_viewport_size({"width":1366,"height":850})
    page.goto(url.split("?")[0] + ("?volume&example=Thermal%20vias" if volume else "?example=Current%20bottleneck"))
    page.locator(".studio-navigation [data-view=physics]").click()
    assert page.get_by_label("Study type", exact=True).count() == 0
    assert not page.get_by_label("Analysis model", exact=True).count()
    page.locator(".studio-navigation [data-view=study]").click()
    overview = page.get_by_role("region", name="Study overview")
    accuracy = overview.get_by_role("group", name="Study accuracy")
    accuracy.get_by_text("High", exact=True).click()
    overview.get_by_text("0.1% change target", exact=False).wait_for()
    page.locator(".studio-navigation [data-view=mesh]").click()
    page.locator(".mesh-adaptive[aria-pressed=true]:enabled").wait_for(timeout=30000)
    page.locator(".studio-navigation [data-view=study]").click()
    accuracy.get_by_text("Fixed", exact=True).click()
    if volume:
        page.get_by_text("Use automatic solver", exact=True).click()
        assert page.get_by_label("Compute", exact=True).input_value() == "auto"
    page.locator(".bar .primary").click()
    page.get_by_role("tab", name="Measure", exact=True).click(timeout=30000)
    page.locator(".result-overview .field-summary").wait_for()
    assert "Mean" in page.locator(".result-overview").inner_text()
    assert not page.locator(".result-overview button").count()
    page.locator(".verification-summary").wait_for()
    page.locator(".studio-navigation [data-view=verification]").click()
    page.get_by_role("region", name="Solution quality").wait_for()


@pytest.mark.parametrize("volume", [False, True])
def test_material_drop(page, volume):
    """Copy a planar material or assign a 3D project material by dragging from the region list."""
    page.set_viewport_size({"width":1380,"height":870})
    page.goto(url.split("?")[0] + ("?volume&example=Mie%20sphere" if volume else "?example=Current%20bottleneck"))
    page.locator(".studio-navigation [data-view=materials]").click()
    regions = page.get_by_role("region", name="Material regions")
    source = regions.get_by_role("button").first
    canvas = page.locator(".cad canvas" if volume else "#canvas")
    box = canvas.bounding_box()
    source.drag_to(canvas,target_position={"x":(box["width"]-325)/2,"y":box["height"]/2})
    if volume:
        expect(regions.locator("[aria-pressed=true]")).to_have_text("Sphere")
        expect(regions.locator("select option:checked")).to_have_text(["Background", "Background"])
    else:
        expect(regions.locator("[aria-pressed=true]")).to_contain_text("Neck")
        assert "0.01" in regions.locator(".assignment-row:has([aria-pressed=true]) .material-choice span").inner_text()


def choose_engineering_model(page, kind):
    page.get_by_role("button", name=re.compile("^(Change physics|Add or replace physics)$")).click()
    library = page.locator(".engineering-library")
    if not library.evaluate("element => element.open"):
        library.locator("summary").click()
    library.locator(f'button[data-model="{kind}"]').click()
    if kind == "standard":
        expect(page.locator(".active-model")).to_have_count(0)
    else:
        expect(page.locator(".active-model")).to_have_attribute("data-analysis", kind)
        expect(library).to_have_count(0)


def test_analysis_in_physics(page):
    """Choose the planar analysis beside its inputs, with no second selector in Study."""
    page.goto(url.split("?")[0] + "?example=Wound%20rotor%20motor")
    page.locator(".studio-navigation [data-view=physics]").click()
    assert page.get_by_label("Study type", exact=True).count() == 0
    model = page.locator(".active-model")
    expect(model).to_have_attribute("data-analysis", "motor")
    assert not page.locator(".model-choice, .engineering-library").count()
    page.get_by_role("button", name="Change physics").click()
    page.get_by_label("Search engineering models").fill("porous")
    page.locator('[data-model="darcy"]').click()
    active = page.locator(".inspector-card:has(.selected-fields)")
    expect(active).to_contain_text("Darcy flow")
    active.locator("summary").first.hover()
    expect(page.locator(".context-help:visible")).to_contain_text("Discharge is per unit depth")
    assert "Discharge" not in active.inner_text()
    page.locator(".model-equations > summary").click()
    expect(page.locator(".model-equations")).to_contain_text("∇·u = 0")
    choose_engineering_model(page, "magnetic")
    page.get_by_label("Excitation", exact=True).wait_for()
    page.locator(".studio-navigation [data-view=study]").click()
    assert not model.count()
    page.locator(".studio-navigation [data-view=physics]").click()
    expect(model).to_have_attribute("data-analysis", "magnetic")
    choose_engineering_model(page, "standard")
    page.get_by_role("group", name="Available physics").wait_for()
    prompt = "Choose a field to start the model."
    expect(active).not_to_contain_text(prompt)
    active.locator("summary").first.hover()
    expect(page.locator(".context-help:visible")).to_contain_text(prompt)


def test_dimension_drag(page):
    """Resize the sphere with its dimension label and undo the single edit."""
    page.set_viewport_size({"width":1380,"height":870})
    page.goto(url + "&example=Mie%20sphere")
    page.locator(".studio-navigation [data-view=design]").click()
    page.locator(".tree3").get_by_text("Sphere", exact=True).click()
    page.get_by_role("button", name="Scale", exact=True).click()
    diameter = page.get_by_label("Diameter", exact=True)
    before = float(diameter.input_value())
    tag = page.locator(".cad-dimension")
    tag.hover()
    box = tag.bounding_box()
    page.mouse.down()
    page.mouse.move(box["x"] + box["width"]/2 - 35, box["y"] + box["height"]/2, steps=5)
    page.mouse.up()
    assert float(diameter.input_value()) < before
    page.keyboard.press("Control+z")
    assert float(diameter.input_value()) == before


def test_material_inline_catalog(page):
    """Choose a reference directly on an inactive planar region."""
    page.goto(url.split("?")[0] + "?example=Current%20bottleneck")
    page.locator("[data-view=materials]").click()
    regions = page.get_by_role("region", name="Material regions")
    regions.get_by_role("button", name="Background").click()
    regions.get_by_label("Material for Neck").select_option(label="Copper")
    expect(regions.locator("[aria-pressed=true]")).to_have_text("Neck")
    expect(page.locator(".model2 .inspector").get_by_label("Conductivity", exact=True)).to_have_value("59.6")


def test_material_spectrum(page):
    """Inspecting the curve must leave the assignment and simulation wavelength intact."""
    page.goto(url + "&example=Plasmonic%20bowtie%20nanoantenna")
    page.locator("[data-view=materials]").click()
    regions = page.get_by_role("region", name="Material regions")
    regions.get_by_role("button", name="South prism").click()
    south = regions.get_by_label("Material for South prism")
    north = regions.get_by_label("Material for North prism")
    assert south.input_value() != north.input_value()
    graph = page.locator(".dispersion[data-inspector]")
    expect(graph.locator(".metric b")).to_have_text(["0.1535177", "4.907653"])
    graph.locator("svg").hover()
    expect(graph.locator(".optical-source span")).not_to_have_text("800 nm")
    regions.hover()
    expect(graph.locator(".optical-source span")).to_have_text("800 nm")
    graph.locator("svg").press("ArrowRight")
    expect(graph.locator(".optical-source span")).not_to_have_text("800 nm")
    graph.locator("svg").press("Escape")
    expect(graph.locator(".optical-source span")).to_have_text("800 nm")
    page.get_by_role("button", name="Use constant values").click()
    expect(graph).to_have_count(0)
    regions.get_by_role("button", name="North prism").click()
    expect(graph).to_be_visible()
    south.select_option(label="Silver")
    expect(graph.locator(".optical-source")).to_contain_text("Ag")
    assert not regions.get_by_label("Material for Domain").locator('optgroup[label="Material library"]').get_by_text("Silver", exact=True).count()
    south.select_option(label="Background")
    expect(graph).to_have_count(0)
    expect(regions.locator("[aria-pressed=true]")).to_have_text("South prism")


def test_materials(*, page):
    """Exercise materials."""
    library = page.get_by_role("button", name="Material library", exact=True)
    manager = page.get_by_role("dialog")
    regions = page.get_by_role("region", name="Material regions")
    page.goto(url + "&example=Mie%20sphere")
    page.locator(".studio-navigation [data-view=materials]").click()
    page.get_by_role("button", name="Checks", exact=True).click()
    page.locator(".example-reference summary").click()
    assert "0.0088216" in page.locator(".example-reference").inner_text()
    page.get_by_label("Close dialog").click()
    choices = regions.get_by_label("Material for Sphere")
    assert choices.locator("optgroup[label='Project materials'] option").count() == 2
    regions.get_by_role("button", name="Sphere", exact=True).click()
    assert choices.locator("option:checked").inner_text() == "Sphere material"
    regions.get_by_role("button", name="Domain").click(modifiers=["Shift"])
    assert regions.locator("[aria-pressed=true]").count() == 2
    library.click()
    manager.get_by_label("Search materials").fill("Au")
    assert "background must be lossless" in manager.inner_text()
    assert manager.get_by_role("button", name="Assign to 2 regions").is_disabled()
    manager.get_by_label("Close dialog").click()
    choices.select_option(label="Background")
    expect(regions.locator("select option:checked")).to_have_text(["Background", "Background"])


def test_sweeps(*, page):
    """Exercise sweeps."""
    page.goto(url.split("?")[0] + "?example=Current%20bottleneck")
    page.locator("[data-view=study]").click()
    assert not page.locator(".study-modes button").count()
    open_editor_tool(page, "Sweep and inspect fields")
    run_sweep = page.get_by_role("button", name="Run sweep", exact=True)
    run_sweep.wait_for()
    assert run_sweep.count() == 1 and run_sweep.get_attribute("id") == "solve"
    start = page.get_by_label("Start", exact=True)
    stop = page.get_by_label("Stop", exact=True)
    original = stop.input_value()
    stop.fill(start.input_value())
    stop.press("Enter")
    assert run_sweep.is_disabled()
    stop.fill(original)
    stop.press("Enter")
    samples = page.get_by_label("Samples", exact=True)
    samples.fill("2")
    samples.press("Enter")
    run_sweep.click()
    page.locator('[aria-label="Sweep result"] circle').nth(1).wait_for(timeout=30000)
    page.locator("[data-view=study]").click()
    assert page.locator("#solve").inner_text() == "Solve"


def test_keep_volume_plot(page):
    """Keep the chosen view, phase and explicit palette when switching fields."""
    page.goto(url.split("?")[0] + "?gallery=3d")
    page.get_by_label("Search examples").fill("Photonic crystal channel")
    page.locator(".home-grid .model").get_by_text("Photonic crystal channel", exact=True).click()
    page.locator(".bar .primary").click()
    page.get_by_label("3D wavefield").wait_for(timeout=60000)
    assert page.locator("[data-wave-quantity]").get_attribute("data-wave-quantity") == "Propagation"
    choose_wavefield(page, "Scattering")
    assert page.get_by_label("Line width").input_value() == "55"
    assert "ΔS" in page.locator(".wave-key").inner_text()
    page.get_by_role("button", name="Slice", exact=True).click()
    quantity = page.get_by_role("group", name="Quantity", exact=True)
    page.locator(".field-picker-trigger").wait_for(timeout=60000)
    settings = page.get_by_role("tab", name="Plot", exact=True)
    settings.click()
    page.locator("#plot-settings .plot-colors > summary").click()
    palette = page.get_by_label("Palette", exact=True)
    palette.select_option("Viridis")
    page.keyboard.press("Escape")
    page.locator(".field-picker-trigger").click()
    page.get_by_role("group", name="Component", exact=True).get_by_text("y", exact=True).click()
    page.get_by_role("group", name="Representation", exact=True).get_by_text("Real", exact=True).click()
    page.keyboard.press("Escape")
    angle = page.get_by_label("Field angle")
    angle.fill("72")
    page.locator(".field-picker-trigger").click()
    quantity.get_by_text("H", exact=True).click()
    page.keyboard.press("Escape")
    assert angle.input_value() == "72"
    settings.click()
    assert palette.input_value() == "Viridis"
    page.keyboard.press("Escape")
    lines = page.get_by_role("button", name="Streamlines", exact=True)
    lines.click()
    page.locator(".field-picker-trigger").click()
    quantity.get_by_text("S", exact=True).click()
    assert lines.get_attribute("aria-pressed") == "true"
    quantity.get_by_text("Intensity", exact=True).click()
    assert lines.get_attribute("aria-pressed") == "true"
    assert "Power flow lines" in page.locator(".result-caption").inner_text()
    page.locator(".flow-scene canvas").wait_for()


def test_ports(*, page):
    """Exercise ports."""
    page.goto(url + "&example=Two-mode%20interference")
    page.locator("[data-view=physics]").click()
    assert page.get_by_role("combobox", name="Ports", exact=True).input_value() == "guided"
    page.get_by_label("Relative phase", exact=True).fill("45")
    page.get_by_label("Relative phase", exact=True).press("Tab")
    assert not page.get_by_role("combobox", name="Linear solver").count()
    page.locator(".bar .primary").click()
    page.get_by_role("tab", name="Measure", exact=True).click(timeout=30000)
    page.get_by_text("Outgoing modes", exact=True).wait_for(timeout=30000)
    page.get_by_text("Transmitted 2", exact=True).wait_for()
    page.goto(url + "&example=Empty%20TEM%20guide")
    presentation = page.get_by_role("button", name="Presentation view")
    presentation.click()
    assert page.get_by_role("button", name="Floor grid").is_disabled()
    presentation.click()
    assert page.get_by_role("button", name="Floor grid").is_enabled()
    page.locator(".bar .primary").click()
    page.get_by_role("button", name="Slice", exact=True).click(timeout=60000)
    page.locator(".field-picker-trigger").click(timeout=60000)
    page.get_by_role("group", name="Component", exact=True).get_by_text("y", exact=True).click(timeout=30000)
    page.get_by_role("group", name="Representation", exact=True).get_by_text("Real", exact=True).click()
    page.keyboard.press("Escape")
    page.get_by_role("button", name="Play phase").click()
    page.wait_for_function("""() => {
        const button = document.querySelector('[aria-label="Pause phase"]');
        return button && button.textContent.trim() !== '0°';
    }""")
    page.get_by_role("button", name="Pause phase").click()


def test_geometry_history(*, page, errors):
    """Exercise geometry history."""
    page.goto(url.split("?")[0] + "examples")
    page.get_by_role("button", name="Solve", exact=True).click()
    page.locator(".field-map image").wait_for(timeout=45000)
    assert page.locator(".profile-plot").get_by_text("Reflection", exact=True).is_visible()
    assert page.locator(".profile-plot").get_by_text("Transmission", exact=True).is_visible()
    page.goto(url + "&example=Thermal%20vias")
    size = page.get_by_label("Size y",exact=True)
    size.fill("5.5")
    size.press("Enter")
    page.get_by_text("Edit history",exact=True).click()
    page.get_by_text("1 · Initial state",exact=True).click()
    assert size.input_value()=="3"
    page.get_by_role("button", name="Redo",exact=True).click()
    assert size.input_value()=="5.5"
    page.goto(url + "&example=Thermal%20vias")
    assert not page.get_by_role("button", name="Move", exact=True).count()
    page.get_by_role("button", name="Parameters", exact=True).click()
    dialog = page.locator("dialog[open]")
    dialog.get_by_role("button", name="XZ", exact=True).click()
    assert dialog.locator(".cad-preview svg").bounding_box()["width"] > 200
    dialog.get_by_label("Binding target").select_option("1")
    dialog.get_by_label("Reference part").select_option("3")
    dialog.get_by_label("Constraint", exact=True).select_option("Mirror center")
    dialog.get_by_role("button", name="Add constraint").click()
    assert dialog.get_by_label("Center expression x").input_value().startswith("-")
    dialog.get_by_label("Vary centerX_4").press("ArrowLeft")
    dialog.get_by_role("button", name="Apply parameters").click()
    page.get_by_role("button", name="Undo", exact=True).click()
    page.get_by_role("button", name="Parameters", exact=True).click()
    assert not page.get_by_label("Volume parameters").input_value()
    page.get_by_label("Volume parameters").fill("pitch = 500 nm")
    page.get_by_role("button", name="Apply parameters").click()
    size_x = page.get_by_label("Size x", exact=True)
    size_x.fill("pitch * 12")
    size_x.press("Enter")
    page.get_by_text("X · pitch * 12", exact=True).wait_for()
    size_y = page.get_by_label("Size y", exact=True)
    size_y.fill("5 µm + 500 nm")
    size_y.press("Enter")
    assert size_y.input_value() == "5.5"
    page.get_by_role("button", name="Undo", exact=True).click()
    assert size_y.input_value() == "3"
    page.get_by_role("button", name="Redo", exact=True).click()
    recovered = page.context.new_page()
    recovered.on("pageerror", lambda error: errors.append(str(error)))
    recovered.goto(url.split("?")[0])
    recovered.get_by_role("button", name="Resume 3D draft").click()
    recovered.get_by_text("X · pitch * 12", exact=True).wait_for()
    assert recovered.get_by_label("Size y", exact=True).input_value() == "5.5"
    recovered.close()


def test_background_solves(*, page):
    """Exercise background solves."""
    for address in (url + "&example=Thermal%20vias", url.split("?")[0] + "?example=Current%20bottleneck"):
        page.goto(address)
        page.get_by_role("button", name="Solve", exact=True).click()
        page.locator(".studio-navigation [data-view=physics]").click()
        if "volume" in address:
            page.locator("[data-action=runs]").wait_for(timeout=30000)
            name = page.get_by_label("Volume name")
            name.fill("Revised vias")
            name.press("Enter")
        page.locator("[data-action=runs]").wait_for(timeout=30000)
        assert page.locator(".studio-navigation [data-view=physics]").get_attribute("aria-pressed") == "true"
        if "volume" in address:
            assert name.input_value() == "Revised vias"
            page.locator("[data-action=runs]").click()
            assert "Earlier inputs" in page.locator("dialog[open]").inner_text()


def test_queued_snapshots(*, page):
    """Run a queued model and verify that the queue returns to idle."""
    page.goto(url.split("?")[0] + "?example=Current%20bottleneck")
    page.locator("footer .activity-tabs").get_by_role("button", name="Queue").click()
    panel = page.get_by_role("region", name="Queue")
    panel.get_by_role("button", name="Add current model").click()
    start = panel.get_by_role("button", name="Start queue")
    assert start.is_enabled()
    start.click()
    page.wait_for_function(
        """() => [...document.querySelectorAll('.console button')].some(
            button => button.textContent.includes('Start queue') && button.disabled)"""
    )
    page.locator("footer .activity-tabs").get_by_role("button", name="Console").click()
    page.get_by_role("region", name="Console").get_by_text("Run 1 · Current bottleneck", exact=False).first.wait_for()


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, *sys.argv[1:]]))


@pytest.mark.parametrize("volume", [False, True])
def test_publish_app(*, page, volume):
    """Build, reopen and run a restricted simulation application."""
    page.goto(url+"&example=Thermal%20vias" if volume else url.split("?")[0]+"?example=Step-index%20fiber")
    page.get_by_role("button", name="Publish", exact=True).click()
    page.get_by_text("Build simulation app", exact=False).click()
    dialog=page.get_by_role("dialog")
    dialog.get_by_role("checkbox").first.check()
    dialog.get_by_text("Preview",exact=True).click()
    dialog.get_by_label("Variant name").fill("Baseline")
    dialog.get_by_text("Keep variant",exact=True).click()
    with page.expect_download() as downloading:
        dialog.get_by_role("button", name="Save app").click()
    with TemporaryDirectory() as folder:
        path=Path(folder)/"fiber.ofapp"
        downloading.value.save_as(path)
        dialog.get_by_label("Close dialog").click()
        page.locator("input[type=file]").first.set_input_files(path)
        dialog.get_by_role("button",name="Run simulation").click()
        dialog.get_by_text("· peak",exact=False).first.wait_for(timeout=30000)
        assert not dialog.get_by_role("checkbox").count()
        with page.expect_download() as report:
            dialog.get_by_text("Report HTML").click()
        assert "Runtime" in report.value.path().read_text()
        dialog.get_by_text("Baseline",exact=True).click()
        assert not dialog.get_by_text("Report HTML").count()
        assert dialog.evaluate("d=>d.scrollWidth<=d.clientWidth+1 && d.querySelector('.mini-app').scrollWidth<=d.querySelector('.mini-app').clientWidth+1")


def test_feature_editor(*, page):
    """Switch an extrusion to a revolved solid and back."""
    page.goto(url+"&example=Thermal%20vias")
    page.locator(".add3").click()
    page.locator(".addlist3").get_by_text("Extrusion").click()
    page.get_by_text("Revolve",exact=True).click()
    page.get_by_text("Radius × Z",exact=True).wait_for()
    page.get_by_text("Extrude",exact=True).click()
    page.get_by_text("XY sketch",exact=True).wait_for()


def test_compose_figure(*, page):
    """Capture and export two solved panels."""
    page.goto(url.split("?")[0]+"?example=Current%20bottleneck")
    page.locator(".bar .primary").click()
    page.locator("[data-view=result][aria-pressed=true]").wait_for(timeout=30000)
    page.get_by_role("button",name="Publish",exact=True).click()
    page.get_by_text("Figure panels",exact=False).click()
    for number in [1,2]:
        page.get_by_text("Capture panel",exact=True).click()
        page.get_by_label(f"Panel {number} title").wait_for()
        page.get_by_label(f"Panel {number} legend").fill(f"Field {number}")
    with page.expect_download() as downloading:
        page.get_by_text("Export panels PNG").click()
    assert downloading.value.suggested_filename.endswith(".png")


def test_sheath_focusing(*, page):
    """Edit a pump independently and inspect the resulting tracer playback."""
    page.goto(url.split("?")[0] + "?example=Hydrodynamic%20focusing%20flow%20cell")
    page.locator("[data-view=physics]").click()
    assert page.get_by_label("Sample flow", exact=True).input_value() == "2"
    upper = page.get_by_label("Upper sheath", exact=True)
    upper.fill("5")
    upper.press("Tab")
    assert page.get_by_label("Lower sheath", exact=True).input_value() == "3"
    page.get_by_text("Expected outlet 10.00 nL/s").wait_for()
    page.locator("#solve").click()
    frame = page.get_by_label("Time frame", exact=True)
    frame.wait_for(timeout=45000)
    frame.fill("20")
    assert frame.input_value() == "20"
    page.get_by_role("button", name="3D paths", exact=True).click()
    page.get_by_text("Gold sample · Teal sheath", exact=False).wait_for()
    assert page.get_by_label("Rotate the flow cell").evaluate("c => c.width > 10")


def test_flow_depth_playback(*, page):
    """Use one physical timeline when orbiting the extruded channel."""
    page.goto(url.split("?")[0]+"?example=Particle%20flow%20cell")
    page.locator("[data-view=physics]").click()
    page.get_by_text("Finite depth",exact=True).click()
    spread=page.get_by_label("Depth spread",exact=True)
    spread.fill("55")
    spread.press("Tab")
    page.locator("#solve").click()
    page.get_by_role("button",name="3D paths",exact=True).click(timeout=45000)
    canvas=page.get_by_label("Rotate the flow cell")
    canvas.wait_for()
    frame=page.get_by_label("Time frame",exact=True)
    frame.fill("20")
    page.get_by_role("button", name="Look along z").click()
    assert canvas.evaluate("c=>c.width>10 && c.height>10")
    page.get_by_role("button",name="Map",exact=True).click()
    assert frame.input_value()=="20"


def test_volume_transfer(*, page):
    page.goto(url+"&example=Thermal%20vias")
    page.locator(".bar .primary").click()
    page.locator("[data-view=result][aria-pressed=true]").wait_for(timeout=30000)
    page.get_by_role("button",name="Volume",exact=True).click()
    page.get_by_role("tab",name="Plot",exact=True).click()
    middle=page.get_by_role("slider",name="Middle",exact=True)
    middle.fill("0.85")
    assert float(middle.input_value())==.85
    page.locator("#plot-settings").get_by_role("button",name="Reset",exact=True).click()
    assert float(middle.input_value())==.5
    page.get_by_text("Volume detail", exact=True).click()
    page.get_by_role("slider", name="Gradient shading").fill("0.35")
    custom = page.get_by_label("Custom opacity curve")
    custom.check()
    histogram = page.locator(".volume-curve canvas")
    histogram.wait_for()
    before = histogram.screenshot()
    histogram.dblclick(position={"x": 60, "y": 14})
    assert histogram.screenshot() != before
    middle.fill("0.64")
    assert not custom.is_checked()
    assert not histogram.count()


def test_guided_cutoff_diagnostic(page):
    """Recover a real two-mode solve through the suggested field and wavelength."""
    page.goto(url + "&example=Two-mode%20interference")
    page.get_by_role("button", name="Physics", exact=True).click()
    wavelength = page.get_by_label("Vacuum wavelength", exact=True)
    wavelength.fill("3 µm")
    wavelength.press("Enter")
    page.get_by_text("Excitation", exact=True).first.click()
    page.locator(".bar .primary").click()
    report = page.get_by_role("region", name="Diagnostics")
    report.get_by_text("The guide is below cutoff").wait_for(timeout=40000)
    assert "1.08 µm" in report.inner_text() and "second mode" in report.inner_text()
    report.get_by_text("Numerical details").click()
    assert "Guide is below cutoff" in report.inner_text()
    report.get_by_role("button", name="Physics → Vacuum wavelength").click()
    page.locator('input[aria-label="Vacuum wavelength"]:focus').wait_for()
    assert float(wavelength.input_value()) == 3
    wavelength.fill("1.08 µm")
    wavelength.press("Enter")
    page.locator(".bar .primary").click()
    page.get_by_role("tab", name="Measure", exact=True).click(timeout=60000)
    page.get_by_role("button", name="Scattering matrix").wait_for(timeout=60000)
    assert not report.is_visible()


def test_guided_network(*, page):
    """Open the related benchmark separately and inspect an actual modal solve."""
    page.goto(url.split("?")[0])
    page.get_by_label("Search examples").fill("Two-mode interference")
    assert page.get_by_role("link", name="Related benchmark A15").get_attribute("href").endswith("#A15")
    page.locator(".home-grid .model").click()
    page.locator(".bar .primary").click()
    page.get_by_role("tab", name="Measure", exact=True).click(timeout=60000)
    page.get_by_role("button", name="Scattering matrix").click(timeout=60000)
    dialog = page.get_by_role("dialog")
    assert dialog.locator("td button").count() == 16
    dialog.locator("td button").nth(1).click()
    dialog.get_by_text("Set L2 as sole input for next solve").click()
    assert page.get_by_label("Input mode", exact=True).input_value() == "2"


def test_step_mesh_export(*, page, tmp_path):
    """Generate a curved bonded assembly and open the downloaded mesh in Gmsh."""
    gmsh = pytest.importorskip("gmsh")
    pytest.importorskip("OptiFEM.cad_verification")
    from OptiFEM import CAD

    source = tmp_path / "flange.step"
    with CAD(unit=1e-3) as cad:
        plate = cad.occ.addBox(-0.002, -0.0012, -0.00035, 0.004, 0.0024, 0.00035)
        holes = [cad.occ.addCylinder(x, 0, -0.00045, 0, 0, 0.0006, 0.00033) for x in (-0.00135, 0.00135)]
        cad.combine(first=[plate], second=holes, operation="difference")
        tube = cad.occ.addCylinder(0, 0, 0, 0, 0, 0.00115, 0.00074)
        bore = cad.occ.addCylinder(0, 0, -0.0001, 0, 0, 0.0014, 0.0004)
        cad.combine(first=[tube], second=[bore], operation="difference")
        cad.export_step(path=source)
    page.goto(url + "&example=Blank%20volume")
    page.get_by_role("button", name="Assembly", exact=True).click()
    panel = page.get_by_role("region", name="STEP inspection")
    panel.get_by_label("STEP file", exact=True).set_input_files(source)
    panel.get_by_label("Solid 1 material", exact=True).select_option(label="Copper")
    panel.get_by_label("Solid 2 material", exact=True).select_option(label="Fused silica")
    panel.get_by_label("Target spacing", exact=True).fill("0.28")
    panel.get_by_role("button", name="Use detected bonds (1)").click()
    assert panel.get_by_label("Bonded faces", exact=True).input_value() == "1-2"
    generate = panel.get_by_role("button", name="Generate tetrahedra")
    tolerance = panel.get_by_label("Volume and face area tolerance", exact=True)
    tolerance.fill("0.001")
    tolerance.press("Enter")
    generate.click()
    panel.get_by_text("Face area error", exact=False).wait_for(timeout=60000)
    assert not panel.get_by_role("button", name="Download Gmsh mesh").count()
    tolerance.fill("2")
    tolerance.press("Enter")
    generate.click()
    preview = panel.get_by_label("STEP surface triangles")
    preview.wait_for(timeout=60000)
    panel.get_by_label("Show STEP solid").select_option("2")
    panel.get_by_label("Rotate STEP preview").press("ArrowRight")
    button = panel.get_by_role("button", name="Download Gmsh mesh")
    with page.expect_download() as save:
        button.click()
    target = tmp_path / "flange.msh"
    save.value.save_as(target)
    with CAD():
        gmsh.open(str(target))
        assert [gmsh.model.getPhysicalName(3, tag) for tag in (1, 2)] == ["Solid 1 - Copper", "Solid 2 - Fused silica"]
        for tag in (1, 2):
            assert len(gmsh.model.mesh.getElementsByType(4, tag)[0]) > 0
        assert gmsh.model.getBoundingBox(-1, -1)[3] == pytest.approx(2e-6, abs=1e-12)
    panel.get_by_label("Bonded faces", exact=True).fill("")
    button.wait_for(state="hidden")
    panel.get_by_text("Local sizing and verification", exact=True).click()
    panel.get_by_role("button", name="Use assembly settings").click()
    assert panel.get_by_label("STEP verification").input_value() == "intersections"
    assert panel.get_by_label("Maximum fit passes", exact=True).input_value() == "3"


def test_editable_step_import(*, page, tmp_path):
    """Import a two-part assembly as editable layers, then solve the reopened project."""
    pytest.importorskip("gmsh")
    pytest.importorskip("OptiFEM.cad_import")
    from optifem_studio.assembly import inspect_assembly

    box = dict(name="A", kind="box", op="layer", center=[-0.65, 0, 0], size=[1, 1.5, 0.8])
    second = dict(box, name="B", center=[0.6, 0.25, 0], size=[0.5, 1, 1.5])
    payload = inspect_assembly(items=[box, second], export=True)
    page.goto(url + "&example=Blank%20volume")
    page.get_by_role("button", name="Assembly", exact=True).click()
    panel = page.get_by_role("region", name="STEP inspection")
    panel.get_by_label("STEP file", exact=True).set_input_files(dict(name="Pair.step", mimeType="model/step", buffer=payload))
    panel.get_by_label("Solid 1 material", exact=True).select_option(label="Copper")
    panel.get_by_label("Solid 2 material", exact=True).select_option(label="Fused silica")
    panel.get_by_role("button", name="Import boxes").click()
    first = page.locator(".tree3").get_by_text("STEP box 1", exact=True)
    first.wait_for(timeout=30000)
    page.get_by_role("button", name="Undo", exact=True).click()
    first.wait_for(state="hidden")
    page.get_by_role("button", name="Redo", exact=True).click()
    first.wait_for()
    page.locator("[data-view=physics]").click()
    source = page.get_by_label("STEP box 1", exact=True)
    source.fill("1e15")
    source.press("Enter")
    destination = tmp_path / "pair.ofem"
    with page.expect_download() as save:
        page.get_by_title("Save 3D project", exact=True).click()
    save.value.save_as(destination)
    page.goto(url.split("?")[0])
    page.locator("input[type=file]").first.set_input_files(destination)
    page.locator("[data-view=mesh]").click()
    page.locator(".mesh-advanced > summary").click()
    page.get_by_role("region", name="Mesh quality").wait_for(timeout=30000)
    page.get_by_role("button", name="Solve", exact=True).click()
    page.locator('[data-view=result][aria-pressed=true]').wait_for(timeout=60000)
    with page.expect_download() as save:
        page.get_by_title("Save 3D project", exact=True).click()
    archive = json.loads(gzip.decompress(save.value.path().read_bytes()))
    assert [s["mat"]["k"] for s in archive["model"]["items"]] == [401, 1.38]
    data = archive["state"]["runs"][0]["data"]
    assert dict(data["metrics"])["Peak temperature (K)"] > 300
    for target, volume in [(1, 1.2), (2, 0.75)]:
        measured = sum(v for i, v in zip(data["labels"], data["volumes"]) if i == target)
        assert measured == pytest.approx(volume, rel=1e-7)


def test_step_inspection(*, page):
    """Check a real STEP assembly, then ensure a failed retry clears the previous report."""
    pytest.importorskip("gmsh")
    pytest.importorskip("OptiFEM.cad_import")
    from optifem_studio.assembly import inspect_assembly

    box = dict(name="Plate", op="layer", kind="box", center=[0, 0, 0], size=[2, 2, 1])
    hole = dict(box, op="subtract", size=[1, 1, 2])
    rib = dict(box, name="Rib", center=[2, 0, 0], size=[1, 1, 1])
    payload = inspect_assembly(items=[box, hole, rib], export=True)
    page.goto(url + "&example=Thermal%20vias")
    page.get_by_role("button", name="Assembly", exact=True).click()
    panel = page.get_by_role("region", name="STEP inspection")
    upload = panel.get_by_label("STEP file", exact=True)
    upload.set_input_files(dict(name="Plate.stp", mimeType="model/step", buffer=payload))
    panel.get_by_text("2 solids · No repairs").wait_for(timeout=30000)
    assert "Editable import is unavailable" in panel.inner_text()
    assert not panel.get_by_role("button", name="Import boxes").count()
    assert panel.get_by_text("3 µm³", exact=True).is_visible()
    assert panel.get_by_text("1 µm³", exact=True).is_visible()
    upload.set_input_files(dict(name="Broken.step", mimeType="model/step", buffer=payload[:100]))
    panel.get_by_role("alert").wait_for()
    assert "complete text STEP" in panel.inner_text()
    assert panel.get_by_role("status").count() == 0
    assert "3 µm³" not in panel.inner_text()
    page.get_by_text("Simulate interfaces").wait_for(timeout=30000)


def test_interface_study(*, page):
    """Run the contact test on a heater supported by three vias."""
    pytest.importorskip("gmsh")
    pytest.importorskip("scipy")
    page.goto(url + "&example=Thermal%20vias")
    page.get_by_role("button", name="Assembly", exact=True).click()
    dialog = page.get_by_role("dialog")
    dialog.get_by_text("Simulate interfaces").click()
    assert dialog.get_by_label("End planes", exact=True).input_value() == "Z"
    dialog.get_by_role("button", name="Run interface test").click()
    dialog.get_by_text("tetrahedra", exact=False).wait_for(timeout=45000)
    dialog.get_by_label("Test", exact=True).select_option("mechanical")
    assert not dialog.get_by_text("tetrahedra", exact=False).count()
    assert dialog.get_by_label("Young’s modulus", exact=True).count() == 4


def test_full_face_pad(*, page):
    """Extrude the heater, then verify the original part remains available."""
    page.set_viewport_size({"width": 1386, "height": 706})
    page.goto(url + "&example=Thermal%20vias")
    viewport = page.locator('canvas[aria-label="3D model"][aria-busy="false"]')
    bounds = viewport.bounding_box()
    viewport.click(position={"x": 486, "y": 235})
    page.keyboard.down("Control")
    page.keyboard.down("Shift")
    page.mouse.move(bounds["x"] + 486, bounds["y"] + 235)
    page.mouse.down()
    page.mouse.move(bounds["x"] + 486, bounds["y"] + 205, steps=6)
    page.mouse.up()
    page.keyboard.up("Shift")
    page.keyboard.up("Control")
    page.locator(".tree3").get_by_text("Pad 5", exact=True).wait_for()
    page.get_by_role("button", name="Undo", exact=True).click()
    page.locator(".tree3").get_by_text("Pad 5", exact=True).wait_for(state="hidden")
    assert page.locator(".tree3").get_by_text("Heater", exact=True).is_visible()


def test_volume_activity(*, page):
    """Keep the viewport fixed while inspecting a queued volume and its mesh."""
    page.set_viewport_size({"width": 1386, "height": 800})
    page.goto(url + "&example=Thermal%20vias")
    tabs = page.get_by_role("group", name="Solver activity")
    viewport = page.locator(".v-center")
    original = viewport.bounding_box()
    for name in ("Console", "Diagnostics", "Queue"):
        tabs.get_by_role("button", name=name).click()
        page.get_by_role("region", name=name, exact=True).wait_for()
        assert viewport.bounding_box() == original
    queue = page.get_by_role("region", name="Queue")
    queue.get_by_text("Add current model", exact=False).click()
    queue.get_by_role("button", name="Start queue").click()
    tabs.get_by_role("button", name="Console").click()
    page.get_by_role("region", name="Console").get_by_text("Run 1 · Thermal vias", exact=False).wait_for(timeout=45000)
    page.keyboard.press("Escape")
    assert not page.locator(".console").count()
    page.locator("[data-view=result]").click()
    grid = page.get_by_role("button", name="Floor grid", exact=True)
    assert grid.get_attribute("aria-pressed") == "true"
    assert page.locator(".orientation-axes:visible").count() == 1
    assert not page.locator(".axis-label").count()
    grid.click()
    assert grid.get_attribute("aria-pressed") == "false"
    tabs.get_by_role("button", name="Diagnostics").click()
    diagnostics = page.get_by_role("region", name="Diagnostics", exact=True)
    diagnostics.get_by_text("Tetrahedron quality", exact=False).wait_for()
    diagnostics.get_by_text("Inspect mesh quality").click()
    page.locator('[data-view=mesh][aria-pressed=true]').wait_for()
    assert not page.locator(".console").count()
    for width in (1024, 1152, 1366):
        page.set_viewport_size({"width": width, "height": 800})
        assert tabs.evaluate("el=>el.scrollWidth<=el.clientWidth+1")
        tabs.get_by_role("button", name="Console").click()
        page.get_by_role("button", name="Minimize Console").click()


def test_volume_activity_archive(*, page):
    """Stop a pending snapshot and reopen the saved queue and log."""
    page.goto(url + "&example=Thermal%20vias")
    tabs = page.locator("footer .activity-tabs")
    tabs.get_by_role("button", name="Queue").click()
    queue = page.get_by_role("region", name="Queue")
    queue.get_by_text("Add current model", exact=False).click()
    # Leave the WebSocket pending to exercise cancellation without a timing race.
    page.route_web_socket("**/api/run", lambda socket: socket.on_message(lambda message: None))
    queue.get_by_role("button", name="Start queue").click()
    queue.get_by_role("button", name="Stop queue").click()
    queue.get_by_role("button", name="Start queue").wait_for()
    with page.expect_download() as save:
        page.get_by_title("Save 3D project", exact=True).click()
    with TemporaryDirectory() as folder:
        snapshot = Path(folder) / "pending.ofem"
        save.value.save_as(snapshot)
        page.goto(url.split("?")[0])
        page.locator("input[type=file]").first.set_input_files(snapshot)
        tabs.get_by_role("button", name="Queue").click()
        queue.get_by_text("Thermal vias", exact=False).wait_for()
        tabs.get_by_role("button", name="Console").click()
        page.get_by_text("Queue stopped", exact=False).wait_for()


@pytest.mark.parametrize("query", ["?example=Current%20bottleneck", "?volume&example=Thermal%20vias"])
def test_mesh_primary_controls(page, query):
    """Exercise the common density, selection and disclosure controls."""
    page.goto(url.split("?")[0] + query)
    page.locator(".studio-navigation [data-view=mesh]").click()
    page.locator(".mesh-footer progress").wait_for()
    assert page.locator(".mesh-primary .mesh-presets button").count() == 5
    assert not page.locator(".mesh-advanced[open], .mesh-dock").count()
    page.get_by_label("Choose a region").click()
    page.get_by_label("Refinement region").select_option("0")
    assert page.locator(".mesh-context button[aria-label^='More']").count() == 1
    toggle = page.get_by_role("button", name="Adaptive refinement")
    assert toggle.inner_text() == "Adaptive refinement"
    icons = page.locator(".mesh-primary .mesh-presets svg")
    assert icons.count() == 5
    assert icons.evaluate_all("""icons => icons.every(icon =>
        Math.abs(icon.getBoundingClientRect().width - icons[0].getBoundingClientRect().width) < 1)""")
    density = page.locator(".mesh-primary .mesh-presets [aria-pressed=true]")
    initial = density.all_inner_texts()
    for pressed in ("true", "false"):
        toggle.click()
        page.locator(f".mesh-adaptive[aria-pressed={pressed}]:enabled").wait_for(timeout=30000)
        assert density.all_inner_texts() == initial
    page.get_by_label("Inspect mesh quality").click()
    page.get_by_role("region", name="Mesh quality").wait_for()
    assert page.locator(".mesh-advanced[open]").count() == 1


def test_compact_geometry_actions(page):
    """The region list stays vertical and leaves room for visibility and lock controls."""
    page.goto(url.split("?")[0] + "?example=Current%20bottleneck")
    tree = page.locator(".geometry-card .tree")
    for width in (1280, 1024):
        page.set_viewport_size({"width":width, "height":760})
        neck = tree.locator(".layer-row").filter(has_text="Neck")
        neck.get_by_role("button", name="Neck", exact=True).click()
        assert tree.evaluate("node => node.scrollWidth <= node.clientWidth")
        neck.get_by_role("button", name="Hide Neck in drawing").click()
        neck.get_by_role("button", name="Show Neck in drawing").click()
        neck.get_by_title("Lock", exact=True).click()
        neck.get_by_title("Unlock", exact=True).click()


@pytest.mark.parametrize("volume", [False, True])
def test_integral_controls(page, volume):
    """Every region is selectable, including pairs with identical integrated values."""
    page.set_viewport_size({"width":1330, "height":864})
    page.goto(url.split("?")[0] + ("?volume&example=Thermal%20vias" if volume else "?example=Current%20bottleneck"))
    page.locator(".bar .primary").click()
    page.get_by_role("tab", name="Measure", exact=True).click(timeout=40000)
    page.get_by_role("button", name="Integrals", exact=True).click()
    body = page.locator(".drawer-body")
    page.get_by_role("heading", name="Integrals", exact=True).wait_for()
    assert not body.get_by_text("Integrals", exact=True).count()
    if volume:
        assert body.locator(".integral-measure:visible").count() == 2
        region = body.get_by_label("Region", exact=True)
        surface = body.get_by_label("Surface selection", exact=True)
        volumes = body.get_by_role("group", name="Volume", exact=True)
        areas = body.get_by_role("group", name="Surface", exact=True)
        for label in ("Background", "Heater", "Via 1", "Via 2", "Via 3", "Domain"):
            region.select_option(label=label)
            assert region.locator("option:checked").inner_text() == label
            assert float(volumes.locator("b").first.inner_text().split()[0]) > 0
        for label in surface.locator("option").all_inner_texts():
            surface.select_option(label=label)
            assert surface.locator("option:checked").inner_text() == label
            area = float(areas.locator("b").first.inner_text().split()[0])
            assert area == 52 if label == "Region boundary" else 0 < area < 52
    else:
        group = body.get_by_role("group", name="Integration region")
        values = body.get_by_role("status")
        for width in (1330, 1024):
            page.set_viewport_size({"width":width, "height":820})
            outlines = set()
            for label, area in [("Background", 3.32), ("Left contact", 1.44), ("Right contact", 1.44), ("Neck", .2), ("Domain", 6.4)]:
                group.get_by_role("button", name=label, exact=True).click()
                assert group.locator("[aria-pressed=true]").all_inner_texts() == [label]
                assert values.locator("strong").inner_text() == label
                assert float(values.locator("b").first.inner_text().split()[0]) == area
                outlines.add(page.locator("#canvas").evaluate("canvas => canvas.toDataURL()"))
            assert len(outlines) == 5
    page.get_by_role("button", name="Collapse results", exact=True).click()
    body.wait_for(state="hidden")


def test_motorcycle_mesh_view(page):
    page.goto(url + "&example=Motorcycle%20wind%20tunnel")
    page.locator(".studio-navigation [data-view=mesh]").click()
    page.locator(".mesh-footer progress").wait_for()
    views = page.get_by_role("group", name="Mesh view")
    assert views.locator("[aria-pressed=true]").inner_text() == "Object"
    canvas = page.locator(".v-canvas canvas").first
    original = canvas.evaluate("el => el.toDataURL()")
    for choice in ["Full mesh", "Section", "Object"]:
        views.get_by_role("button", name=choice, exact=True).click()
        views.locator("[aria-pressed=true]", has_text=choice).wait_for()
        if choice == "Full mesh":
            page.wait_for_function("original => document.querySelector('.v-canvas canvas').toDataURL() !== original", arg=original)
    density = page.get_by_role("group", name="Mesh density")
    assert density.locator("button").all_inner_texts() == ["Coarse", "Medium", "Fine", "Extra Fine", "Ultra Fine"]
    page.get_by_label("Edit RAM share").click()
    share = page.get_by_label("Available RAM share", exact=True)
    share.fill("80")
    share.press("Enter")
    page.locator(".mesh-footer button", has_text="RAM 80%").wait_for()
    for index, count in [(0, 4884), (1, 10738), (2, 21861), (3, 29772), (4, 41700)]:
        choice = density.locator("button").nth(index)
        if choice.get_attribute("aria-disabled"):
            choice.hover()
            page.get_by_role("status", name="Context help").get_by_text(f"{count:,} tetrahedra", exact=False).wait_for()
        else:
            choice.click()
            page.locator(f".mesh-footer progress[value='{count}']").wait_for(timeout=30000)


def test_fitted_mesh_help(page):
    page.goto(url + "&example=Stellarator%20blanket%20cooling")
    page.locator(".studio-navigation [data-view=mesh]").click()
    page.locator(".mesh-footer progress").wait_for()
    density = page.get_by_role("group", name="Mesh density")
    selected = density.locator("[aria-pressed=true]").inner_text()
    adaptive = page.get_by_role("button", name="Adaptive refinement")
    assert adaptive.is_visible() and adaptive.is_disabled()
    adaptive.hover()
    assert "prebuilt meshes" in page.get_by_role("status", name="Context help").inner_text()
    for label, cells in [("Extra Fine", "173,333"), ("Ultra Fine", "416,746")]:
        choice = density.get_by_role("button", name=label, exact=True)
        choice.hover()
        help_bar = page.get_by_role("status", name="Context help")
        assert cells in help_bar.inner_text()
        assert "prebuilt mesh" not in help_bar.inner_text()
        assert density.locator("[aria-pressed=true]").inner_text() == selected


@pytest.mark.parametrize("query, field, width", [
    ("?example=Current%20bottleneck", "electric-0", 1024),
    ("?example=Driven%20acoustic%20cavity", "Radiating outlet", 1350),
    ("?volume&example=Stellarator%20blanket%20cooling", "sink", 1180),
    ("?volume&example=Turning%20microchannel", "Drive speed", 1440),
    ("?volume&example=Perforated%20anchor%20plate", "Traction", 1250),
    ("?volume&example=Broadside%20cylinder", "Azimuth", 1320),
])
def test_boundary_symbols(page, query, field, width):
    page.set_viewport_size({"width":width, "height":820})
    page.goto(url.split("?")[0] + query)
    page.locator(".studio-navigation [data-view=physics]").click()
    symbol = page.locator(f'.boundary-symbol[data-condition="{field}"]').first
    symbol.click()
    row = page.locator(f'.studio-inspector [data-field="{field}"]').first
    row.wait_for()
    page.wait_for_function("row => row.contains(document.activeElement)", arg=row.element_handle())
    page.mouse.move(1, 1)
    page.evaluate("document.activeElement.blur()")
    canvas = page.locator(".v-canvas canvas" if "volume" in query else "#canvas").first
    before = canvas.evaluate("el => el.toDataURL()")
    row.hover()
    page.locator(f'.boundary-symbol[data-condition="{field}"][data-highlight]').first.wait_for()
    assert canvas.evaluate("el => el.toDataURL()") != before
    assert page.locator(".studio-inspector").evaluate("el => el.scrollWidth <= el.clientWidth + 1")
    assert symbol.evaluate("el => {const r=el.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight}")


def test_mesh_toolbar_access(page):
    """Keep the viewport actions reachable as the available mesh width changes."""
    page.goto(url + "&example=Thermal%20vias")
    page.locator(".studio-navigation [data-view=mesh]").click()
    page.locator(".mesh-footer progress").wait_for()
    row = page.locator(".studio-mesh-row")
    for width in (1024, 1152, 1366):
        page.set_viewport_size({"width":width, "height":760})
        page.wait_for_function("""() => {
            const row = document.querySelector('.studio-mesh-row')
            return [...row.querySelectorAll('button:enabled,select')].every(button => {
                const b = button.getBoundingClientRect()
                return !b.width || button.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))
            })
        }""")
        row.get_by_role("button", name="Export", exact=True).click()
        page.get_by_role("dialog", name="Export").get_by_text("Still image").wait_for()
        page.keyboard.press("Escape")
        for view, state in (("Section", "visible"), ("Solids", "hidden")):
            if width == 1024:
                row.get_by_role("combobox", name="Mesh view").select_option(label=view)
            else:
                row.get_by_role("button", name=view, exact=True).click()
            page.locator(".studio-mesh-section").wait_for(state=state)


def test_volume_ram_share(*, page):
    """Raise the mesh allowance without resampling the current geometry."""
    page.goto(url.split("?")[0] + "?volume&example=Thermal%20vias")
    page.locator(".studio-navigation [data-view=mesh]").click()
    budget = page.get_by_role("progressbar", name="Mesh budget")
    budget.wait_for()
    original = int(budget.get_attribute("max"))
    count = budget.get_attribute("value")
    page.get_by_role("button", name="Edit RAM share").click()
    share = page.get_by_label("Available RAM share", exact=True)
    share.fill("75")
    share.press("Enter")
    page.wait_for_function("old => document.querySelector('.element-budget progress')?.max > old", arg=original)
    assert budget.get_attribute("value") == count
    assert share.input_value() == "75"
    allowance = page.locator(".metric").filter(has_text="RAM budget").locator("b")
    assert allowance.inner_text().endswith(" MiB")


def test_crystal_and_optical_budget(*, page):
    """Edit a symmetric crystal in place and adjust its optical memory allowance."""
    page.goto(url.split("?")[0])
    page.get_by_label("Search examples").fill("Biaxial guide")
    page.locator(".home-grid .model").click()
    rail = page.get_by_role("group", name="Workspace", exact=True)
    rail.get_by_role("button", name="Materials", exact=True).click()
    page.locator(".material-regions").get_by_text("Crystal", exact=True).click()
    coupling = page.get_by_label("εxy", exact=True)
    assert coupling.input_value() == "0.26"
    assert page.locator(".tensor-components input").count() == 6
    coupling.fill("10")
    coupling.press("Enter")
    assert coupling.input_value() == "0.26"
    page.get_by_text("positive definite", exact=False).wait_for()
    coupling.fill("0.12")
    coupling.press("Enter")
    assert coupling.input_value() == "0.12"
    rail.get_by_role("button", name="Mesh", exact=True).click()
    page.locator(".mesh-advanced > summary").click()
    panel = page.locator(".group").filter(has_text="Resource limits").last
    panel.get_by_text("Estimated RAM", exact=False).wait_for()
    page.get_by_role("button", name="Edit RAM share").click()
    share = page.get_by_label("Available RAM share", exact=True)
    assert share.input_value() == "40"
    share.fill("55")
    share.press("Enter")
    page.wait_for_function("document.querySelector('[aria-label=\"Available RAM share\"]').value === '55'")
    rail.get_by_role("button", name="Materials", exact=True).click()
    page.locator(".material-regions").get_by_text("Crystal", exact=True).click()
    assert coupling.input_value() == "0.12"
    page.get_by_role("button", name="Solve", exact=True).click()
    page.get_by_text("Mode 1 · |E|²", exact=True).first.wait_for(timeout=30000)


def test_component_maps(*, page):
    """Check that the field selector, temporal projection and exported samples agree."""
    page.goto(url.split("?")[0] + "?example=Biaxial%20guide")
    page.locator("#solve").click()
    panel = page.locator(".em-controls")
    trigger = page.locator(".field-picker-trigger")
    picker = page.locator(".field-picker")
    trigger.click(timeout=30000)
    size = picker.bounding_box()
    button_size = trigger.bounding_box()
    picker.get_by_role("group", name="Mode", exact=True).get_by_text("2", exact=True).click()
    picker.get_by_text("E", exact=True).click()
    picker.get_by_text("x", exact=True).click()
    exports = []
    for display in ["Imaginary", "Real"]:
        if not picker.is_visible():
            trigger.click()
        picker.get_by_text(display, exact=True).click()
        assert picker.bounding_box() == size
        page.keyboard.press("Escape")
        expect(picker).to_be_hidden()
        if display == "Real":
            panel.get_by_label("Field angle").fill("90")
        with page.expect_download() as save:
            panel.get_by_label("Export selected field CSV").click()
        lines = save.value.path().read_text().splitlines()
        assert "Mode 2" in lines[0] and "V/m" in lines[0]
        exports.append([float(line.split(",")[-1]) for line in lines[1:]])
    assert len(exports[0]) == len(exports[1]) > 0
    assert max(abs(a - b) for a, b in zip(*exports)) < 1e-12
    trigger.click()
    picker.get_by_text("Phase", exact=True).click()
    assert panel.get_by_text("rad", exact=True).count() == 1
    picker.get_by_text("H", exact=True).click()
    picker.get_by_text("z", exact=True).click()
    picker.get_by_text("Magnitude", exact=True).click()
    assert "Mode 2 · |Hz|" in panel.inner_text() and "A/m" in panel.inner_text()
    picker.get_by_text("S", exact=True).click()
    assert "Sz" in panel.inner_text() and "W/m²" in panel.inner_text()
    picker.get_by_text("Energy", exact=True).click()
    assert picker.bounding_box() == size
    assert trigger.bounding_box() == button_size
    assert "J/m³" in panel.inner_text()
    assert not picker.get_by_role("group", name="Component", exact=True).count()
    page.goto(url + "&example=Mie%20sphere")
    page.locator(".bar .primary").click()
    trigger.click(timeout=60000)
    source = picker.get_by_role("group", name="Source", exact=True)
    source.get_by_text("Total", exact=True).click(timeout=60000)
    assert not picker.get_by_text("H", exact=True).count()
    picker.get_by_text("Polarization", exact=True).click()
    picker.get_by_text("Imaginary", exact=True).click()
    assert "Im(E · pol) · total" in panel.inner_text()


def test_inline_properties(*, page):
    """Check that edits survive region switches and respect shared project materials."""
    regions = page.get_by_role("region", name="Material regions")
    page.goto(url.split("?")[0] + "?example=Biaxial%20guide")
    page.locator(".studio-navigation [data-view=materials]").click()
    regions.get_by_text("Background", exact=True).click()
    index = page.get_by_label("Refractive index", exact=True)
    index.fill("1.37")
    index.press("Enter")
    regions.get_by_text("Crystal", exact=True).click()
    regions.get_by_text("Background", exact=True).click()
    assert index.input_value() == "1.37"
    page.goto(url + "&example=Thermal%20vias")
    page.locator(".studio-navigation [data-view=materials]").click()
    regions.get_by_role("button", name="Via 1").click()
    regions.get_by_label("Material for Via 1", exact=True).select_option(label="Via 2 material")
    page.get_by_text("Shared by 2 regions").wait_for()
    conductivity = page.locator(".material-values").get_by_label("Thermal k")
    conductivity.fill("74")
    conductivity.press("Enter")
    regions.get_by_role("button", name="Via 2").last.click()
    assert conductivity.input_value() == "74"
    page.goto(url + "&example=Mie%20sphere")
    page.locator(".studio-navigation [data-view=materials]").click()
    regions.get_by_text("Sphere", exact=True).click()
    page.get_by_role("button", name="Material library", exact=True).click()
    page.get_by_label("Search materials").fill("Au")
    page.get_by_role("button", name="Assign to Sphere").click()
    freeze = page.get_by_role("button", name="Use constant values")
    freeze.click()
    assert float(index.input_value()) == pytest.approx(0.22769, abs=1e-4)
    page.get_by_role("button", name="Undo", exact=True).click()
    freeze.wait_for()
    page.get_by_role("button", name="Redo", exact=True).click()
    assert float(index.input_value()) == pytest.approx(0.22769, abs=1e-4)


def test_study_destinations(*, page):
    """Check study selection, independent mesh comparison and named configuration recovery."""
    page.goto(url + "&example=Thermal%20vias")
    study = page.locator("[data-view=study]")
    study.click()
    panel = page.locator(".v-left")
    assert panel.locator(".study-modes button").all_inner_texts() == ["Steady", "Transient"]
    assert not panel.locator(".quick-study, .experiment-open, .config3, .study-link").count()
    panel.get_by_text("Transient", exact=True).click()
    duration = panel.get_by_label("Duration", exact=True)
    duration.fill("2")
    duration.press("Enter")
    saved = duration.input_value()
    page.get_by_role("button", name="Runs", exact=True).click()
    page.get_by_label("Configuration name").fill("Pulse")
    page.get_by_title("Keep study inputs").click()
    page.get_by_label("Close dialog").click()
    panel.get_by_text("Steady", exact=True).click()
    assert not duration.count()
    page.get_by_role("button", name="Runs", exact=True).click()
    page.get_by_title("Restore study inputs").click()
    assert duration.input_value() == saved
    open_editor_tool(page, "Sweep and inspect fields")
    panel.get_by_text("Sweep", exact=True).click()
    page.locator("[data-view=mesh]").click()
    page.locator(".mesh-advanced > summary").click()
    page.get_by_text("Compare three grids", exact=True).click()
    panel.get_by_role("tab", name="Measure", exact=True).click(timeout=60000)
    panel.locator(".result-check").wait_for(timeout=60000)
    assert page.get_by_role("button", name="Verification", exact=True).count() == 1
    study.click()
    assert page.get_by_role("button", name="Solve", exact=True).is_visible()
    assert panel.locator(".study-modes button").all_inner_texts() == ["Steady", "Transient"]
    open_editor_tool(page, "Sweep and inspect fields")
    # The opener processes the tool request asynchronously after the child tab closes.
    panel.locator(".study-modes").get_by_role("button", name="Sweep", exact=True).wait_for()
    assert panel.locator(".study-modes [aria-pressed=true]").inner_text() == "Sweep"


@pytest.mark.parametrize("query, volume", [("?example=Current%20bottleneck", False), ("?volume&example=Thermal%20vias", True)])
def test_pinned_inspectors(*, page, query, volume):
    """Check inspector persistence and compact mesh controls against the same canvas bounds."""
    page.set_viewport_size({"width": 1380, "height": 870})
    page.goto(url.split("?")[0] + query)
    drawing = page.locator('.cad canvas' if volume else "#canvas")
    panel = page.locator(".studio-inspector")
    assert not panel.locator(".float-handle, .model-tree").count()
    bounds = drawing.bounding_box()
    camera = page.get_by_role("button", name="Reset isometric view" if volume else "Fit view", exact=True)
    camera_bounds = camera.bounding_box()
    if volume:
        z_axis = page.locator(".orientation-axes g").last
        z_axis.wait_for()
        page.get_by_role("button", name="Look along z", exact=True).click()
        z_axis.wait_for(state="hidden")
        camera.click()
        z_axis.wait_for()
    sidebar = panel.bounding_box()
    assert sidebar["height"] == bounds["height"]
    assert sidebar["x"] + sidebar["width"] == bounds["x"] + bounds["width"]
    edge = panel.locator(".inspector-resize")
    for delta in (-90, 45):
        start = edge.bounding_box()
        edge.hover()
        page.mouse.down()
        page.mouse.move(start["x"] + start["width"]/2 + delta, start["y"] + start["height"]/2, steps=5)
        page.mouse.up()
        assert panel.bounding_box()["width"] == sidebar["width"] + (90 if delta < 0 else 45)
    page.reload()
    panel.wait_for()
    for width in (1024, 1152, 1380):
        page.set_viewport_size({"width": width, "height": 870})
        assert panel.bounding_box()["width"] == sidebar["width"] + 45
        assert panel.bounding_box()["y"] == drawing.bounding_box()["y"]
        assert edge.is_visible()
    edge.dblclick()
    assert panel.bounding_box() == sidebar
    assert not page.locator('[aria-label="Pin sidebar"], [aria-label="Unpin sidebar"]').count()
    page.get_by_role("button", name="Minimize panel", exact=True).click()
    assert drawing.bounding_box() == bounds
    page.get_by_role("button", name="Show panel", exact=True).click()
    for tab in ("physics", "materials", "study", "design", "mesh"):
        page.locator(f".studio-navigation [data-view={tab}]").click()
        canvas = page.locator('.v-canvas canvas' if volume else "#canvas")
        assert panel.bounding_box() == sidebar
        # Mesh choices share the camera row without shifting the camera buttons.
        camera_box = camera.bounding_box()
        assert camera_box["x"] == camera_bounds["x"]
        assert camera_box["y"] == camera_bounds["y"]
        camera.click(trial=True)
        assert canvas.bounding_box(timeout=20000) == bounds
    if volume:
        # Keep the selected region when the mesh inspector collapses.
        page.locator(".mesh-advanced > summary").click()
        page.get_by_label("Choose a region").click()
        page.get_by_label("Refinement region").select_option(label="Via 1")
    page.get_by_role("button", name="Minimize panel", exact=True).click()
    assert panel.is_hidden()
    page.locator(".mesh-dock .mesh-presets").wait_for()
    budget = page.get_by_role("progressbar", name="Mesh budget")
    budget.wait_for()
    original_count = int(budget.get_attribute("value"))
    if not volume:
        canvas.click(position={"x": 490, "y": 369})
    local = page.locator(".mesh-local")
    increase = local.get_by_role("button", name="More refinement" if volume else "More local refinement")
    increase.click()
    page.wait_for_function("previous => document.querySelector('.float-budget progress')?.value > previous", arg=original_count)
    assert canvas.bounding_box() == bounds
    page.get_by_role("button", name="Mesh settings", exact=True).click()
    page.get_by_role("button", name="Inspect mesh quality").click()
    page.get_by_role("region", name="Mesh quality").wait_for()
    assert not local.locator("button").count()
    assert canvas.bounding_box() == bounds
    page.get_by_role("button", name="Minimize panel", exact=True).click()
    page.locator("footer").get_by_role("button", name="Console", exact=True).click()
    assert canvas.bounding_box() == bounds
    page.keyboard.press("Escape")
    page.locator(".bar .primary").click()
    page.locator("[data-view=result][aria-pressed=true]").wait_for(timeout=40000)
    assert camera.bounding_box() == camera_bounds
    camera.click(trial=True)
    assert canvas.bounding_box() == bounds
    page.set_viewport_size({"width": 1024, "height": 870})
    camera.click(trial=True)
    desktop_panel = panel.bounding_box()
    assert desktop_panel["y"] == canvas.bounding_box()["y"]
    assert edge.is_visible()
    page.set_viewport_size({"width": 640, "height": 870})
    assert panel.bounding_box() == desktop_panel
    assert page.evaluate("document.documentElement.scrollWidth >= 1024")
    page.evaluate("window.scrollTo(document.documentElement.scrollWidth, 0)")
    assert page.evaluate("window.scrollX > 0")
    assert panel.bounding_box()["x"] + panel.bounding_box()["width"] <= 640
    page.get_by_role("button", name="Minimize panel", exact=True).click()
    assert panel.is_hidden()
    page.set_viewport_size({"width": 1380, "height": 870})
    page.get_by_role("button", name="Show panel", exact=True).click()
    assert panel.bounding_box()["width"] == sidebar["width"]


@pytest.mark.parametrize("name", ["Transient microheater", "Empty TEM guide"])
def test_volume_gif(page, name):
    """Time histories and phase playback use the same export menu as deformation."""
    page.goto(url + "&example=" + name.replace(" ", "%20"))
    page.locator(".bar .primary").click()
    page.locator("[data-view=result][aria-pressed=true]").wait_for(timeout=90000)
    if name == "Transient microheater":
        assert page.get_by_role("button", name="Surface", exact=True).get_attribute("aria-pressed") == "true"
    if name == "Empty TEM guide":
        page.get_by_role("button", name="Slice", exact=True).click()
        page.locator(".field-picker-trigger").click()
        page.get_by_role("group", name="Component", exact=True).get_by_text("y", exact=True).click()
        page.get_by_role("group", name="Representation", exact=True).get_by_text("Real", exact=True).click()
        page.keyboard.press("Escape")
    page.get_by_role("tab", name="Export", exact=True).click()
    fps = page.get_by_role("combobox", name="GIF frame rate")
    assert fps.input_value() == "10"
    rate = 5 if name == "Transient microheater" else 15
    fps.select_option(str(rate))
    assert page.get_by_role("button", name="Animated GIF").is_visible()
    with page.expect_download(timeout=90000) as clip:
        page.get_by_role("button", name="Animated GIF").click()
    assert_gif_timing(clip.value.path(), rate)


def assert_gif_timing(path, rate):
    data = path.read_bytes()
    assert data.startswith(b"GIF89a")
    # GIF graphic control extensions store the delay in hundredths of a second.
    fields = re.findall(rb"\x21\xf9\x04.(..).\x00\x2c", data, re.DOTALL)
    delays = [int.from_bytes(field, "little") for field in fields]
    assert len(delays) == 3 * rate
    assert sum(delays) == 300
    assert max(delays) - min(delays) <= 1


def test_presentation_export(*, page):
    """Export shaded geometry without offering a nonexistent animation."""
    page.goto(url+"&example=Thermal%20vias")
    page.get_by_role("button", name="Presentation view").click()
    page.get_by_role("button", name="Assembly appearance").click()
    page.get_by_label("Explode",exact=True).fill("0.3")
    page.locator(".display-tools select").select_option(label="Radial")
    page.get_by_label("Contact shadows").check()
    page.get_by_label("Opacity", exact=True).fill("0.6")
    assert not page.get_by_role("button", name="Camera path").count()
    page.locator(".viewport-tools").get_by_role("button", name="Export", exact=True).click()
    assert not page.get_by_role("button", name="Animated GIF").count()
    with page.expect_download() as image:
        page.get_by_role("button", name="Still image PNG").click()
    assert image.value.path().read_bytes().startswith(b"\x89PNG")


def test_section_positions(*, page):
    """Keep independent positions on the three orthogonal cuts."""
    page.goto(url+"&example=Thermal%20vias")
    page.locator(".bar .primary").click()
    page.locator("[data-view=result][aria-pressed=true]").wait_for(timeout=30000)
    page.get_by_role("button", name="Surface", exact=True).click()
    page.get_by_role("tab", name="Plot", exact=True).click()
    page.locator("#plot-settings .plot-colors > summary").click()
    maximum = page.get_by_label("Domain maximum", exact=True)
    assert not maximum.is_checked()
    tag = page.locator(".annotation-text").filter(has_text="Max ·")
    assert not tag.count()
    maximum.check()
    tag.wait_for()
    maximum.uncheck()
    tag.wait_for(state="detached")
    page.keyboard.press("Escape")
    page.get_by_role("button", name="Slice", exact=True).click()
    page.get_by_role("tab", name="Plot", exact=True).click()
    assert page.get_by_label("Figure legend").count() == 0
    page.locator("#plot-settings .field-visual > summary").click(timeout=60000)
    page.get_by_label("Three planes").check()
    page.keyboard.press("Escape")
    controls = page.locator(".plane-controls")
    controls.get_by_role("slider").fill("0")
    assert not page.get_by_role("button", name="Play", exact=True).count()
    assert not page.locator(".time-strip").count()
    assert "µm" in controls.text_content()
    for axis, value in zip("XYZ", ["245","650","810"]):
        controls.get_by_text(axis, exact=True).click()
        controls.get_by_role("slider").fill(value)
    for axis, value in zip("XYZ", ["245","650","810"]):
        controls.get_by_text(axis, exact=True).click()
        assert controls.get_by_role("slider").input_value() == value


def test_tracked_indices(*, page):
    """The adaptive target applies to both coupler modes."""
    page.goto(url.split("?")[0] + "?example=Directional%20coupler")
    page.locator("[data-view=mesh]").click()
    page.get_by_role("button", name="Coarse", exact=True).click()
    page.get_by_role("button", name="Adaptive refinement", exact=True).click()
    page.locator(".mesh-advanced > summary").click()
    page.get_by_role("group", name="Accuracy presets").get_by_text("Preview").click()
    page.locator("#solve").click()
    page.locator("[data-view=result][aria-pressed=true]").wait_for(timeout=120000)
    page.get_by_role("button", name="Verification", exact=True).click()
    page.get_by_role("group", name="Convergence view").get_by_text("Table").click()
    study = page.locator(".verify-table")
    study.get_by_text("Breakdown").last.click()
    assert "Mode 2 Re(neff)" in study.locator("details[open]").inner_text()
    page.locator(".verify-heading").get_by_role("button", name="History", exact=True).click()
    assert "target 5%" in page.locator(".verify-study").inner_text()


def test_inverse_workspace(*, page):
    """Check design, export, calibration and the photonic workflow link."""
    page.goto(url.split("?")[0] + "?gallery=studies")
    page.get_by_role("button", name="Material design", exact=True).wait_for()
    page.goto(url.split("?")[0] + "?design=material")
    lab = page.locator(".inverse")
    if page.request.get(url.split("?")[0] + "api/devices").json().get("materialResponse"):
        advanced = page.request.get(url.split("?")[0] + "api/devices").json().get("projectedDesign")
        if advanced:
            lab.get_by_label("Linear solver").select_option("4")
            lab.get_by_label("Projection sharpness").fill("2")
            lab.get_by_label("Heater feedback").fill("50")
        lab.get_by_text("Optimize material").click()
        if advanced:
            lab.get_by_text("Regulated power", exact=False).wait_for()
        lab.get_by_text("Gradient checks", exact=False).wait_for()
        with page.expect_download() as save:
            lab.get_by_text("Save inputs and results").click()
        report = json.loads(save.value.path().read_text())
        assert report["result"]["final"] < report["result"]["initial"]
        lab.get_by_text("Fit measurements").click()
        lab.get_by_text("Fit coefficient").click()
        lab.get_by_text("Held-out RMSE", exact=False).wait_for()
        lab.get_by_text("Reopen saved inputs").click()
        lab.get_by_label("Load inverse study").set_input_files(save.value.path())
        lab.get_by_text("Optimize material").wait_for()
        assert not lab.get_by_text("Gradient checks", exact=False).count()
        if advanced:
            assert lab.get_by_label("Linear solver").input_value() == "4"
            assert lab.get_by_label("Heater feedback").input_value() == "50"
        lab.get_by_label("Specimen").select_option("duct")
        lab.get_by_text("Optimize material").click()
        lab.get_by_text("Mesh history", exact=False).click()
        lab.get_by_text("Estimated absolute Richardson correction", exact=False).wait_for()
    else:
        lab.get_by_text("material_response", exact=False).wait_for()
    lab.get_by_text("Photonic splitter", exact=False).click()
    page.wait_for_url("**/?study=adjoint-splitter")


@pytest.mark.usefixtures("demo_assets")
def test_flagship_studies(*, page):
    """Audit the solver, refine a comparison and resume a wavelength design."""
    pytest.importorskip("OptiFEM.engineering")
    page.goto(url.split("?")[0] + "?experiment=flagships")
    panel = page.locator(".flagship")
    panel.get_by_text("Run study").click()
    panel.get_by_text("Checks passed", exact=False).wait_for(timeout=30000)
    panel.get_by_text("Pin comparison").click()
    panel.get_by_label("Mesh target", exact=False).fill("0.001")
    panel.get_by_text("Run study").click()
    panel.get_by_text("Review required", exact=False).wait_for()
    panel.get_by_text("Pinned", exact=True).wait_for()
    panel.get_by_text("Refinement history").click()
    assert panel.locator("details tbody tr").count() == 4
    with page.expect_download() as save:
        panel.get_by_text("HTML report").click()
    assert "❌ Review" in save.value.path().read_text(encoding="utf-8")
    panel.locator("select").select_option("router")
    panel.get_by_text("Run study").click()
    panel.get_by_text("Save checkpoint").wait_for(timeout=30000)
    panel.locator("canvas").wait_for(timeout=60000)
    with page.expect_download() as checkpoint:
        panel.get_by_text("Save checkpoint").click()
    assert json.loads(checkpoint.value.path().read_text())["format"] == "router-1"
    panel.get_by_text("Resume design").click()
    panel.get_by_role("button", name="Cancel", exact=True).click()
    panel.get_by_text("Resume design").wait_for()
    panel.get_by_text("Restore checkpoint").click()
    panel.get_by_label("Load router checkpoint").set_input_files(checkpoint.value.path())
    panel.get_by_text("Resume design").click()
    panel.get_by_text("Python script").wait_for(timeout=60000)


def open_workbench(page):
    """Use command search from either the drawing or results."""
    page.locator(".model2 nav").first.wait_for(state="attached")
    assert not page.locator(".model2 nav button").filter(has_text="Workbench").count()
    page.get_by_label("Search model commands", exact=True).first.click()
    page.get_by_label("Search commands").fill("Workbench")
    page.keyboard.press("Enter")
    page.locator(".wb-study").wait_for()


def test_workbench_command(page):
    page.goto(url.split("?")[0] + "?example=Current%20bottleneck")
    open_workbench(page)


def test_fine_demultiplexer(page):
    """Solve the fitted Fine grid without silently coarsening it."""
    page.goto(url.split("?")[0] + "?example=Wavelength%20demultiplexer")
    page.locator("[data-view=mesh]").click()
    density = page.get_by_role("group", name="Mesh density")
    density.get_by_text("Fine", exact=True).click()
    density.locator("[aria-pressed=true]").filter(has_text="Fine").wait_for()
    page.locator("#solve").click()
    page.locator("[data-view=result][aria-pressed=true]").wait_for(timeout=30000)
    with page.expect_download() as save:
        page.get_by_title("Save project", exact=True).click()
    state = json.loads(gzip.decompress(save.value.path().read_bytes()))["state"]
    result = state["runs"][-1]["data"]
    assert len(result["points"]) == 4067
    assert result["opticalBudget"]["method"] == "CPU · sparse LU"
    assert dict(result["observables"])["Power defect"] < 1e-8


@pytest.mark.usefixtures("demo_assets")
def test_editable_splitter(*, page):
    """Edit a preset, optimize the drawn insert and recover its study and fields."""
    page.goto(url.split("?")[0] + "?experiment=splitter")
    page.get_by_text("Target a 70/30 split", exact=True).click()
    page.get_by_text("Open as editable project", exact=True).click()
    open_workbench(page)
    panel = page.locator(".wb-study")
    assert panel.get_by_label("Start A").input_value() == "70"
    panel.get_by_label("Start A").fill("65")
    with page.expect_popup() as popup:
        panel.get_by_text("Open study", exact=True).click()
    builder = popup.value.locator(".study-builder")
    builder.get_by_label("Design steps", exact=True).fill("3")
    builder.get_by_label("Design steps", exact=True).press("Tab")
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Start run").click()
    builder.locator(".study-run-status").filter(has_text="Completed 4 samples").wait_for(timeout=60000)
    popup.value.close()
    open_workbench(page)
    panel.get_by_label("Start A").fill("65")
    panel.get_by_text("Apply settings", exact=True).click()
    page.locator("#solve").click()
    page.locator(".studio-navigation [data-view=result][aria-pressed=true]").wait_for()
    with TemporaryDirectory() as folder:
        with page.expect_download() as save:
            page.get_by_title("Save project", exact=True).click()
        destination = Path(folder) / "design.ofem"
        save.value.save_as(destination)
        state = json.loads(gzip.decompress(destination.read_bytes()))["state"]
        data = next(r["data"] for r in state["runs"] if r["run"] == state["runId"])
        assert data["fields"][0]["name"] == "|Ez|"
        assert dict(data["observables"])["Power defect"] < 1e-8
        page.goto(url.split("?")[0])
        page.locator("input[type=file]").first.set_input_files(destination)
        page.locator(".studio-navigation [data-view=result][aria-pressed=true]").wait_for()
        open_workbench(page)
        assert panel.get_by_label("Start A").input_value() == "65"
        assert state["runs"][0]["project"]["workbench"]["steps"] == 0


@pytest.mark.usefixtures("demo_assets")
def test_workbench_heat(*, page):
    """Search the heater bias and evaluate a line integral on the selected drawing."""
    page.goto(url.split("?")[0] + "?experiment=flagships")
    page.get_by_text("Open as editable project", exact=True).click()
    open_workbench(page)
    panel = page.locator(".wb-study")
    panel.get_by_label("Uniform samples").fill("3")
    with page.expect_popup() as popup:
        panel.get_by_text("Open study", exact=True).click()
    builder = popup.value.locator(".study-builder")
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Start run").click()
    builder.locator(".study-run-status").filter(has_text="Completed 3 samples").wait_for(timeout=30000)
    popup.value.close()
    page.locator("#solve").click()
    page.locator(".studio-navigation [data-view=result][aria-pressed=true]").wait_for()
    open_workbench(page)
    panel.get_by_role("button", name="Measure", exact=True).click()
    panel.get_by_label("Readout").select_option("line")
    panel.get_by_label("Field expression").fill("abs(f1)")
    panel.get_by_text("Measure current result").click()
    assert "line abs(f1)" in panel.get_by_role("status").inner_text()
    panel.get_by_text("Solve and measure").click()
    panel.get_by_text("Open in Results").wait_for()
    assert "line abs(f1)" in panel.get_by_role("status").inner_text()


@pytest.mark.parametrize("study", ["particle", "flow", "phase", "taper", "router", "mzi"])
@pytest.mark.usefixtures("demo_assets")
def test_editable_templates(*, page, study):
    """Check editor transfers, operating points and the native project reader."""
    experiment = "mzi" if study == "mzi" else "flagships"
    page.goto(url.split("?")[0] + "?experiment=" + experiment)
    if experiment == "flagships":
        page.locator(".flagship select").first.select_option(study)
    else:
        page.get_by_text("Double the bias", exact=True).click()
    page.get_by_text("Open as editable project", exact=True).click()
    label = "Save 3D project" if study == "particle" else "Save project"
    with TemporaryDirectory() as folder:
        with page.expect_download() as save:
            page.get_by_title(label, exact=True).click()
        destination = Path(folder) / (study + ".ofem")
        save.value.save_as(destination)
        doc = json.loads(gzip.decompress(destination.read_bytes()))["model"]
        if study == "particle":
            assert doc["wavelength"] == 0.532 and doc["irradiance"] == 5e8
            assert doc["items"][0]["size"] == [0.03]*3
        elif study == "flow":
            assert doc["flow"]["speed"] == pytest.approx(1.875)
        elif study == "phase":
            assert doc["bc"]["electric"][0]["value"] == 0.5
        elif study == "taper":
            assert doc["items"][0]["w"] == 6.8
        elif study == "router":
            assert doc["workbench"]["end"] == 1100
        else:
            assert doc["bc"]["electric"][0]["value"] == 4
        page.goto(url.split("?")[0])
        page.locator("input[type=file]").first.set_input_files(destination)
        page.get_by_title(label, exact=True).wait_for()


def test_fitted_boundary_diagnostics(page):
    """Check remeshed named contacts and navigate to the correct condition."""
    page.goto(url + "&example=Twin%20bead%20capacitor")
    page.locator("[data-view=mesh]").click()
    page.locator(".mesh-advanced > summary").click()
    panel = page.get_by_role("region", name="Boundary assignments")
    terminal = panel.locator(".contact-summary").filter(has_text="Terminal")
    terminal.get_by_text("triangles").wait_for(timeout=30000)
    assert "Anode" in terminal.inner_text()
    page.get_by_role("button", name="Quality", exact=True).click()
    legend = page.locator(".v-center .flow-scale").bounding_box()
    assert legend["y"] + legend["height"] <= page.locator(".v-tools[data-dock=true]").bounding_box()["y"]
    assert "1st / 5th percentile" in page.get_by_role("region", name="Mesh quality").inner_text()
    page.get_by_role("group", name="Mesh density").get_by_text("Coarse", exact=True).click()
    page.locator(".mesh-sizing:not([disabled])").wait_for(timeout=30000)
    terminal.get_by_text("triangles").wait_for()
    assert "Cathode" in panel.locator(".contact-summary").filter(has_text="Ground").inner_text()
    page.locator(".studio-navigation [data-view=physics]").click()
    page.get_by_role("button", name="Inspect ground", exact=True).click()
    page.locator(".bc3[data-active=true]").get_by_text("Cathode · Entire surface").wait_for()


def test_sphere_volume_inspector(page):
    """Compare every displayed electrode with the exported physical tetrahedra on two grids."""
    from math import fsum, pi

    page.goto(url + "&example=Twin%20bead%20capacitor")
    page.locator("[data-view=mesh]").click()
    page.locator(".mesh-advanced > summary").click()
    panel = page.get_by_role("region", name="Sphere volumes")
    counts = []
    for coarse in (False, True):
        if coarse:
            page.get_by_role("group", name="Mesh density").get_by_text("Coarse", exact=True).click()
        page.locator(".mesh-sizing:not([disabled])").wait_for(timeout=30000)
        panel.wait_for(timeout=30000)
        with page.expect_download() as save:
            page.get_by_title("Save 3D project", exact=True).click()
        mesh = json.loads(gzip.decompress(save.value.path().read_bytes()))["state"]["mesh"]
        counts.append(len(mesh["cells"]))
        rows = panel.locator("tbody tr")
        assert rows.count() == 2
        for label, name in enumerate(("Anode", "Cathode"), 1):
            row = rows.nth(label - 1)
            assert name in row.inner_text()
            measured, exact, percent = map(float, row.locator("td").all_inner_texts())
            volume = fsum(v for k, v in zip(mesh["labels"], mesh["volumes"], strict=True) if k == label)
            assert measured == pytest.approx(volume, rel=5e-5)
            assert exact == pytest.approx(pi / 6, rel=5e-5)
            assert percent == pytest.approx(100 * (volume / (pi / 6) - 1), rel=5e-3)
    assert counts[1] < counts[0]


def test_step_heat(*, page, tmp_path):
    """Save a bonded cylinder study, reopen, solve and inspect exported temperatures."""
    gmsh = pytest.importorskip("gmsh")
    pytest.importorskip("OptiFEM.cad_conduction")
    from OptiFEM import CAD

    source = tmp_path / "cylinder.step"
    with CAD(unit=1e-3) as cad:
        for i in range(2):
            cad.occ.addCylinder(0, 0, i, 0, 0, 1, 0.6)
        cad.export_step(path=source)
    page.goto(url + "&example=Blank%20volume")
    page.get_by_role("button", name="Assembly", exact=True).click()
    panel = page.get_by_role("region", name="STEP inspection")
    upload = panel.get_by_label("STEP file", exact=True)
    upload.set_input_files(source)
    panel.get_by_label("Solid 1 material", exact=True).select_option(label="Copper")
    panel.get_by_label("Solid 2 material", exact=True).select_option(label="Fused silica")
    panel.get_by_label("Bonded faces", exact=True).fill("1-2")
    panel.get_by_label("Steady heat conduction").check()
    panel.get_by_label("Upper plane", exact=True).fill("321")
    panel.get_by_label("k1 · Copper").fill("390")
    panel.get_by_label("Refine to resistance target").check()
    with page.expect_download() as save:
        panel.get_by_role("button", name="Save STEP study").click()
    study = tmp_path / "thermal.ofstep"
    save.value.save_as(study)
    upload.set_input_files(study)
    assert panel.get_by_label("k1 · Copper").input_value() == "390"
    assert panel.get_by_label("Upper plane", exact=True).input_value() == "321"
    panel.get_by_role("button", name="Solve STEP heat").click()
    panel.get_by_text("Resistance target met", exact=True).wait_for(timeout=60000)
    assert panel.locator(".step-level").count() == 3
    panel.get_by_text("Verification · Resistance stabilized").wait_for()
    panel.get_by_text("Export field figure").click()
    panel.get_by_label("Caption", exact=True).fill("Bonded cylinder")
    with page.expect_download() as image:
        panel.get_by_role("button", name="Save PNG · 2400").click()
    png = image.value.path().read_bytes()
    assert png[:8] == b"\x89PNG\r\n\x1a\n"
    assert int.from_bytes(png[16:20], "big") == 2400 and int.from_bytes(png[20:24], "big") == 1320
    with page.expect_download() as progress:
        panel.get_by_role("button", name="Download convergence CSV").click()
    rows = list(csv.DictReader(progress.value.path().read_text().splitlines()))
    assert len(rows) == 3 and float(rows[-1]["change_percent"]) < 1
    panel.get_by_label("Probe node").fill("10")
    panel.get_by_label("Probe node").press("Enter")
    panel.get_by_text("Node 10 ·", exact=False).wait_for()
    with page.expect_download() as export:
        panel.get_by_role("button", name="Download Gmsh mesh").click()
    target = tmp_path / "thermal.msh"
    export.value.save_as(target)
    with CAD():
        gmsh.open(str(target))
        view, = gmsh.view.getTags()
        kind, nodes, values, _, _ = gmsh.view.getModelData(view, 0)
        assert kind == "NodeData" and len(nodes) == len(gmsh.model.mesh.getNodes()[0])
        assert min(v[0] for v in values) == pytest.approx(300)
        assert max(v[0] for v in values) == pytest.approx(321)
    panel.get_by_label("Heat axis").select_option("0")
    assert not panel.get_by_label("Probe node").count()
    panel.get_by_role("button", name="Solve STEP heat").click()
    panel.get_by_text("No complete planar terminal", exact=False).wait_for(timeout=60000)


def test_step_profile_fit(*, page, tmp_path):
    """Retry a cone in a real worker and verify the restored strict study."""
    pytest.importorskip("gmsh")
    pytest.importorskip("OptiFEM.cad_bounds")
    from OptiFEM import CAD

    source = tmp_path / "taper.step"
    with CAD(unit=1e-3) as cad:
        cad.occ.addCone(0, 0, 0, 0, 0, 1, 1, 0.75)
        cad.export_step(path=source)
    page.goto(url + "&example=Blank%20volume")
    page.get_by_role("button", name="Assembly", exact=True).click()
    panel = page.get_by_role("region", name="STEP inspection")
    upload = panel.get_by_label("STEP file", exact=True)
    upload.set_input_files(source)
    panel.get_by_label("Solid 1 material", exact=True).select_option(label="Copper")

    def change(label, value):
        control = panel.get_by_label(label, exact=True)
        control.fill(value)
        control.press("Enter")

    change("Target spacing", "800")
    change("Segments per circle", "8")
    panel.get_by_text("Local sizing and verification", exact=True).click()
    change("Gap intervals", "3")
    change("Quality passes", "2")
    change("Rim ratio", "12")
    change("Maximum fit passes", "3")
    panel.get_by_label("STEP verification").select_option("strict")
    generate = panel.get_by_role("button", name="Generate tetrahedra")
    assert generate.is_disabled()
    change("CAD error allowance", "1")
    with page.expect_download() as save:
        panel.get_by_role("button", name="Save STEP study").click()
    study = tmp_path / "taper.ofstep"
    save.value.save_as(study)
    portable = json.loads(study.read_text())
    portable["solids"][0]["center"][1] += 1e-20
    study.write_text(json.dumps(portable))
    upload.set_input_files(study)
    assert panel.get_by_label("Gap intervals").input_value() == "3"
    assert panel.get_by_label("Quality passes").input_value() == "2"
    change("Gap intervals", "0")
    change("Quality passes", "0")
    assert panel.get_by_label("Rim ratio").input_value() == "12"
    assert panel.get_by_label("STEP verification").input_value() == "strict"
    generate.click()
    panel.get_by_text("Global cell intersection checks passed", exact=True).wait_for(timeout=60000)
    assert "Geometry fit · 2 passes" in panel.inner_text()
    assert "Trimmed face bound" in panel.inner_text()
    change("Profile intervals", "2")
    assert not panel.get_by_label("STEP surface triangles").count()
    generate.click()
    panel.get_by_label("STEP surface triangles").wait_for(timeout=60000)
    assert "Geometry fit · 2 passes" not in panel.inner_text()
    moved = json.loads(study.read_text())
    moved["solids"][0]["center"][1] += 1e-5
    study.write_text(json.dumps(moved))
    upload.set_input_files(study)
    panel.get_by_text("STEP study solid identities changed.", exact=False).wait_for()
    invalid = portable
    assert invalid["format"] == "optifem-step/2"
    invalid["settings"]["fit"]["profile"] = 100000
    study.write_text(json.dumps(invalid))
    upload.set_input_files(study)
    panel.get_by_text("Invalid STEP study settings.", exact=True).wait_for()
    del invalid["settings"]["fit"]
    invalid["format"] = "optifem-step/1"
    study.write_text(json.dumps(invalid))
    upload.set_input_files(study)
    assert panel.get_by_label("STEP verification").input_value() == "sampled"
    assert panel.get_by_label("Maximum fit passes").input_value() == "1"


def test_schwarz_workspace(*, page):
    """Solve a 3D assembly with two-level CG and inspect its solver label."""
    pytest.importorskip("OptiFEM.topology")
    page.goto(url + "&example=Thermal%20vias")
    page.locator("[data-view=study]").click()
    page.get_by_role("combobox", name="Compute").select_option("schwarz")
    page.locator(".bar .primary").click()
    page.locator("[data-view=result][aria-pressed=true]").wait_for(timeout=30000)
    assert not page.locator(".quick-study").count()
    page.get_by_role("tab", name="Measure", exact=True).click()
    measurements = page.locator('[data-tone="measurement"]').first
    measurements.locator("summary").first.click()
    assert not measurements.locator(".metric").first.is_visible()
    measurements.locator("summary").first.press("Enter")
    assert measurements.locator(".metric").first.is_visible()
    page.locator(".run-inputs summary").click()
    assert "Sink temperature" in page.locator(".run-inputs").inner_text()
    page.get_by_text("Solver diagnostics", exact=True).click()
    page.get_by_text("Compute · CPU · float64 · Two-level Schwarz", exact=True).wait_for(timeout=5000)


@pytest.mark.parametrize("slug", ["current-bottleneck", "thermal-vias"])
def test_python_exchange(page, tmp_path, slug):
    """Run a real exported design, reject wrong coordinates and inspect linked figures."""
    from optifem_studio.automation import read_table, run_design, write_table

    page.goto(url.split("?")[0] + "?study=" + slug)
    builder = page.locator(".study-builder")
    builder.get_by_role("button", name="Edit study", exact=True).click()
    builder.get_by_label("Samples", exact=True).fill("5")
    builder.get_by_label("Samples", exact=True).blur()
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Python", exact=True).click()
    with page.expect_download() as exported:
        builder.get_by_text("Download design.json", exact=True).click()
    design = read_table(exported.value.path())
    assert len(design["cases"]) == 5
    with page.expect_download() as notebook:
        builder.get_by_text("Download study.ipynb", exact=True).click()
    cells = json.loads(notebook.value.path().read_text())["cells"]
    code = "\n".join(cell["source"] for cell in cells)
    subprocess.run([sys.executable, "-c", code], cwd=tmp_path, check=True, timeout=90)
    replay = read_table(tmp_path / "run/results.json")
    assert replay["cases"] == design["cases"]
    table = run_design(design, tmp_path)
    output = tmp_path / "results.json"
    write_table(table, output)
    table["rows"][0]["point"] = {}
    write_table(table, tmp_path / "wrong.json")
    upload = builder.get_by_label("Import Python results")
    upload.set_input_files(tmp_path / "wrong.json")
    builder.get_by_text("Inputs differ at sample", exact=False).wait_for()
    upload.set_input_files(output)
    builder.get_by_text("Completed 5 samples", exact=True).wait_for()
    builder.locator(".study-tabs").get_by_role("button", name="Explore", exact=True).click()
    dialog = builder.get_by_role("dialog", name="Analyze samples")
    dialog.get_by_text("+ Reading", exact=True).click()
    dialog.get_by_label("Linear fit").check()
    dialog.get_by_label("Next visible sample").click()
    dialog.get_by_text("Δ from #2", exact=True).click()
    assert dialog.locator("tbody tr").count() == 2
    assert dialog.locator("tbody tr td:nth-child(2)").all_inner_texts() == ["0", "0"]
    chart = dialog.locator("svg")
    box = chart.bounding_box()
    page.mouse.move(box["x"] + box["width"] * .32, box["y"] + 100)
    page.mouse.down()
    page.mouse.move(box["x"] + box["width"] * .76, box["y"] + 100, steps=4)
    page.mouse.up()
    dialog.get_by_text("3 / 5 samples", exact=True).wait_for()
    for label in ["SVG", "PNG", "visible CSV"]:
        with page.expect_download() as saved:
            dialog.get_by_text("Save " + label, exact=True).click()
        data = saved.value.path().read_bytes()
        if label == "SVG":
            assert b"data-cursor" not in data and b"3 samples" in data
        elif label == "PNG":
            assert data.startswith(b"\x89PNG") and int.from_bytes(data[16:20], "big") == 2760
        else:
            assert len(data.splitlines()) == 4
    dialog.get_by_text("Reset range", exact=True).click()
    page.set_viewport_size({"width": 1024, "height": 810})
    assert dialog.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
    assert dialog.locator(".analysis-canvas").evaluate("el => el.scrollWidth <= el.clientWidth + 1")
    page.keyboard.press("Escape")
    builder.get_by_role("button", name="Runs", exact=True).click()
    builder.get_by_text("Python import", exact=False).first.wait_for()


def test_study_camera_link(page):
    """The duplicated view follows the shared camera only when explicitly linked."""
    page.goto(url.split("?")[0] + "?study=thermal-vias")
    builder = page.locator(".study-builder")
    builder.get_by_role("button", name="Edit study", exact=True).click()
    panels = builder.locator(".plot-slot")
    panels.first.get_by_title("Duplicate").click()
    link = builder.get_by_label("Link 3D camera")
    assert not link.is_checked()
    link.check()
    camera = panels.last.locator(".study-cad canvas").first
    camera.wait_for()
    panels.first.get_by_title("Panel settings").click()
    page.wait_for_timeout(450)
    before = camera.screenshot()
    panels.first.get_by_title("Look along x").click()
    page.wait_for_timeout(550)
    after = camera.screenshot()
    assert before != after
    panels.last.get_by_title("Panel settings").click()
    link.uncheck()
    panels.first.get_by_title("Panel settings").click()
    page.wait_for_timeout(450)
    independent = camera.screenshot()
    panels.first.get_by_title("Look along z").click()
    page.wait_for_timeout(550)
    assert camera.screenshot() == independent


def test_physics_builder(*, page):
    """Edit a transient pair and verify the linear link in the saved draft."""
    page.goto(url.split("?")[0] + "?example=Two-stage%20signal%20spread")
    page.locator(".studio-navigation [data-view=physics]").click()
    page.get_by_role("button", name="Edit equations").click()
    pane = page.get_by_role("dialog")
    pane.get_by_label("Physics template").select_option("transfer")
    pane.get_by_text("Replace draft", exact=True).click()
    pane.get_by_role("button", name="Connect u to v").click()
    pane.get_by_label("Linear coefficient · u → v").fill("-750")
    assert "-750" in pane.get_by_role("button", name="Connect u to v").inner_text()
    for width in (1024, 1440):
        page.set_viewport_size(dict(width=width, height=920))
        assert pane.evaluate("(el)=>el.scrollWidth <= el.clientWidth+2")
    pane.get_by_text("Apply equations", exact=True).click()
    page.locator("#solve").click()
    page.locator(".studio-navigation [data-view=result][aria-pressed=true]").wait_for(timeout=30000)


def test_turbulent_and_melting_examples(*, page):
    """Inspect heat transfer settings and solve both examples in Studio."""
    page.goto(url.split("?")[0] + "?example=Turbulent%20cooling%20plate")
    page.locator(".studio-navigation [data-view=physics]").click()
    assert page.get_by_label("Wall heat transfer", exact=True).is_checked()
    page.locator("#solve").click()
    page.locator(".studio-navigation [data-view=result][aria-pressed=true]").wait_for(timeout=30000)
    page.goto(url + "&example=Melting%20fuse%20film")
    page.locator(".studio-navigation [data-view=materials]").click()
    page.get_by_role("region", name="Material regions").get_by_role("button", name="Resistive film", exact=True).click()
    assert page.get_by_label("Thermal transition", exact=True).is_checked()
    page.locator(".bar .primary").click()
    page.locator(".studio-navigation [data-view=result][aria-pressed=true]").wait_for(timeout=60000)


def test_ac_wall_loading(*, page):
    """Solve peak-voltage heating under pressure, then inspect the complex and structural outputs."""
    page.goto(url + "&example=Perforated%20bridge")
    page.locator("[data-view=physics]").click()
    page.get_by_text("AC heating", exact=True).click()
    page.get_by_label("Frequency", exact=True).fill("1000000")
    page.get_by_text("Thermal expansion", exact=True).click()
    page.get_by_text("Face pressure", exact=True).click()
    assert page.get_by_label("Pressure", exact=True).input_value() == "1"
    page.locator(".bar .primary").click()
    page.locator("[data-view=result][aria-pressed=true]").wait_for(timeout=60000)
    select_plot_field(page, "Potential phase")
    select_plot_field(page, "Von Mises stress")
    page.get_by_role("button", name="Deformation", exact=True).click()


def test_study_saved_views(*, page):
    """A dashboard reads shared fields from disk without calling the solver again."""
    base = url.split("?")[0] + "?study=current-bottleneck"
    page.goto(base)
    builder = page.locator(".study-builder")
    builder.get_by_role("button", name="Edit study", exact=True).click()
    builder.get_by_label("Samples", exact=True).fill("3")
    builder.get_by_label("Samples", exact=True).blur()
    slots = builder.locator(".plot-slot")
    for slot, kind in [(slots.first, "Mesh"), (slots.last, "Solved field")]:
        if slot.get_by_title("Replace plot").count():
            slot.get_by_title("Replace plot").click()
        else:
            slot.get_by_role("button", name="Add plot").click()
        builder.locator(".plot-picker").get_by_text(kind, exact=True).click()
    slots.last.get_by_role("button", name="Preview fields").click()
    field = slots.last.get_by_label("Displayed field")
    field.wait_for(timeout=30000)
    chosen = field.locator("option").last.get_attribute("value") or field.locator("option").last.inner_text()
    field.select_option(index=field.locator("option").count()-1)
    assert builder.locator(".view-estimate").is_visible()
    builder.get_by_role("button", name="Open study", exact=True).click()
    assert not slots.get_by_label("Model view").count()
    sockets = []
    page.on("websocket", lambda socket: sockets.append(socket.url))
    builder.get_by_role("button", name="Start run").click()
    builder.get_by_text("Completed 3 samples", exact=True).wait_for(timeout=60000)
    assert len(sockets) == 3
    stored = page.evaluate("""() => new Promise(resolve => {
        const db = indexedDB.open('ofem-study-runs');
        db.onsuccess = () => {
            const req = db.result.transaction('views').objectStore('views').getAll();
            req.onsuccess = () => {
                resolve([req.result.filter(r=>r.mesh).length,req.result.filter(r=>r.geometry).length,
                         req.result.filter(r=>r.data?.profile.shared).length]);
                db.result.close();
            };
        };
    })""")
    assert stored == [1, 3, 2]
    sockets.clear()
    page.reload()
    page.evaluate("""() => {
        window.meshReads = 0;
        const get = IDBObjectStore.prototype.get;
        IDBObjectStore.prototype.get = function(key) {
            if (this.name === "views" && typeof key[1] === "string") window.meshReads++;
            return get.call(this, key);
        };
    }""")
    builder.get_by_role("button", name="Runs", exact=True).click()
    builder.locator(".study-runs-main").get_by_role("button", name="Analyze", exact=True).first.click()
    slots.last.locator(".study-legend").wait_for()
    slots.first.get_by_text("nodes ·", exact=False).wait_for()
    assert not slots.get_by_role("button", name="Compute missing field").count()
    slots.last.get_by_title("Panel settings").click()
    assert field.input_value() in chosen
    slots.last.get_by_label("Color scale").select_option("Viridis")
    for i in range(2):
        builder.get_by_role("button", name="Next sample").click()
        slots.last.locator(".study-legend").wait_for()
        assert field.input_value() in chosen
    builder.get_by_role("button", name="Play fields").click()
    builder.get_by_text("Sample 1 / 3").wait_for()
    builder.get_by_role("button", name="Pause playback").click()
    slots.last.locator(".study-legend").wait_for()
    assert page.evaluate("window.meshReads") == 1
    assert not sockets
    slots.last.get_by_label("Fixed range").check()
    with page.expect_download() as exported:
        slots.last.get_by_role("button", name="Save PNG").click()
    assert exported.value.path().read_bytes().startswith(b"\x89PNG")
    slots.last.get_by_role("button", name="Record playback").click()
    builder.get_by_text("Sample 2 / 3").wait_for()
    with page.expect_download() as video:
        slots.last.get_by_role("button", name="Stop and save").click()
    assert video.value.path().stat().st_size > 100
    assert not sockets


def test_device_gallery(*, page):
    """Favorite a device, solve from a list and inspect named ports."""
    page.goto(url.split("?")[0])
    page.get_by_role("group", name="Example collections").get_by_text("All examples").click()
    page.get_by_role("button", name="Favorite Three-port junction", exact=True).click()
    page.get_by_role("button", name="List view", exact=True).click()
    page.reload()
    page.get_by_role("button", name="Favorites · 1").click()
    cards = page.locator('.home-grid[data-list=true] .model')
    assert cards.count() == 1
    cards.click()
    page.locator(".studio-navigation [data-view=physics]").click()
    assert page.get_by_label("Launch face", exact=True).input_value() == "z_min"
    page.locator(".bar .primary").click()
    page.get_by_role("tab", name="Measure", exact=True).click(timeout=60000)
    page.get_by_role("button", name="Scattering matrix").click(timeout=60000)
    dialog = page.get_by_role("dialog")
    assert dialog.locator("td button").count() == 9
    assert "x_max" in dialog.inner_text()


@pytest.mark.parametrize("name,setting,quantity", [
    ("Turning microchannel", "Drive speed", "Pressure"),
    ("Lid-driven cavity", "LES constant", "Effective viscosity"),
    ("MEMS pressure switch", "Clearance", "Contact pressure"),
    ("Reinforced trim tab", "Traction", "Von Mises stress"),
])
def test_device_editor(*, page, name, setting, quantity):
    page.goto(url + "&example=" + name.replace(" ", "%20"))
    page.locator(".studio-navigation [data-view=physics]").click()
    page.get_by_label(setting, exact=True).wait_for()
    page.locator(".bar .primary").click()
    page.locator("[data-view=result][aria-pressed=true]").wait_for(timeout=60000)
    select_plot_field(page, quantity)
    page.locator(".scene-view canvas").first.wait_for()


def select_plot_field(page, quantity):
    """Choose a field by its name, independent of its displayed unit."""
    selector = page.locator(".plot-field select")
    option = selector.get_by_role("option", name=re.compile(r"^" + re.escape(quantity) + r"(?: · |$)"))
    selector.select_option(value=option.get_attribute("value"))


def open_model_tree(page):
    """Open the optional model tree from the active editor."""
    assert not page.locator(".studio-inspector .model-tree").count()
    page.get_by_label("Search model commands", exact=True).first.click()
    page.get_by_label("Search commands").fill("Model tree")
    page.keyboard.press("Enter")
    tree = page.locator(".model-tree").first
    tree.wait_for()
    return tree


@pytest.mark.parametrize("dimension", [2, 3])
def test_model_tree(*, page, dimension):
    """Organize model parts without reordering constructive solids."""
    page.goto(url.split("?")[0] + ("?volume&example=Thermal%20vias" if dimension == 3 else "?example=Current%20bottleneck"))
    tree = open_model_tree(page)
    parts = tree.locator(".tree-part")
    parts.first.get_by_role("button").first.click(button="right")
    page.once("dialog", lambda dialog: dialog.accept("Active area"))
    tree.get_by_text("Assign selection", exact=True).click()
    folder = tree.locator("summary", has_text="Active area")
    folder.wait_for()
    if parts.count() > 1:
        parts.nth(1).drag_to(folder)
        assert folder.locator("..").locator(".tree-part").count() == 2
        page.get_by_label("Undo", exact=True).first.click()
        assert folder.locator("..").locator(".tree-part").count() == 1
        page.get_by_label("Redo", exact=True).first.click()
        assert folder.locator("..").locator(".tree-part").count() == 2
    tree.get_by_text("Studies", exact=False).first.click()
    with page.expect_popup() as popup:
        tree.get_by_text("New study", exact=True).click()
    popup.value.get_by_label("Study name").wait_for()


def test_compare_plot_library(*, page):
    """Reuse a deformation plot between result comparisons and study design."""
    page.goto(url + "&example=Double%20diamond%20flexure")
    page.locator(".bar .primary").click()
    page.locator("[data-view=result][aria-pressed=true]").wait_for(timeout=60000)
    page.keyboard.press("Control+k")
    page.get_by_label("Search commands").fill("Model tree")
    page.keyboard.press("Enter")
    page.get_by_label("Compare models and fields").click()
    panel = page.locator(".compare-models")
    panel.get_by_label("Model B").select_option("0")
    panel.get_by_label("Comparison view").select_option("Field")
    panel.get_by_label("Field display").select_option("Deformation")
    panel.locator("canvas").nth(1).wait_for()
    page.once("dialog", lambda dialog: dialog.accept("Deflected solid"))
    panel.get_by_label("Plot library").select_option("save")
    panel.get_by_label("Field display").select_option("Surface")
    panel.get_by_label("Plot library").select_option(label="Deflected solid")
    assert panel.get_by_label("Field display").input_value() == "Deformation"
    panel.get_by_label("Comparison quantity").select_option("Difference")
    panel.locator("canvas").nth(1).wait_for()
    page.get_by_label("Close dialog").click()
    with page.expect_popup() as popup:
        page.get_by_role("button", name="Create study", exact=True).click()
    popup.value.locator(".plot-slot").first.get_by_title("Replace plot").click()
    popup.value.locator(".plot-picker").get_by_text("Solved field", exact=True).click()
    popup.value.get_by_label("Plot library").first.select_option(label="Deflected solid")
    assert popup.value.get_by_label("Field display").first.input_value() == "Deformation"


@pytest.mark.parametrize("dimension", [2, 3])
def test_tree_archive(*, page, tmp_path, dimension):
    """Reopen a project with a named selection and a pending redo."""
    base = url.split("?")[0]
    page.goto(base + ("?volume&example=Thermal%20vias" if dimension == 3 else "?example=Current%20bottleneck"))
    tree = open_model_tree(page)
    item = tree.locator(".tree-part").first.get_by_role("button").first
    for label, value in [("Assign selection", "Cladding"), ("Rename", "Test component")]:
        item.click(button="right")
        page.once("dialog", lambda dialog, value=value: dialog.accept(value))
        tree.get_by_text(label, exact=True).click()
    page.get_by_label("Undo", exact=True).first.click()
    with page.expect_download() as save:
        page.get_by_title("Save project" if dimension == 2 else "Save 3D project", exact=True).click()
    file = tmp_path / "history.ofem"
    save.value.save_as(file)
    payload = json.loads(gzip.decompress(file.read_bytes()))
    assert payload["model"]["items"][0]["folder"] == "Cladding"
    assert payload["state"]["history"]["future"][0]["items"][0]["name"] == "Test component"
    page.goto(base)
    page.locator("input[type=file]").first.set_input_files(file)
    page.get_by_label("Redo", exact=True).first.click()
    assert not tree.is_visible()
    open_model_tree(page).locator(".tree-part").get_by_text("Test component", exact=True).wait_for()


def test_step_device_physics(*, page, tmp_path):
    """Run a guided network and an extracted fluid solve on a real STEP solid."""
    pytest.importorskip("gmsh")
    from OptiFEM import CAD

    source = tmp_path / "guide.step"
    with CAD(unit=1e-3) as cad:
        cad.occ.addBox(0, 0, 0, .75, .4, .65)
        cad.export_step(path=source)
    page.goto(url + "&example=Blank%20volume")
    page.get_by_role("button", name="Assembly", exact=True).click()
    panel = page.get_by_role("region", name="STEP inspection")
    panel.get_by_label("STEP file", exact=True).set_input_files(source)
    panel.get_by_label("Solid 1 material", exact=True).select_option(label="Fused silica")
    panel.get_by_label("Target spacing", exact=True).fill("140")
    panel.get_by_role("button", name="Generate tetrahedra").click()
    panel.get_by_label("STEP physics").wait_for()
    panel.get_by_text("Advanced mesh export").click()
    for title, element in [("curved Tet10", "11"), ("swept Hex8", "5")]:
        with page.expect_download() as exported:
            panel.get_by_role("button", name="Download " + title).click()
        elements = exported.value.path().read_text().split("$Elements\n")[1].split("$EndElements")[0].splitlines()
        assert len(elements) == int(elements[0])+1
        assert all(row.split()[1] == element for row in elements[1:])
    panel.get_by_text("Sew a STEP copy").click()
    with page.expect_download() as sewn:
        panel.get_by_role("button", name="Download sewn copy").click()
    assert sewn.value.path().read_bytes().startswith(b"ISO-10303-21;")
    panel.get_by_label("STEP wavelength", exact=True).fill("1000")
    for i, port in enumerate(["2", "3"], 1):
        panel.get_by_label(f"STEP port {i}", exact=True).select_option(port)
    with page.expect_download() as save:
        panel.get_by_role("button", name="Save STEP study").click()
    saved = tmp_path / "device.ofstep"
    save.value.save_as(saved)
    panel.get_by_label("STEP file", exact=True).set_input_files(saved)
    panel.get_by_role("button", name="Generate tetrahedra").click()
    panel.get_by_label("STEP physics").wait_for()
    assert panel.get_by_label("STEP wavelength", exact=True).input_value() == "1000"
    assert panel.get_by_label("STEP port 1", exact=True).input_value() == "2"
    panel.get_by_role("button", name="Solve STEP ports").click()
    panel.get_by_text("Power and reciprocity · PASS").wait_for()
    panel.get_by_label("STEP physics").select_option("flow")
    panel.get_by_role("button", name="Solve STEP flow").click()
    panel.get_by_text("Flux imbalance (%)", exact=False).wait_for()
    panel.get_by_label("STEP physics").select_option("modes")
    panel.get_by_role("button", name="Solve STEP solid").click()
    panel.get_by_role("button", name="Play deformation").click()
    panel.get_by_role("button", name="Pause deformation").click()
    panel.get_by_role("button", name="Undeformed").click()
    assert panel.get_by_role("slider", name="Visual scale").input_value() == "0"


def test_mixer_pressure_constraint(*, page):
    """Infeasible candidates are expected in a constrained optimization."""
    page.goto(url.split("?")[0] + "?study=mixer-design")
    page.get_by_role("button", name="Start run").click()
    page.get_by_text("Completed 17 samples").first.wait_for(timeout=90000)
    best = page.locator(".best-design-values")
    assert "Pressure drop (Pa)" in best.inner_text()
    assert "≤ 1.7" in best.inner_text()
    assert "52 µm" in best.inner_text()
    best.get_by_role("button").click()
    page.get_by_text("Sample 11 / 17", exact=True).wait_for()
    assert page.get_by_text("Failed checks", exact=True).count() == 0


@pytest.mark.parametrize("dimension,name", [("2D","Two-stream mixer"),("2D","Eiffel Tower crosswind"),("3D","Thermal vias")])
def test_native_example_gallery(*, page, dimension, name):
    """Stored views use the same fields as the running editor and survive a personal save."""
    page.emulate_media(reduced_motion="reduce")
    page.goto(url.split("?")[0]+"?gallery="+dimension.lower())
    page.get_by_label("Search examples").fill(name)
    card=page.locator(".home-grid .model").filter(has_text=name).first
    images=page.get_by_role("group",name="Example preview")
    for mode in ("Geometry","Mesh","Solution"):
        images.get_by_role("button",name=mode,exact=True).click()
        picture=card.locator("img")
        picture.evaluate("img=>img.decode()")
        assert ("thumbnail" if mode=="Solution" else mode.lower())+".webp" in picture.get_attribute("src")
    field=picture.get_attribute("alt")
    card.click()
    page.locator("#solve" if dimension=="2D" else ".bar .primary").click()
    page.locator("[data-result-field]:visible").first.wait_for(timeout=60000)
    assert page.locator("[data-result-field]:visible").first.get_attribute("data-result-field")==field
    if name == "Thermal vias":
        assert page.get_by_role("button", name="Surface", exact=True).get_attribute("aria-pressed") == "true"
    page.get_by_role("button",name="Save as example",exact=True).click()
    form=page.locator(".personal-form")
    toggle = form.get_by_role("checkbox", name="Show colorbar in thumbnail")
    if dimension == "2D":
        assert not toggle.is_checked()
        preview = form.locator("img")
        original = preview.get_attribute("src")
        toggle.check()
        assert preview.get_attribute("src") != original
        toggle.uncheck()
        assert preview.get_attribute("src") == original
        assert page.locator("#canvas").get_attribute("data-thumbnail-colorbar") is None
    else:
        assert not toggle.count()
    form.get_by_label("Name",exact=True).fill("Saved "+dimension)
    assert "1 attached" in form.inner_text()
    form.get_by_role("button",name="Save to my examples").click()
    form.wait_for(state="hidden")
    other=page.context.new_page()
    other.goto(url.split("?")[0]+"?gallery="+dimension.lower())
    other.locator(".personal-gallery .model").filter(has_text="Saved "+dimension).click()
    other.locator("[data-result-field]:visible").first.wait_for()
    assert other.locator("[data-result-field]:visible").first.get_attribute("data-result-field")==field
    other.close()


@pytest.mark.parametrize("volume", [False, True])
def test_physics_plot_defaults(page, volume):
    """Keep authored views until the user asks for the physics setup."""
    page.goto(url + "&example=Turning%20microchannel" if volume else url.split("?")[0] + "?example=Twin%20heaters")
    page.locator(".bar .primary" if volume else "#solve").click()
    field = "Speed" if volume else "Temperature"
    page.locator(f'[data-result-field="{field}"]').first.wait_for(timeout=90000)
    if volume:
        assert page.get_by_role("button", name="Slice", exact=True).get_attribute("aria-pressed") == "true"
        select_plot_field(page, "Pressure")
    page.get_by_role("tab", name="Plot", exact=True).click()
    views = page.get_by_role("group", name="Field view", exact=True)
    expect(views.get_by_role("button")).to_have_count(8 if volume else 4)
    for name in (("Wavefield", "Deformation") if volume else ("3D paths", "Vectors")):
        choice = views.get_by_role("button", name=name, exact=True)
        expect(choice).to_be_disabled()
        assert choice.get_attribute("title")
    page.locator("#plot-settings .plot-colors > summary").click()
    palette = page.get_by_label("Palette" if volume else "Color map", exact=True)
    palette.select_option("Gray")
    page.get_by_role("button", name="Physics defaults", exact=True).click()
    assert palette.input_value() == ("Ocean" if volume else "Thermal")
    if volume:
        assert page.get_by_role("button", name="Streamlines", exact=True).get_attribute("aria-pressed") == "true"
        assert page.locator('[data-result-field="Speed"]').is_visible()


@pytest.mark.parametrize("volume", [False, True])
def test_field_tools(page, volume):
    """Measure a normalized solution and inspect the mesh on both editor canvases."""
    page.goto(url + "&example=Thermal%20vias" if volume else url.split("?")[0] + "?example=Directional%20coupler")
    page.locator(".bar .primary" if volume else "#solve").click()
    page.locator(".studio-navigation [data-view=result][aria-pressed=true]").wait_for(timeout=90000)
    viewport = page.locator(".v-center" if volume else ".stage")
    assert viewport.locator(".live-scale:visible").count() == 1
    assert not page.locator(".studio-inspector .live-scale, .flow-scale:visible").count()
    upper = viewport.get_by_role("slider", name="Upper color limit")
    upper.press("ArrowLeft")
    assert upper.input_value() != "1000"
    viewport.get_by_role("button", name="Auto range").click()
    assert upper.input_value() == "1000"
    toolbar = page.locator(".result-modes:visible")
    gallery = toolbar.locator(".view-choices")
    assert gallery.locator("button svg").count() >= 2
    field = page.locator(".plot-field:visible").first
    assert field.bounding_box()["y"] >= gallery.bounding_box()["y"] + gallery.bounding_box()["height"]
    if volume:
        projection = page.get_by_role("switch", name="Perspective projection")
        canvas = page.locator(".plots3 canvas").first
        initial = canvas.screenshot()
        assert projection.is_checked()
        projection.click()
        assert not projection.is_checked()
        assert canvas.screenshot() != initial
        projection.click()
        assert projection.is_checked()
        axes = page.locator(".orientation-axes")
        assert axes.is_visible()
    assert toolbar.locator("xpath=ancestor::div[contains(@class,'studio-inspector')]").count() == 1
    assert not page.locator(".stage .view-choices,.v-center .view-choices").count()
    assert page.get_by_role("tablist", name="Results tools").get_by_role("tab").all_inner_texts() == [
        "Plot", "Measure", "Compare", "Export"
    ]
    plot = page.get_by_role("tabpanel", name="Plot", exact=True)
    layers = plot.locator("#plot-settings :is(.plot-layers,.map-layers)")
    assert not layers.evaluate("el => el.open")
    layers.locator(":scope > summary").click()
    original_size = page.viewport_size
    for width in (1024, 1152, original_size["width"]):
        page.set_viewport_size({"width": width, "height": original_size["height"]})
        issues = plot.evaluate((Path(__file__).parents[1] / "frontend/tests/plotLayout.js").read_text())
        assert not issues, (width, issues)
    plot.evaluate("el => el.scrollTop = el.scrollHeight")
    assert plot.evaluate("el => el.scrollTop + el.clientHeight >= el.scrollHeight - 1")
    assert page.get_by_role("tab", name="Plot", exact=True).evaluate(
        "el => el.contains(document.elementFromPoint(el.getBoundingClientRect().left + 8, el.getBoundingClientRect().top + 8))"
    )
    plot.evaluate("el => el.scrollTop = 0")
    panel = page.locator("#plot-settings:visible")
    panel.get_by_label("Mesh opacity").fill("0.27")
    panel.get_by_label("Mesh edge color").fill("#33aabb")
    assert panel.get_by_label("Mesh opacity").input_value() == "0.27"
    panel.get_by_text("Reset mesh style").click()
    assert panel.get_by_label("Mesh opacity").input_value() == ("0.55" if volume else "0.6")
    page.keyboard.press("Escape")
    drawer = page.locator(".results-drawer:visible")
    page.get_by_role("tab", name="Measure", exact=True).click()
    page.get_by_role("button", name="Evaluate", exact=True).click()
    drawer.get_by_label("Field expression").fill("f1/max(f1)")
    drawer.get_by_label("Output unit").fill("1")
    drawer.get_by_text("Evaluate expression").click()
    with page.expect_download() as report:
        drawer.get_by_text("Export measurements").click()
    assert "Boundary integral" in report.value.path().read_text()
    if volume:
        drawer.get_by_role("combobox", name="Formula", exact=True).select_option("grad(f1)")
        assert drawer.get_by_label("Field expression").input_value() == "grad(f1)"
        drawer.get_by_label("Check dimensions").check()
        drawer.get_by_text("Evaluate expression").click()
        drawer.get_by_text("Boundary integral", exact=False).wait_for()
        assert "K/m" in drawer.inner_text()
    drawer.get_by_label("Measurement", exact=True).select_option("Line")
    drawer.get_by_text("Evaluate expression").click()
    drawer.get_by_text("Line integral", exact=False).wait_for()
    if not volume:
        page.get_by_role("button", name="Mode analysis").click()
        drawer.get_by_label("Comparison mode").select_option("0")
        assert "100%" in drawer.inner_text()
    page.get_by_role("button", name="Verification", exact=True).click()
    page.locator(".quality-summary > summary").click()
    page.get_by_text("Field coverage", exact=True).wait_for()


def test_selection_bindings(page):
    page.goto(url.split("?")[0] + "?example=Directional%20coupler")
    tree = open_model_tree(page)
    tree.get_by_text("Parametric selection", exact=True).click()
    editor = tree.locator(".selection-edit")
    editor.get_by_label("Selection name").fill("Pair")
    for box in editor.get_by_role("checkbox").all():
        box.check()
    editor.get_by_label("Link dimension").select_option("center0")
    editor.get_by_label("Expression").fill("700 nm * ($i - 0.5)")
    assert editor.locator("output").count() == 2
    editor.get_by_text("Apply selection").click()
    tree.get_by_text("Pair", exact=True).wait_for()


def test_sample_ranking(page):
    page.goto(url.split("?")[0] + "?study=current-bottleneck")
    builder = page.locator(".study-builder")
    builder.get_by_role("button", name="Edit study", exact=True).click()
    builder.get_by_label("Samples", exact=True).fill("3")
    builder.get_by_label("Samples", exact=True).blur()
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Start run").click()
    ranking = builder.get_by_text("Optimize recorded samples", exact=True)
    ranking.wait_for(timeout=90000)
    ranking.click()
    builder.get_by_label("Primary goal").select_option("Minimize")
    builder.get_by_label("Trade-off", exact=True).select_option(label="Joule power (W/m)")
    builder.locator(".rank-table button").first.click()
    with page.expect_download() as report:
        builder.get_by_text("Export all feasible designs", exact=True).click()
    assert len(json.loads(report.value.path().read_text())["ranking"]) == 3


def test_regional_exchange(page):
    """Changing the local field matrix preserves the global coefficient."""
    page.goto(url.split("?")[0] + "?example=Directional%20coupler")
    page.locator(".studio-navigation [data-view=physics]").click()
    card = page.locator(".custom-equations")
    assert not card.evaluate("el=>el.open")
    card.locator("summary").click()
    card.get_by_role("button", name="Create equations").click()
    pane = page.get_by_role("dialog")
    pane.get_by_label("Physics template").select_option("transfer")
    pane.get_by_text("Replace draft").click()
    pane.get_by_text("Linear coupling matrix").click()
    pane.get_by_role("button", name="Edit v input to u").click()
    material = pane.get_by_role("combobox", name="Material", exact=True)
    material.select_option("1")
    link = pane.get_by_label("Linear coefficient · v → u")
    link.fill("-450")
    material.select_option("")
    assert link.input_value() == "-1000"
    material.select_option("1")
    assert link.input_value() == "-450"
    pane.get_by_text("Inherit default connections").click()
    assert link.input_value() == "-1000"


def test_study_topology_yaml(*, page):
    """Round trip an editable topology study without changing its forward model."""
    import yaml

    base = url.split("?")[0]
    page.goto(base + "?volume&example=Lightweight%20bracket")
    page.locator(".bar .primary").filter(has_text="Solve").click()
    page.locator(".studio-navigation [data-view=result][aria-pressed=true]").wait_for()
    assert page.locator("[data-result-field]:visible").first.get_attribute("data-result-field") == "Displacement"
    with page.expect_popup() as popup:
        page.get_by_role("button", name="Create study", exact=True).click()
    designer = popup.value
    builder = designer.locator(".study-builder")
    builder.get_by_role("combobox", name="Study type", exact=True).select_option("Topology optimization")
    builder.get_by_label("Design steps", exact=True).fill("2")
    builder.get_by_label("Design steps", exact=True).press("Tab")
    with designer.expect_download() as save:
        builder.get_by_role("button", name="Download YAML").click()
    text = save.value.path().read_bytes()
    plan = yaml.safe_load(text)
    assert plan["topology"]["fill"] == 40 and "topology" not in plan["source"]
    assert plan["axes"][0]["count"] == 3
    designer.close()
    page.goto(base + "?gallery=studies")
    upload = page.get_by_label("Import study file")
    upload.set_input_files({"name":"bad.yml","mimeType":"application/yaml","buffer":b"version: 1\nversion: 2"})
    page.get_by_text("Invalid study YAML.", exact=False).wait_for()
    upload.set_input_files({"name":"bracket.yaml","mimeType":"application/yaml","buffer":text})
    builder = page.locator(".study-builder")
    builder.get_by_role("button", name="Start run").click()
    builder.locator(".study-run-status").filter(has_text="Completed 3 samples").wait_for(timeout=45000)


@pytest.mark.parametrize("volume", [False, True])
def test_sidebar_cards(page, volume):
    """Keep switches below the selected fields and above the changing equations."""
    page.goto(url + "&example=Self-heating%20microbridge" if volume else url.split("?")[0] + "?example=Current%20bottleneck")
    sidebar = page.locator(".inspector-scroll:visible")
    for view, title in (("design", "Solids" if volume else "Regions"), ("materials", "Material regions"),
                        ("physics", "Active physics")):
        page.locator(f".studio-navigation [data-view={view}]").click()
        if view == "materials":
            expect(sidebar.get_by_role("region", name=title)).to_be_visible()
            continue
        first = sidebar.locator(".inspector-card").first
        assert title in first.locator("summary").first.inner_text()
        first.locator("summary").first.click()
        assert not first.evaluate("el => el.open")
        first.locator("summary").first.click()
    graph = sidebar.locator("details.inspector-card:has(.active-fields) + details.transfer-map")
    assert "Coupling map" in graph.locator("summary").inner_text()
    assert not sidebar.locator(".active-fields input").count()
    for width in (1024, 1366):
        page.set_viewport_size({"width":width, "height":820})
        assert graph.evaluate("el=>el.scrollWidth <= el.clientWidth + 1")
    if volume:
        heating = graph.get_by_role("button", name="Current to Heat")
        assert heating.is_enabled()
        heating.click()
        expect(heating).to_have_attribute("aria-pressed", "false")
        heating.click()
        expect(heating).to_have_attribute("aria-pressed", "true")
    feedback = graph.get_by_role("button", name="Heat to Current")
    before = feedback.get_attribute("aria-pressed")
    top = feedback.bounding_box()["y"]
    height = first.bounding_box()["height"]
    feedback.click()
    assert first.bounding_box()["height"] == height
    assert feedback.bounding_box()["y"] == top
    assert feedback.get_attribute("aria-pressed") != before
    equations = sidebar.locator(".transfer-map ~ .model-equations")
    if not equations.evaluate("el => el.open"):
        equations.locator("summary").first.click()
    assert ("ρ(T)" in equations.inner_text()) == (before == "false")
    assert sidebar.get_by_label("Resistivity slope α", exact=True).is_visible() == (before == "false")
    feedback.click()
    sidebar.get_by_role("button", name="Boundaries", exact=True).click()
    assert not graph.count()


@pytest.mark.parametrize("width", [1024, 1366])
def test_optical_coupling_layout(page, width):
    """The clicked transfer stays put as new fields and settings appear below it."""
    page.set_viewport_size({"width": width, "height": 900})
    page.goto(url + "&example=Mie%20sphere")
    page.locator(".studio-navigation [data-view=physics]").click()
    sidebar = page.locator("#volume-panel")
    fields = sidebar.locator(".selected-fields")
    graph = sidebar.locator(".transfer-map")
    equations = sidebar.locator(".transfer-map ~ .model-equations")
    fields.scroll_into_view_if_needed()
    graph.evaluate("el => el.scrollIntoView({block:'center',behavior:'instant'})")
    initial = fields.bounding_box()
    assert "Free-space scattering" in fields.inner_text()
    assert not sidebar.get_by_label("Irradiance", exact=True).count()
    for name, term, setting in [
        ("Optics to Heat", "Heat transfer", "Irradiance"),
        ("Heat to Optics", "Index shift", "dn/dT"),
        ("Heat to Elasticity", "Thermal expansion", "Index / strain"),
    ]:
        switch = graph.get_by_role("button", name=name)
        position = switch.bounding_box()
        switch.click()
        assert switch.get_attribute("aria-pressed") == "true"
        assert switch.bounding_box() == position
        assert fields.bounding_box() == initial
        assert term in equations.text_content()
        assert sidebar.get_by_label(setting, exact=True).is_visible()
    graph.get_by_role("button", name="Optics to Heat").click()
    assert fields.bounding_box() == initial
    assert graph.locator(".transfer-route").count() == 1
    assert "Heat transfer" not in equations.text_content()
    assert not sidebar.get_by_label("Index / strain", exact=True).count()


def test_scientific_workflow(page, tmp_path):
    """Edit a transfer, solve, compare a reference and replay without Studio."""
    page.goto(url.split("?")[0] + "?example=Current%20bottleneck")
    page.locator(".studio-navigation [data-view=physics]").click()
    transfer = page.locator(".transfer-map button").filter(has_text="Joule")
    transfer.click()
    assert transfer.get_attribute("aria-pressed") == "false"
    transfer.click()
    assert transfer.get_attribute("aria-pressed") == "true"
    page.locator("#solve").click()
    page.locator(".studio-navigation [data-view=result][aria-pressed=true]").wait_for(timeout=60000)
    drawer = page.locator(".results-drawer:visible")
    page.get_by_role("tab", name="Measure", exact=True).click()
    page.get_by_role("button", name="Evaluate", exact=True).click()
    drawer.get_by_label("Check dimensions").check()
    drawer.get_by_label("Field expression").fill("f1/max(f1)")
    drawer.get_by_text("Evaluate expression").click()
    drawer.get_by_text("Export measurements").wait_for()
    drawer.get_by_text("Measurement library", exact=False).click()
    drawer.get_by_label("Measurement name").fill("Normalized")
    drawer.get_by_text("Save measurement", exact=True).click()
    drawer.get_by_label("Field expression").fill("f1+f2")
    drawer.get_by_text("Evaluate expression").click()
    drawer.get_by_text("Cannot add", exact=False).wait_for()
    drawer.get_by_role("button", name="Normalized", exact=True).click()
    assert drawer.get_by_label("Field expression").input_value() == "f1/max(f1)"
    page.get_by_role("button", name="Verification", exact=True).click()
    page.locator(".verify-details").get_by_text("Reference and solver data", exact=True).first.click()
    evidence = page.locator(".run-evidence")
    evidence.get_by_text("Compare with a reference").click()
    evidence.get_by_label("Observable", exact=True).select_option(label="Joule power (W/m)")
    evidence.get_by_label("Reference value").fill("0")
    evidence.get_by_label("Absolute tolerance").fill("0")
    evidence.get_by_text("Outside tolerance", exact=False).wait_for()
    with page.expect_download() as exported:
        evidence.get_by_text("Save reference check").click()
    power = json.loads(exported.value.path().read_text())["comparison"]["measured"]
    evidence.get_by_text("Performance ·", exact=False).click()
    assert evidence.locator("meter").count() == 5
    page.get_by_label("Close verification").click()
    page.get_by_role("button", name="Publish", exact=True).click()
    with page.expect_download() as native:
        page.get_by_text("Native OptiFEM Python").click()
    output = subprocess.check_output([sys.executable, native.value.path()], cwd=tmp_path, text=True)
    assert float(output.split("Joule power (W/m) ")[1].splitlines()[0]) == pytest.approx(power, rel=1e-8)


def test_python_mesh_evidence(page, tmp_path):
    """Import three ordered resolutions and evaluate the same two-change rule as Studio."""
    from optifem_studio.automation import read_table

    page.goto(url.split("?")[0] + "?study=current-bottleneck")
    builder = page.locator(".study-builder")
    builder.get_by_role("button", name="Edit study", exact=True).click()
    builder.get_by_label("Samples", exact=True).fill("2")
    builder.get_by_label("Samples", exact=True).blur()
    builder.get_by_text("Verification ·", exact=False).click()
    builder.get_by_label("Mesh check per sample").check()
    builder.get_by_label("Evidence", exact=True).select_option("two")
    builder.get_by_text("Require numerical checks").click()
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Python", exact=True).click()
    with page.expect_download() as exported:
        builder.get_by_text("Download study.py", exact=True).click()
    subprocess.run([sys.executable, exported.value.path()], cwd=tmp_path, check=True, timeout=90)
    path = tmp_path / "run/results.json"
    table = read_table(path)
    assert len(table["rows"]) == 6
    builder.get_by_label("Import Python results").set_input_files(path)
    builder.get_by_text("Completed 2 samples", exact=True).wait_for()
    builder.get_by_role("button", name="Report", exact=True).click()
    with page.expect_download() as result:
        builder.get_by_role("dialog", name="Study report").get_by_role("button", name="JSON", exact=True).click()
    report = json.loads(result.value.path().read_text())
    for i, row in enumerate(report["rows"]):
        metrics = row["metrics"]
        values = [r["metrics"][report["plan"]["metric"]] for r in table["rows"][3*i:3*i+3]]
        changes = [abs(100 * (b-a)/a) for a, b in zip(values, values[1:])]
        assert metrics["Mesh change 2 (%)"] == pytest.approx(changes[1])
        assert metrics["Mesh check"] == int(max(changes) <= 1)
        assert metrics["Limits passed"] == int(metrics["Numerical checks"] == 1)


def test_field_graph_exchange(*, page):
    """Connect thermal fields, edit a balanced pair and solve using the block graph."""
    page.goto(url.split("?")[0] + "?example=Two-stage%20signal%20spread")
    page.locator(".studio-navigation [data-view=physics]").click()
    page.get_by_role("button", name="Edit equations").click()
    pane = page.get_by_role("dialog")
    pane.get_by_label("Physics template").select_option("coolant")
    pane.get_by_text("Replace draft", exact=True).click()
    pane.get_by_role("button", name="Output Coolant").click()
    pane.get_by_role("button", name="Equation Solid").click()
    pane.get_by_text("Balanced heat exchange", exact=True).click()
    pane.get_by_role("button", name="Add exchange").click()
    for edge in ("Solid to Coolant", "Coolant to Solid"):
        assert "-2000000000000" in pane.get_by_role("button", name="Connect " + edge).inner_text()
    pane.get_by_label("Coupled solver").select_option("anderson")
    pane.get_by_text("Apply equations", exact=True).click()
    page.locator("#solve").click()
    page.locator(".studio-navigation [data-view=result][aria-pressed=true]").wait_for(timeout=30000)


def test_inverter_evidence(*, page):
    """The evidence panel should export the worker environment and the signed thermal budget."""
    page.goto(url + "&example=SiC%20traction%20inverter%20module")
    page.locator(".bar .primary").click()
    page.locator("[data-view=result][aria-pressed=true]").wait_for(timeout=30000)
    page.get_by_role("button", name="Verification", exact=True).click()
    page.locator(".verify-details").get_by_text("Reference and solver data", exact=True).first.click()
    evidence = page.locator(".run-evidence")
    evidence.get_by_text("Heat balance · step", exact=False).click()
    evidence.get_by_text("Storage rate", exact=True).wait_for()
    evidence.get_by_text("Simulation environment ·", exact=False).click()
    evidence.get_by_text("Matches the current server.", exact=True).wait_for()
    with page.expect_download() as exported:
        evidence.get_by_text("Save environment", exact=True).click()
    record = json.loads(exported.value.path().read_text())
    assert record["schema"] == "optifem-runtime/1"
    assert record == page.request.get(url.split("?")[0]+"api/runtime").json()


def test_optional_camera(page):
    """Adding a view must retain the solved primary canvas and keep its controls usable."""
    page.goto(url + "&example=Thermal%20vias")
    primary = page.locator(".model-views .cad canvas")
    primary.wait_for()
    assert primary.count() == 1
    original = primary.element_handle()
    page.get_by_role("button", name="Camera and annotations").click()
    page.get_by_text("Save view…", exact=True).wait_for(timeout=4000)
    page.get_by_text("Angle", exact=True).click()
    box = primary.bounding_box()
    # Empty space between via cylinders does not count as a picked point.
    for dx, dy in [(-18, 0), (0, 0), (0, 18), (-48, 0), (18, 0), (0, -18), (30, 8), (-25, 10)]:
        primary.click(position={"x": box["width"] / 2 + dx, "y": box["height"] / 2 + dy})
        if page.locator(".studio-view-pin").count() == 3:
            break
    assert "∠ABC" in page.locator(".studio-view-pin").last.inner_text()
    page.locator(".viewport-tools").get_by_role("button", name="Export", exact=True).click()
    with page.expect_download() as coordinates:
        page.get_by_text("Export probe coordinates", exact=True).click()
    rows = coordinates.value.path().read_text().splitlines()
    assert len(rows) == 4 and "µm" in rows[-1]
    page.locator(".studio-view-pin").last.click()
    assert page.locator(".studio-view-pin[aria-pressed=true]").count() == 3
    page.keyboard.press("Backspace")
    assert not page.locator(".studio-view-pin").count()
    page.get_by_role("button", name="Add 3D view").click()
    primary.nth(1).wait_for()
    page.get_by_role("button", name="Link cameras").click()
    page.get_by_role("button", name="Link cameras").click()
    page.get_by_role("button", name="Close second view").click()
    assert primary.evaluate("(node, first) => node === first", original)
    page.locator(".bar .primary").click()
    panels = page.locator(".plots3 .scene-view canvas")
    panels.first.wait_for(timeout=45000)
    assert panels.count() == 1
    page.get_by_text("Field calculator", exact=True).click()
    page.get_by_text("Show derived field", exact=True).click()
    page.get_by_text("Restore original field", exact=True).click()
    main = panels.first.element_handle()
    page.get_by_role("button", name="Add 3D view").click()
    assert not page.get_by_role("button", name="Views and layers").count()
    page.get_by_role("tab", name="Plot", exact=True).click()
    menu = page.locator("#plot-settings")
    assert not menu.get_by_label("Manual limits").count()
    page.locator("#plot-settings .plot-layers > summary").click(timeout=60000)
    menu.get_by_label("Mesh overlay", exact=True).check()
    menu.get_by_label("Mesh opacity").fill("0.3")
    panels.nth(1).wait_for()
    rendered = """() => {
        const canvas = document.querySelector(".secondary-scene canvas");
        const gl = canvas?.getContext("webgl2");
        if (!gl || gl.isContextLost()) return false;
        const pixels = new Uint8Array(4 * 16 * 16);
        gl.readPixels(Math.floor(canvas.width/2), Math.floor(canvas.height/2), 16, 16, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        return pixels.some(value => value > 0);
    }"""
    page.wait_for_function(rendered)
    divider = page.get_by_role("separator", name="Resize views")
    divider.press("ArrowRight")
    assert divider.get_attribute("aria-valuenow") == "60"
    page.get_by_role("button", name="Second camera x").click()
    link = page.get_by_role("button", name="Link cameras")
    link.click()
    assert link.get_attribute("aria-pressed") == "true"
    assert panels.count() == 2
    page.wait_for_function(rendered)
    link.click()
    page.wait_for_function(rendered)
    page.once("dialog", lambda dialog: dialog.accept("Thermal split"))
    page.keyboard.press("Shift+v")
    page.get_by_text("Save view…", exact=True).click()
    page.get_by_role("button", name="Close second view").click()
    assert panels.count() == 1
    assert panels.first.evaluate("(node, first) => node === first", main)
    page.keyboard.press("Shift+v")
    page.get_by_text("Saved views (1)").click()
    page.get_by_role("button", name="Thermal split", exact=True).click()
    page.wait_for_function(rendered)
    assert divider.get_attribute("aria-valuenow") == "60"
    page.set_viewport_size({"width":1024, "height":844})
    assert panels.first.bounding_box()["x"] < panels.nth(1).bounding_box()["x"]
    assert panels.first.bounding_box()["y"] == panels.nth(1).bounding_box()["y"]
    page.get_by_role("button", name="Close second view").click()
    assert panels.count() == 1



def test_plot_cursors(page):
    """Measure original profile samples and export the plot at a different zoom."""
    page.goto(url.split("?")[0] + "examples")
    page.get_by_role("button", name="Solve", exact=True).click()
    plot = page.locator(".profile-plot .scientific-plot")
    chart = plot.locator("svg")
    chart.wait_for(timeout=45000)
    expect(plot.get_by_text("Figure editor", exact=True)).not_to_be_visible()
    chart.press("ArrowRight")
    chart.press("Enter")
    chart.press("ArrowRight")
    chart.press("Enter")
    assert "Δx" in plot.inner_text()
    plot.get_by_text("Keep point", exact=True).click()
    plot.get_by_label("Point 1 name").fill("Peak")
    assert chart.get_by_text("Peak", exact=True).count() == 1
    plot.get_by_role("button", name="Linear fit", exact=True).click()
    assert "Slope" in plot.inner_text()
    with page.expect_download() as selected:
        plot.get_by_text("A–B CSV", exact=True).click()
    rows = selected.value.path().read_text().splitlines()
    assert len(rows) == 3 and "Residual" in rows[0]
    assert abs(float(rows[-1].split(",")[-1])) < 1e-10
    plot.get_by_label("Expand plot", exact=True).click()
    plot.get_by_label("Exit full plot", exact=True).click()
    plot.get_by_role("button", name="Plot axes and appearance").click()
    options = plot.get_by_role("dialog")
    options.get_by_label("Line width").select_option("3")
    options.get_by_label("Export background").select_option("White")
    options.get_by_label("PNG scale").select_option("2")
    options.get_by_text("Apply settings").click()
    assert chart.locator('path[stroke-width="3"]').count()
    before = chart.locator("text").all_text_contents()
    bounds = chart.bounding_box()
    page.keyboard.down("Shift")
    page.mouse.move(bounds["x"] + 85, bounds["y"] + 26)
    page.mouse.down()
    page.mouse.move(bounds["x"] + bounds["width"] * .75, bounds["y"] + bounds["height"] * .6, steps=4)
    page.mouse.up()
    page.keyboard.up("Shift")
    assert chart.locator("text").all_text_contents() != before
    plot.get_by_text("Fit", exact=True).click()
    plot.get_by_role("button", name="Measure", exact=True).click()
    assert "Peak" in plot.inner_text() and "Area" in plot.inner_text()
    expect(plot.get_by_label("Zoom plot in")).not_to_be_visible()
    plot.get_by_label("More plot tools").click()
    plot.get_by_label("Zoom plot in").click()
    for extension in ("CSV", "SVG", "PNG"):
        with page.expect_download() as exported:
            plot.get_by_role("button", name=extension, exact=True).click()
        file = exported.value.path()
        assert file.stat().st_size > 100
        if extension == "CSV":
            assert "Reflection" in file.read_text()
        if extension == "SVG":
            assert "Transmission" in file.read_text()
    plot.get_by_text("Clear cursors").click()
    assert "Δx" not in plot.inner_text()


def test_plot_workspace(page):
    page.goto(url.split("?")[0] + "examples")
    page.get_by_role("button", name="Solve", exact=True).click()
    page.locator(".profile-plot").get_by_label("Explore plots").click(timeout=45000)
    work = page.get_by_role("dialog", name="Plot workspace")
    preview = work.get_by_label("Publication preview")
    work.get_by_label("Mark peak, width and area").check()
    expect(preview).to_contain_text("Peak X")
    work.get_by_text("+ Panel", exact=True).click()
    work.get_by_label("Layout", exact=True).select_option("2")
    work.get_by_label("Chart type").select_option("Nyquist")
    expect(preview).to_contain_text("Imaginary")
    preview.locator("rect[data-interactive]").first.hover()
    expect(preview.locator("g[data-interactive]")).to_have_count(2)
    expect(work.get_by_text("Templates", exact=True)).to_have_count(0)
    expect(work.get_by_text("Save template", exact=True)).to_have_count(0)
    work.get_by_text("Figure style", exact=True).click()
    work.get_by_label("Typeface").select_option("Georgia")
    expect(preview).to_have_attribute("font-family", "Georgia")
    for extension, signature in [("SVG", b"<svg"), ("PDF", b"%PDF-"), ("PNG", b"\x89PNG")]:
        with page.expect_download() as exported:
            work.get_by_role("button", name=extension, exact=True).click()
        content = exported.value.path().read_bytes()
        assert content.startswith(signature)
        if extension == "SVG":
            assert b"Nyquist" in content and b"data-interactive" not in content
    work.get_by_label("Close plot workspace").click()
    expect(work).not_to_be_visible()


def test_nested_cable_caps(page):
    """The visible conductor, screen and jacket each own their end-face picks."""
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 1360, "height": 840})
    page.goto(url + "&example=Three-core%20buried%20cable")
    page.get_by_role("button", name="Look along z", exact=True).first.click()
    canvas = page.locator(".cad canvas").first
    canvas.wait_for()
    for x, name in [(591, "Anode"), (636, "Screen 0"), (685, "Jacket")]:
        page.mouse.move(x, 349)
        page.locator(".cad-hint").filter(has_text=name).wait_for()


def test_saved_node_pages(page, tmp_path, monkeypatch):
    """Load bounded HDF5 windows, change scalar fields and inspect the last partial page."""
    import numpy as np
    import OptiFEM
    import socket
    import threading
    import uvicorn
    from optifem_studio.studio import create_app

    pytest.importorskip("h5py")
    path = tmp_path / "nodes.h5"
    points = np.indices((41, 41, 41)).reshape(3, -1).T * 1e-6
    with OptiFEM.ResultStore(path, create=True) as store:
        store.mesh(points, [[0, 1, 41, 1681]])
        store.put("potential", points[:, 0] * 1e6, unit="V", location="node")
        store.put("temperature", 300 + points[:, 1] * 1e6, unit="K", location="node")
    monkeypatch.setenv("OPTIFEM_RESULT_FILE", str(path))
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        endpoint = f"http://127.0.0.1:{listener.getsockname()[1]}/?result"
        server = uvicorn.Server(uvicorn.Config(create_app(), log_level="error"))
        thread = threading.Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True)
        thread.start()
        try:
            for _ in range(100):
                if server.started:
                    break
                time.sleep(0.05)
            assert server.started
            page.goto(endpoint)
            page.get_by_text("Displayed range", exact=False).wait_for(timeout=30000)
            status = page.get_by_role("status")
            assert "stride 9" in status.inner_text()
            assert "40.00 V" in page.locator("footer").inner_text()
            page.get_by_label("Node sampling").select_option("0")
            status.filter(has_text="Nodes 1–").wait_for(timeout=30000)
            page.get_by_role("button", name="Next").click()
            status.filter(has_text="Nodes 65.537–").wait_for(timeout=30000)
            assert page.get_by_role("button", name="Next").is_disabled()
            page.get_by_label("Nodal field").select_option("temperature")
            page.get_by_text("340.0 K", exact=False).wait_for()
        finally:
            server.should_exit = True
            thread.join(timeout=10)


def test_wavefield_interpolation(page):
    """Check both projection channels using known tetrahedral weights."""
    page.goto(url)
    for gpu in (False, True):
        sample = page.evaluate("""gpu=>new Promise((resolve,reject)=>{
          const worker=new Worker("/assets/fieldWorker.js");
          worker.onerror=event=>reject(Error(event.message));
          const points=[[-.5,-.5,-.5],[.5,-.5,-.5],[-.5,.5,-.5],[-.5,-.5,.5]];
          const fields=[new Float32Array([1,2,3,4]),new Float32Array([-1,2,-3,4])];
          const request={gpu,dimensions:[5,5,5],size:[1,1,1],fields};
          const results=[];
          worker.onmessage=({data})=>{
            results.push([data.backend,data.reused,data.output.map(a=>[a[0],a[4],a[31],a[124]])]);
            if(data.id===1) worker.postMessage({...request,id:2,fields:[fields[1]]});
            else if(data.id===2) worker.postMessage({...request,id:3,dimensions:[6,5,5]});
            else {worker.terminate();resolve(results);}
          };
          worker.postMessage({...request,id:1,mesh:{points,cells:[[0,1,2,3]]}});
        })""", gpu)
        assert sample[0] == ["wasm", False, [[1, 2, 2.5, 0], [-1, 2, 0.5, 0]]]
        assert sample[1] == ["wasm", True, [[-1, 2, 0.5, 0]]]
        assert sample[2][:2] == ["wasm", False]


def test_feedthrough_mesh(page):
    """Poor tetrahedra must not make every meshed part transparent."""
    page.goto(url + "&example=Ceramic%20feedthrough")
    page.get_by_role("button", name="Mesh", exact=True).first.click()
    page.locator(".mesh-stats").first.wait_for(state="attached", timeout=60000)
    toolbar = page.get_by_role("group", name="Mesh view", exact=True)
    solids = toolbar.get_by_role("button", name="Solids", exact=True)
    assert solids.get_attribute("aria-pressed") == "true"
    canvas = page.get_by_label("3D field", exact=True)
    # Count transitions from ceramic to a dark edge inside the assembly.
    edges = canvas.evaluate("""node => {
        const {width:w, height:h} = node;
        const copy = document.createElement('canvas');
        copy.width=w; copy.height=h;
        const ctx=copy.getContext('2d');
        ctx.drawImage(node,0,0);
        const pixels=ctx.getImageData(0,0,w,h).data;
        let count=0;
        for(let i=0;i<pixels.length-8;i+=4){
          if(pixels[i+1]>145 && pixels[i+1]>pixels[i]*1.6 && pixels[i+9]<85 && pixels[i+11]>245) count++;
        }
        return count;
    }""")
    assert edges > 500
    toolbar.get_by_role("button", name="Full mesh", exact=True).click()
    reveal = page.get_by_role("button", name="Reveal poor cells")
    reveal.click()
    assert reveal.get_attribute("aria-pressed") == "true"
    page.get_by_role("button", name="Worst cell").click()
    assert toolbar.get_by_role("button", name="Section", exact=True).get_attribute("aria-pressed") == "true"
    assert page.get_by_label("Plane position").is_visible()
    solids.click()
    assert solids.get_attribute("aria-pressed") == "true"


def test_motor_outlines(page):
    """Keep the magnetic assembly legible even with identical generic materials."""
    page.goto(url.split("?")[0] + "?example=Wound%20rotor%20motor")
    toggle = page.get_by_role("button", name="Toggle part outlines")
    assert toggle.get_attribute("aria-pressed") == "true"
    canvas = page.locator("#canvas")
    assert canvas.evaluate("""node=>{
      const data=node.getContext("2d").getImageData(0,0,node.width,node.height).data;
      const colors=new Map();
      for(let i=0;i<data.length;i+=4){
        const rgb=data[i]*65536+data[i+1]*256+data[i+2];
        colors.set(rgb,(colors.get(rgb)??0)+1);
      }
      return [0x527ca6,0xc4deed,0x689eca,0x8292a8,0xffae58,0xdf8049].every(c=>colors.get(c)>50);
    }""")
    before = canvas.evaluate("node=>node.toDataURL()")
    toggle.click()
    assert canvas.evaluate("node=>node.toDataURL()") != before


def test_optical_volume(page):
    """Check spatial contrast, phase animation, signed power and linked measurements."""
    page.goto(url + "&example=Photonic%20crystal%20channel")
    page.locator(".bar .primary").click()
    scene = page.get_by_label("3D wavefield")
    scene.wait_for(timeout=60000)
    controls = page.locator(".wave-controls")
    quantity = page.locator("[data-wave-quantity]")
    assert quantity.get_attribute("data-wave-quantity") == "Propagation"
    choose_wavefield(page, "Intensity")
    # The channel has orange hotspots separated by dark nodes. A uniform
    # front-face sample or an invalid ray exit would lose this contrast.
    page.wait_for_function("""() => {
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.drawImage(document.querySelector('.wave-plot canvas'),0,0,180,120);
      const pixels=ctx.getImageData(0,0,180,120).data;
      let gold=0, dark=0;
      for(let i=0;i<pixels.length;i+=4){
        if(pixels[i]>95 && pixels[i+1]>60 && pixels[i]>pixels[i+2]+40) gold++;
        if(pixels[i]<40 && pixels[i+1]<40) dark++;
      }
      return gold>20 && dark>100;
    }""")
    before = scene.screenshot()
    choose_wavefield(page, "Phase")
    assert "+π" in page.locator(".wave-key").inner_text()
    assert before != scene.screenshot()
    choose_wavefield(page, "Propagation")
    controls.get_by_label("Cycle angle").fill("0")
    first = scene.screenshot()
    controls.get_by_label("Cycle angle").fill("180")
    assert first != scene.screenshot()
    controls.get_by_role("button", name="Play cycle").click()
    page.wait_for_function("""() => document.querySelector('[aria-label="Cycle angle"]').value !== '180'""")
    controls.get_by_role("button", name="Pause cycle").click()
    choose_wavefield(page, "Intensity")
    controls.get_by_text("Volume & scale", exact=True).click()
    controls.get_by_label("Scale", exact=True).select_option("40")
    assert "−40 dB" in page.locator(".wave-key").inner_text()
    tools = page.locator(".wave-tools")
    for option in ("Section normal", "Section position", "Cut volume", "Polarization ellipses",
                   "Linked intensity profile", "Geometry opacity", "Mid opacity", "Nested isosurfaces"):
        assert not controls.get_by_label(option, exact=True).count()
    tools.get_by_role("button", name="Inspect", exact=True).click()
    tools.get_by_label("Cutaway").check()
    tools.get_by_role("button", name="Layers", exact=True).click()
    tools.get_by_label("Polarization ellipses").check()
    tools.get_by_role("button", name="Profile", exact=True).click()
    profile = page.locator(".optical-profile")
    profile.locator(".scientific-plot").wait_for()
    expect(profile.get_by_text("Figure editor", exact=True)).not_to_be_visible()
    profile.get_by_text("Measurements and probe details").click()
    assert "Flux +y" in profile.inner_text()
    profile.get_by_label("Profile sampling").select_option("512")
    assert "513 samples" in profile.inner_text()
    page.get_by_role("button", name="Collapse profile").click()
    expect(profile.locator(".scientific-plot")).not_to_be_visible()
    page.get_by_role("button", name="Expand profile").click()
    expect(profile.get_by_label("Profile sampling")).to_have_value("512")
    profile.get_by_label("Profile sampling").select_option("0")
    tools.get_by_role("button", name="Opacity", exact=True).click()
    tools.get_by_role("button", name="Core", exact=True).click()
    assert tools.get_by_label("Mid opacity").input_value() == "3"
    controls.get_by_label("Field colors").select_option("Ocean")
    controls.get_by_label("Render quality").select_option("Interactive")
    tools.get_by_role("button", name="Inspect", exact=True).click()
    tools.get_by_label("Move section").fill("65")
    assert tools.get_by_label("Move section").input_value() == "65"
    tools.get_by_label("Move section").fill("50")
    tools.get_by_role("button", name="Z", exact=True).click()
    profile.get_by_text("Measurements and probe details").click()
    assert "Flux +z" in profile.inner_text()
    assert "E overlap" in profile.inner_text()


def test_metal_propagation(page):
    """The metal gallery opens with a fixed, signed scattered-field scale."""
    # Headless software WebGL can take several seconds to finish a Scientific
    # volume frame, especially when restoring full resolution on pause.
    page.set_default_timeout(30000)
    page.goto(url + "&example=Plasmonic%20bowtie%20nanoantenna")
    page.locator(".bar .primary").click()
    canvas = page.get_by_label("3D wavefield", exact=True)
    failed = page.locator(".studio-status.issue").filter(has_text="Check model")
    canvas.or_(failed).first.wait_for(timeout=120000)
    assert canvas.is_visible(), page.locator("body").inner_text()[-1200:]
    page.get_by_role("tab", name="Plot", exact=True).click()
    page.locator("[data-grid-quality]").filter(has_text="interpolation").wait_for(timeout=90000)
    assert page.locator("[data-wave-source]").get_attribute("data-wave-source") == "scattered"
    assert page.locator("[data-wave-quantity]").get_attribute("data-wave-quantity") == "Propagation"
    page.get_by_text("Volume & scale", exact=True).click()
    limit = page.get_by_label("Amplitude range", exact=True)
    assert limit.input_value() == "99"
    note = page.get_by_text("P99 · saturated above")
    note.wait_for()
    initial = note.inner_text()
    frame = canvas.screenshot()
    page.get_by_label("Cycle angle").fill("90")
    assert canvas.screenshot() != frame
    assert note.inner_text() == initial
    limit.select_option("99.9")
    page.get_by_label("Amplitude mask", exact=True).fill("19")
    page.get_by_label("Cycle speed", exact=True).fill("55")
    scale = page.get_by_text("P99.9 · saturated above")
    reference = scale.inner_text()
    full_size = canvas.evaluate("c => [c.width, c.height]")
    page.get_by_label("Play cycle", exact=True).click()
    preview = page.get_by_text("Playback preview · pause for full quality")
    preview.wait_for()
    page.wait_for_function("document.querySelector('.wave-cycle input').value !== '90'", timeout=10000)
    assert canvas.evaluate("c => c.width * c.height") < math.prod(full_size)
    assert scale.inner_text() == reference
    page.get_by_label("Pause cycle", exact=True).click()
    preview.wait_for(state="hidden")
    angle = page.get_by_label("Cycle angle").input_value()
    assert canvas.evaluate("c => [c.width, c.height]") == full_size
    assert f"{angle}°" in page.locator(".wave-key").inner_text()
    assert scale.inner_text() == reference
    page.get_by_label("Play cycle", exact=True).click()
    preview.wait_for()
    page.get_by_label("Cycle angle").fill("109")
    preview.wait_for(state="hidden")
    assert "109°" in page.locator(".wave-key").inner_text()
    limit.select_option("100")
    scale.wait_for(state="hidden")


@pytest.mark.parametrize("volume", [False, True])
def test_plot_distribution(page, volume):
    page.goto(url + "&example=Thermal%20vias" if volume else url.split("?")[0] + "?example=Twin%20heaters")
    page.locator(".bar .primary" if volume else "#solve").click()
    page.locator(".studio-navigation [data-view=result][aria-pressed=true]").wait_for(timeout=90000)
    page.get_by_role("tab", name="Plot", exact=True).click()
    if volume:
        page.get_by_role("button", name="Surface", exact=True).click()
        canvas = page.locator(".plots3 canvas").first
        before = canvas.screenshot()
        page.locator("#plot-settings .plot-colors > summary").click()
        page.get_by_label("Surface contours").select_option("20")
        assert canvas.screenshot() != before
    panel = page.locator(".plot-distribution:visible").first
    panel.locator("summary").click()
    panel.get_by_text("2–98%", exact=True).click()
    assert "outside limits" in panel.locator("output").inner_text()
    histogram = panel.locator("svg")
    histogram.scroll_into_view_if_needed()
    box = histogram.bounding_box()
    page.mouse.move(box["x"] + box["width"] * .8, box["y"] + 15)
    page.mouse.down()
    page.mouse.move(box["x"] + box["width"] * .2, box["y"] + 15, steps=5)
    page.mouse.up()
    page.mouse.move(0, 0)
    assert "· 0 outside limits" not in panel.locator("output").inner_text()
    panel.get_by_text("Auto", exact=True).click()
    assert "· 0 outside limits" in panel.locator("output").inner_text()


def test_particle_wavefield(page):
    """Inspect optical scattering samples and enhancement relative to the incident field."""
    page.goto(url + "&example=Mie%20sphere")
    page.locator(".bar .primary").click()
    page.get_by_role("tab", name="Measure", exact=True).click(timeout=90000)
    measure = page.locator(".result-measure")
    assert not measure.get_by_text("Governing equations", exact=True).count()
    assert not measure.get_by_text("Far field", exact=False).count()
    page.get_by_role("tab", name="Plot", exact=True).click()
    far = page.get_by_role("button", name="Far field", exact=True)
    far.click()
    pattern = page.get_by_role("region", name="Far-field radiation pattern")
    expect(pattern.locator("canvas")).to_be_visible()
    expect(far).to_have_attribute("aria-pressed", "true")
    expect(page.locator(".far-readout")).to_contain_text("Integrated scattering")
    expect(page.locator(".far-cuts svg")).to_be_visible()
    page.get_by_label("Radius mapping", exact=True).select_option("sqrt")
    page.get_by_role("tab", name="Export", exact=True).click()
    with page.expect_download() as image:
        page.get_by_role("button", name="Far-field image PNG").click()
    assert image.value.path().read_bytes().startswith(b"\x89PNG")
    with page.expect_download() as data:
        page.get_by_role("button", name="Angular data CSV").click()
    assert data.value.path().read_text().startswith("sx,sy,sz,differential_um2_per_sr,weight_sr")
    page.get_by_role("tab", name="Plot", exact=True).click()
    page.get_by_role("button", name="Wavefield", exact=True).click()
    choose_wavefield(page, "Intensity")
    choose_wavefield(page, "Enhancement")
    assert "|E/E₀|²" in page.locator(".wave-key").inner_text()
    choose_wavefield(page, "scattered")
    assert "scattered" in page.locator(".wave-key").inner_text()


def test_field_readout(page):
    """Measure shows read-only statistics for the current frame alongside pinned readings."""
    page.goto(url.split("?")[0] + "?example=Twelve-cell%20cooling%20jacket")
    page.locator("#solve").click()
    panel = page.locator(".studio-inspector:visible")
    current = panel.locator(".domain-range")
    panel.get_by_role("tab", name="Measure", exact=True).click(timeout=30000)
    current.wait_for()
    assert not current.locator("button").count()
    values = panel.locator(".measurement-values")
    assert values.evaluate("e => getComputedStyle(e).backgroundColor") == panel.locator(".field-summary").evaluate("e => getComputedStyle(e).backgroundColor")
    panel.get_by_role("button", name="Pin Bus voltage", exact=True).click()
    panel.locator("details[data-tone=measurement]>summary").click()
    assert "Bus voltage" in panel.locator(".fixed-readings").inner_text()
    frame = page.get_by_label("Time frame", exact=True)
    before = current.inner_text()
    frame.fill("4")
    assert current.inner_text() != before
    panel.get_by_role("tab", name="Plot", exact=True).click()
    limit = page.get_by_role("button", name="Edit maximum color limit")
    previous = limit.inner_text()
    page.get_by_role("button", name="Studio settings").click()
    page.get_by_label("Field precision").select_option("3")
    assert limit.inner_text() != previous
    page.keyboard.press("Escape")
    assert not page.locator(".studio-preferences").is_visible()
    panel.get_by_role("tab", name="Measure", exact=True).click()
    panel.get_by_role("button", name="Unpin Bus voltage", exact=True).click()
    assert not panel.locator(".fixed-readings").count()
    panel.get_by_role("tab", name="Plot", exact=True).click()
    page.set_viewport_size({"width": 1024, "height": 840})
    scale = page.locator(".stage .live-scale").bounding_box()
    assert scale["x"] + scale["width"] <= panel.bounding_box()["x"] + 1
    panel.get_by_role("tab", name="Measure", exact=True).click()
    assert current.is_visible()
    assert not page.locator(".probe-location").is_visible()


def test_workspace_display_and_coupling(page):
    """Keep material previews in Physics and check solved transfers and display settings."""
    page.goto(url.split("?")[0] + "?example=Current%20bottleneck")
    nav = page.locator(".studio-navigation")
    nav.locator("[data-view=physics]").click()
    page.locator(".transfer-regions button[aria-expanded]").click()
    page.locator(".transfer-regions .material-summary").filter(has_text="Neck").hover()
    assert not page.locator(".transfer-regions > button").filter(has_text="Neck").count()
    assert nav.locator("[data-view=physics]").get_attribute("aria-pressed") == "true"
    nav.locator("[data-view=materials]").click()
    page.locator('.studio-inspector[data-mode="Materials"]').wait_for()
    page.locator("#solve").click()
    page.locator(".result-inspector").wait_for(timeout=30000)
    page.get_by_role("button", name="Studio settings").click()
    page.get_by_role("button", name="Compact navigation").click()
    assert nav.bounding_box()["height"] == 38
    page.get_by_text("Coupling sequence", exact=True).click()
    page.locator(".play-coupling").click()
    page.locator(".physics-path [aria-current=step]").filter(has_text="Joule heating").wait_for()
    page.locator(".play-coupling").click()
    page.keyboard.press("Alt+Enter")
    page.get_by_role("button", name="Exit presentation").wait_for()
    assert nav.is_hidden()
    page.keyboard.press("Escape")
    nav.wait_for()
    page.get_by_role("tab", name="Plot", exact=True).click()
    settings = page.locator(".map-layers")
    page.locator("#plot-settings .map-layers > summary").click(timeout=60000)
    settings.get_by_role("checkbox", name="Isolines", exact=True).check()
    settings.get_by_label("Contour opacity").fill("0.4")
    settings.get_by_label("On top").select_option("contours")
    assert settings.get_by_label("On top").input_value() == "contours"


def test_drag_drive_force(page):
    """Commit a projected load once, then recover the original value with Undo."""
    page.goto(url + "&example=MEMS%20microgripper")
    page.locator(".studio-navigation [data-view=physics]").click()
    force = page.get_by_label("Drive force", exact=True)
    before = force.input_value()
    tip = page.locator(".drive-tip")
    tip.hover()
    position = tip.bounding_box()
    page.mouse.down()
    page.mouse.move(position["x"] + 54, position["y"] + 12, steps=5)
    assert "mN" in page.locator(".cad-size:visible").inner_text()
    page.mouse.up()
    assert force.input_value() != before
    page.keyboard.press("Control+z")
    assert force.input_value() == before


def test_study_sample_baseline(page):
    """Switch between recorded samples by keyboard while keeping the chosen baseline."""
    page.goto(url.split("?")[0] + "?study=current-bottleneck")
    builder = page.locator(".study-builder")
    builder.get_by_role("button", name="Edit study", exact=True).click()
    samples = builder.get_by_label("Samples", exact=True)
    samples.fill("3")
    samples.blur()
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Start run").click()
    builder.get_by_text("Completed 3 samples").wait_for(timeout=60000)
    trend = builder.locator(".sample-trend").first
    trend.press("Home")
    builder.get_by_text("Use sample 1 as baseline").click()
    trend.press("End")
    assert trend.get_attribute("aria-valuenow") == "3"
    assert builder.get_by_text("Clear baseline · sample 1").is_visible()
    assert builder.locator(".sample-difference").first.is_visible()


def test_feedback_and_slice_order(page):
    """Use actual solver iterations and change the order of the transparent slice layers."""
    page.goto(url + "&example=Self-heating%20microbridge")
    page.locator(".bar .primary").click()
    page.locator(".result-inspector").wait_for(timeout=40000)
    page.get_by_text("Coupling sequence", exact=True).click()
    feedback = page.locator(".feedback-history")
    feedback.locator("summary").click()
    assert feedback.locator("li").count() > 1
    assert float(feedback.locator("li").last.inner_text()) <= 1e-4
    page.get_by_role("button", name="Slice", exact=True).click()
    page.get_by_role("tab", name="Plot", exact=True).click()
    menu = page.locator("#plot-settings")
    page.locator("#plot-settings .plot-layers > summary").click(timeout=60000)
    menu.get_by_label("Mesh overlay", exact=True).check()
    menu.get_by_label("Transparent solids", exact=True).check()
    menu.get_by_label("On top").select_option("mesh")
    assert menu.get_by_label("On top").input_value() == "mesh"
    menu.get_by_label("On top").select_option("shell")


@pytest.mark.parametrize("query", ["?example=Air-hole%20fiber", "?volume&example=Ada%20robotic%20hand"])
def test_solver_report(page, query):
    """The report follows the mesh and model in both shared inspectors."""
    page.set_default_timeout(45000)
    page.goto(url.split("?")[0]+query)
    if "volume" in query:
        size = page.locator(".studio-inspector:visible").get_by_label("Size x", exact=False).first
        size.fill("180 mm")
        size.press("Enter")
    page.locator(".studio-navigation [data-view=study]").click()
    overview = page.get_by_role("region", name="Study overview")
    overview.get_by_text("Solver plan", exact=True).wait_for()
    with page.expect_download() as exported:
        overview.get_by_role("button", name="Export solver report").click()
    report = json.loads(exported.value.path().read_text())
    assert report["elements"] > 0
    if "volume" in query:
        assert report["model"]["size"][0] == 180000
    assert overview.evaluate("el=>el.scrollWidth <= el.clientWidth+1")
    if "volume" not in query:
        page.get_by_text("Nonlinear propagation", exact=True).click()
        page.get_by_role("button", name="Run propagation").click()
        page.locator(".solver-trace .metric").filter(has_text="Energy drift").wait_for()
        page.get_by_label("Spectrum", exact=True).check()
        page.get_by_role("img", name="Input and Output versus Detuning (THz)").wait_for()
        page.get_by_text("Continuous wave · SHG", exact=True).click()
        page.get_by_role("button", name="Run propagation").click()
        page.locator(".solver-trace .metric").filter(has_text="Conversion").wait_for()


def test_guided_composition(page):
    """Build absorption and expansion feedback through the standard inspectors."""
    page.goto(url.split("?")[0] + "?example=Heated%20strip")
    sidebar = page.locator(".inspector-scroll:visible")
    page.locator(".studio-navigation [data-view=materials]").click()
    sidebar.locator(".material-regions button").filter(has_text="Strip").first.click()
    loss = sidebar.get_by_label("Extinction κ", exact=True)
    loss.fill("0.00001")
    loss.press("Enter")
    page.locator(".studio-navigation [data-view=physics]").click()
    for edge in ("Modes to Heat", "Heat to Mechanics", "Mechanics to Modes"):
        button = sidebar.get_by_role("button", name=edge)
        button.click()
        assert button.get_attribute("aria-pressed") == "true"
    sidebar.get_by_role("button", name="+ Add auxiliary equation").click()
    sidebar.get_by_text("Remove u1").click()
    page.locator(".studio-navigation [data-view=mesh]").click()
    page.locator(".mesh-advanced > summary").click()
    sidebar.get_by_text("Refine heat mesh", exact=True).click()
    page.locator(".studio-navigation [data-view=study]").click()
    sidebar.get_by_text("Coupled iteration", exact=True).wait_for()
    page.locator("#solve").click()
    page.locator(".result-inspector").first.wait_for(timeout=90000)
    page.locator(".studio-navigation [data-view=study]").click()
    sidebar.get_by_text("Coupled convergence", exact=True).wait_for()
    assert "Final optical mesh" in sidebar.inner_text()


def test_study_design_space(page):
    """Select real solves, compare them, export a report and refine without replacing the original."""
    page.goto(url.split("?")[0] + "?study=current-bottleneck")
    builder = page.locator(".study-builder")
    builder.get_by_role("button", name="Edit study", exact=True).click()
    count = builder.get_by_label("Samples", exact=True)
    count.fill("5")
    count.blur()
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Start run").click()
    builder.get_by_text("Completed 5 samples", exact=True).wait_for(timeout=60000)
    builder.get_by_role("button", name="Design space", exact=True).click()
    chart = builder.locator(".brush-map")
    dots = chart.locator("circle")
    assert dots.count() == 5
    start, end = dots.nth(1).bounding_box(), dots.nth(3).bounding_box()
    page.mouse.move(start["x"] - 6, start["y"] - 10)
    page.mouse.down()
    page.mouse.move(end["x"] + 12, dots.nth(2).bounding_box()["y"] + 10, steps=5)
    page.mouse.up()
    builder.get_by_text("5 of 5 samples · 3 selected").wait_for()
    with page.expect_download() as selection:
        builder.get_by_role("button", name="Export selection", exact=True).click()
    samples = json.loads(selection.value.path().read_text(encoding="utf-8"))["samples"]
    assert [sample["number"] for sample in samples] == [2, 3, 4]
    builder.get_by_role("button", name="Pin sample #2", exact=True).click()
    builder.get_by_role("button", name="Next sample", exact=True).click()
    builder.get_by_role("button", name="Compare", exact=True).click()
    builder.get_by_text("Reference #2", exact=True).first.wait_for()
    builder.get_by_text("Current #3", exact=True).wait_for()
    builder.get_by_role("button", name="Relative change", exact=True).click()
    assert "%" in builder.locator(".comparison-scroll tbody").inner_text()
    builder.get_by_role("button", name="Overlay geometry").click()
    builder.get_by_label("Current geometry opacity").wait_for()
    builder.get_by_role("button", name="Overlay geometry").click()
    builder.get_by_role("button", name="Compute fields for #3").click()
    builder.get_by_role("button", name="Inspect reference").click()
    builder.get_by_role("button", name="Compute fields for #2").click()
    builder.get_by_role("button", name="Next sample", exact=True).click()
    builder.get_by_label("Comparison field").select_option(label="Temperature")
    builder.get_by_role("button", name="Show scalar difference").click()
    builder.get_by_text("Current minus reference", exact=False).wait_for()
    builder.get_by_role("button", name="Report", exact=True).click()
    report = builder.get_by_role("dialog", name="Study report")
    report.get_by_label("Report notes").fill("Thermal design")
    report.get_by_label("Only selected rows in HTML and PDF").check()
    assert report.locator("tbody tr").count() == 3
    with page.expect_download() as exported:
        report.get_by_role("button", name="JSON", exact=True).click()
    snapshot = json.loads(exported.value.path().read_text(encoding="utf-8"))
    assert snapshot["selectedSamples"] == [2, 3, 4]
    assert snapshot["referenceSample"] == 2 and len(snapshot["rows"]) == 5
    report.get_by_role("button", name="Close", exact=True).click()
    builder.get_by_role("button", name="Design space", exact=True).click()
    builder.get_by_role("button", name="Review refined study · 5 samples").click()
    builder.get_by_role("button", name="Open study", exact=True).click()
    assert builder.get_by_label("Study name", exact=True).input_value().endswith("refined")
    builder.get_by_role("button", name="Start run").click()
    builder.get_by_text("Completed 5 samples", exact=True).wait_for(timeout=60000)
    builder.get_by_role("button", name="Samples", exact=True).click()
    assert [float(row.inner_text()) for row in builder.locator("tbody tr td:nth-child(2)").all()] == [-1, -0.5, 0, 0.5, 1]


def test_background_study(page):
    """Leave a running design, revisit the server queue and import verified results."""
    base = url.split("?")[0] + "?study=current-bottleneck"
    page.goto(base)
    builder = page.locator(".study-builder")
    builder.get_by_role("button", name="Python", exact=True).click()
    with page.expect_response(lambda response: response.url.endswith("/api/jobs") and response.status == 202):
        builder.get_by_text("Run in background", exact=True).click()
    page.goto("about:blank")
    page.goto(base)
    builder.get_by_role("button", name="Python", exact=True).click()
    with page.expect_download() as downloaded:
        builder.get_by_text("Download setup", exact=True).click()
    assert json.loads(downloaded.value.path().read_text())["version"] == 1
    builder.get_by_text("Import into this study", exact=True).click(timeout=90000)
    builder.get_by_text(re.compile(r"Completed \d+ samples")).first.wait_for(timeout=30000)


def test_study_difference_worker(page):
    """Large signed differences retain nodal values and discontinuous cell data."""
    page.goto(url.split("?")[0] + "api/runtime")
    result = page.evaluate("""async () => {
        const worker = new Worker("/assets/differenceWorker.js");
        const values = Array.from({length:50001}, (_,i)=>i);
        const run = after => new Promise(resolve => {
            worker.onmessage = ({data}) => resolve(data);
            worker.postMessage({before:{values,cellValues:[1,3]},after});
        });
        const diff = await run({values:values.map(x=>2*x),cellValues:[4,1]});
        const invalid = await run({values,cellValues:[4]});
        worker.terminate();
        return [diff.values[50000],diff.cellValues,invalid===undefined];
    }""")
    assert result == [50000, [3, -2], True]


def test_study_branch_and_profile(page):
    """Start a new setup from the selected inputs and retain the parent checkpoint."""
    page.set_default_timeout(30000)
    page.goto(url.split("?")[0] + "?study=current-bottleneck")
    builder = page.locator(".study-builder")
    builder.get_by_role("button", name="Edit study", exact=True).click()
    builder.get_by_label("Samples", exact=True).fill("3")
    builder.get_by_label("Samples", exact=True).blur()
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Start run").click()
    builder.get_by_text("Completed 3 samples", exact=True).wait_for(timeout=60000)
    footer = builder.locator(".studio-footer")
    footer.get_by_role("button", name="Queue", exact=True).click()
    footer.get_by_text("Browser timings ·", exact=False).click()
    assert "Solve round trips" in footer.get_by_role("region", name="Queue").inner_text()
    footer.get_by_role("button", name="Queue", exact=True).click()
    builder.get_by_role("button", name="Study commands", exact=True).click()
    builder.get_by_text("Branch from selected sample", exact=True).click()
    assert " · sample " in builder.get_by_label("Study name", exact=True).input_value()
    builder.get_by_role("button", name="Open study", exact=True).click()
    builder.get_by_role("button", name="Runs", exact=True).click()
    builder.get_by_text("Completed · 3/3").wait_for()


def test_parameter_trace(page):
    """Follow a two-edge dependency and inspect a linked dimension."""
    page.set_default_timeout(30000)
    page.goto(url + "&example=Thermal%20vias")
    page.get_by_role("button", name="Parameters", exact=True).click()
    page.get_by_label("Volume parameters").fill("pitch = 500 nm\nwidth = pitch * 2\nspan = width * 6")
    page.get_by_role("button", name="Apply parameters").click()
    size = page.get_by_label("Size x", exact=True)
    size.fill("span")
    size.press("Enter")
    tree = open_model_tree(page)
    tree.locator("summary").filter(has_text="Parameters").first.click()
    tree.get_by_text("Trace dependencies", exact=True).click()
    tree.get_by_label("Trace parameter").select_option("pitch")
    assert tree.locator(".parameter-trace > div button").all_text_contents() == ["pitch", "width", "span"]
    tree.locator(".parameter-trace").get_by_role("button", name="Domain", exact=True).wait_for()


def test_parameter_rules(page):
    """Invalid speeds explain the rejection. High valid speeds still solve."""
    page.set_default_timeout(45000)
    page.goto(url + "&example=Jet%20turbine%20rotor")
    page.locator("[data-view=physics]").click()
    page.get_by_role("button", name="Prescribed speed", exact=True).click()
    speed = page.get_by_label("Shaft speed", exact=True)
    original = speed.input_value()
    speed.fill("-1")
    speed.press("Enter")
    expect(speed).to_have_value(original)
    page.get_by_role("alert").filter(has_text="Shaft speed unchanged").wait_for()
    speed.fill("60000")
    speed.press("Enter")
    page.get_by_role("button", name="Review physics").click()
    expect(page.locator("dialog .review-findings")).to_contain_text("Centrifugal stress scale")
    page.keyboard.press("Escape")
    speed.fill("100000")
    speed.press("Enter")
    expect(speed).to_have_value("100000")
    assert "small-deformation" in speed.get_attribute("aria-description")
    page.locator(".bar .primary").click()
    page.locator('[data-result-field="Displacement"]').wait_for(timeout=90000)


def test_jet_rotor(page):
    """Edit the inlet and verify that the equilibrium result actually turns."""
    page.set_default_timeout(45000)
    page.goto(url + "&example=Jet%20turbine%20rotor")
    page.locator("[data-view=physics]").click()
    expect(page.locator(".active-model")).to_have_attribute("data-analysis", "axialStage")
    prescribed = page.get_by_role("button", name="Prescribed speed", exact=True)
    help_text = page.locator("footer.studio-footer:visible .context-help")
    prescribed.hover()
    help_text.get_by_text("It skips startup", exact=False).wait_for()
    prescribed.click()
    speed = page.get_by_label("Shaft speed", exact=True)
    speed.focus()
    help_text.get_by_text("0 to 60000 rpm", exact=False).wait_for()
    assert "centrifugal" in help_text.inner_text()
    assert "0 to 60000 rpm" in speed.get_attribute("aria-description")
    assert help_text.locator('[role="status"] span').evaluate("el => el.scrollHeight <= el.clientHeight")
    density = page.get_by_label("Rotor density", exact=True)
    density.hover()
    help_text.get_by_text("0.001 to 30 Mg/m³", exact=False).wait_for(timeout=4000)
    assert not page.get_by_label("Shaft drag", exact=True).count()
    page.get_by_role("button", name="Gas driven", exact=True).click()
    page.get_by_label("Shaft drag", exact=True).wait_for()
    vane = page.get_by_label("Vane exit angle", exact=True)
    vane.hover()
    help_text.get_by_text("0 to 60 °", exact=False).wait_for()
    exit_speed = page.get_by_label("Axial exit speed", exact=True)
    exit_speed.fill("130")
    exit_speed.press("Enter")
    vane.fill("45")
    vane.press("Enter")
    page.locator(".bar .primary").click()
    page.locator('[data-result-field="Displacement"]').wait_for(timeout=90000)
    page.get_by_role("button", name="Deformation", exact=True).click()
    plot = page.locator(".plot-inspector")
    controls = plot.locator(".component-view button,.shape-controls button,.plot-colors > summary")
    positions = "els => els.map(el => [el.getBoundingClientRect().x, el.getBoundingClientRect().y])"
    assert plot.locator(".component-view button").count() == 3
    before = controls.evaluate_all(positions)
    for part in ("Stator", "Rotor", "Stage", "Stator"):
        plot.get_by_text(part, exact=True).click()
        assert controls.evaluate_all(positions) == before
        assert page.locator(".viewport-preview").get_by_role("button", name="Play deformation").is_disabled() == (part == "Stator")
        assert plot.get_by_label("3D field", exact=True).is_disabled() == (part == "Stator")
        assert plot.get_by_label("Stator streamlines").is_disabled() == (part == "Rotor")
        assert page.locator(".live-scale:visible").count() == int(part != "Stator")
    page.get_by_role("tab", name="Motion", exact=True).click()
    page.get_by_role("button", name="Play airflow").wait_for()
    assert not page.get_by_role("button", name="Play deformation").count()
    page.get_by_role("tab", name="Plot", exact=True).click()
    page.get_by_text("Rotor", exact=True).click()
    page.get_by_text("Stage", exact=True).click()
    airflow = page.get_by_role("checkbox", name="Stator streamlines", exact=True)
    assert airflow.is_checked()
    page.get_by_role("tab", name="Measure", exact=True).click()
    page.get_by_text("Rotor inlet swirl ·", exact=False).first.wait_for()
    page.get_by_role("tab", name="Plot", exact=True).click()
    canvas = page.locator(".v-canvas canvas").first
    visible = canvas.evaluate("element => element.toDataURL()")
    airflow.uncheck()
    assert canvas.evaluate("element => element.toDataURL()") != visible
    airflow.check()
    page.get_by_role("tab", name="Motion", exact=True).click()
    hold = page.get_by_label("Hold rotor still", exact=True)
    position = page.get_by_label("Motion position", exact=True)
    position.fill("0.37")
    before_lock = canvas.evaluate("c => c.toDataURL()")
    hold.check()
    assert canvas.evaluate("c => c.toDataURL()") == before_lock
    page.get_by_role("button", name="Play airflow").wait_for()
    moving = canvas.evaluate("c => c.toDataURL()")
    position.fill("1.2")
    assert canvas.evaluate("c => c.toDataURL()") != moving
    page.get_by_role("tab", name="Plot", exact=True).click()
    airflow.uncheck()
    page.get_by_role("tab", name="Motion", exact=True).click()
    assert not page.get_by_role("button", name="Play airflow").count()
    fixed = canvas.evaluate("c => c.toDataURL()")
    angle = page.get_by_label("Inspect angle", exact=True)
    orientation = angle.input_value()
    page.get_by_role("button", name="Play deformation").click()
    page.wait_for_function(
        "fixed => document.querySelector('.v-canvas canvas').toDataURL() !== fixed", arg=fixed, timeout=10000,
    )
    page.get_by_role("button", name="Pause deformation").click()
    assert angle.input_value() == orientation
    page.get_by_role("button", name="Reset deformation").click()
    assert canvas.evaluate("c => c.toDataURL()") == fixed
    page.get_by_role("tab", name="Plot", exact=True).click()
    airflow.check()
    page.get_by_role("tab", name="Motion", exact=True).click()
    position.fill("2.1")
    page.get_by_role("tab", name="Plot", exact=True).click()
    airflow.uncheck()
    page.get_by_role("tab", name="Motion", exact=True).click()
    assert canvas.evaluate("c => c.toDataURL()") == fixed
    angle.fill("27")
    angle.press("Enter")
    adjusted = canvas.evaluate("c => c.toDataURL()")
    assert adjusted != fixed
    page.get_by_role("button", name="Use reference angle").click()
    assert canvas.evaluate("c => c.toDataURL()") not in (fixed, adjusted)
    hold.uncheck()
    page.get_by_role("button", name="Reset motion").click()
    page.get_by_role("tab", name="Plot", exact=True).click()
    airflow.check()
    page.get_by_role("tab", name="Motion", exact=True).click()
    page.get_by_role("img", name="Rotor speed from rest over five time constants").wait_for()
    page.get_by_role("button", name="Play rotor").click()
    before = canvas.evaluate("element => element.toDataURL()")
    page.wait_for_timeout(350)
    assert canvas.evaluate("element => element.toDataURL()") != before
    page.get_by_role("button", name="Pause rotor startup").click()
    page.get_by_role("button", name="Reset motion").click()
    page.get_by_role("tab", name="Plot", exact=True).click()
    assert canvas.evaluate("element => element.toDataURL()") == visible


    page.get_by_text("Visualization studio", exact=True).click()
    panel = page.locator(".visual-panel")
    panel.get_by_text("Flow paths", exact=True).click()
    panel.get_by_label("Flow display", exact=True).select_option("Particles")
    panel.get_by_label("Scene preset", exact=True).select_option("Cinematic")
    assert not panel.get_by_label("Test environment", exact=True).count()
    panel.get_by_label("Seed rings", exact=True).select_option("Outer")
    assert not panel.get_by_label("Gas paths", exact=True).count()
    panel.get_by_text("Scene timeline", exact=True).click()
    panel.get_by_text("Set 0 s", exact=True).click()
    panel.get_by_text("Field layers", exact=True).click()
    panel.get_by_label("Primary opacity", exact=True).fill("0.4")
    panel.get_by_text("Set 3 s", exact=True).click()
    panel.get_by_label("Animate scene", exact=True).check()
    page.get_by_role("tab", name="Motion", exact=True).click()
    page.get_by_label("Motion position", exact=True).fill("1.5")
    page.get_by_role("tab", name="Plot", exact=True).click()
    assert canvas.evaluate("element => element.toDataURL()") != visible
    panel.get_by_text("Clear keys", exact=True).click()
    panel.get_by_text("Reset", exact=True).click()
    assert panel.get_by_label("Flow display", exact=True).input_value() == "Traces"


def test_visual_layer_composition(page):
    """Compose independent flow and scalar layers without changing the solved field."""
    page.goto(url + "&example=Turning%20microchannel")
    page.locator(".bar .primary").click()
    page.locator('[data-result-field="Speed"]').wait_for(timeout=90000)
    page.get_by_role("button", name="Streamlines", exact=True).click()
    panel = page.locator(".visual-panel")
    panel.locator("summary").first.click()
    panel.get_by_text("Flow paths", exact=True).click()
    for style in ["Particles", "Ribbons", "Smoke", "Arrows"]:
        panel.get_by_label("Flow display", exact=True).select_option(style)
        page.locator(f'.flow-scene[data-transport="{style}"]').wait_for()
    assert not panel.get_by_label("Test environment", exact=True).count()
    assert not panel.get_by_label("Scenery opacity", exact=True).count()
    panel.get_by_text("Save look", exact=True).click()
    panel.get_by_text("Reset", exact=True).click()
    panel.get_by_text("Recall", exact=True).click()
    assert panel.get_by_label("Flow display", exact=True).input_value() == "Arrows"
    page.get_by_role("button", name="Surface", exact=True).click()
    if not panel.evaluate("element => element.open"):
        panel.locator("summary").first.click()
    panel.get_by_text("Field layers", exact=True).click()
    panel.get_by_label("Primary opacity", exact=True).fill("0.2")
    panel.get_by_text("+ Add field layer", exact=True).click()
    panel.get_by_label("Overlay field", exact=True).select_option("Q criterion")
    panel.get_by_label("Representation", exact=True).select_option("Isosurface")
    panel.get_by_label("Layer clipping", exact=True).select_option("Box")
    panel.get_by_label("Layer extent", exact=True).fill("0.85")
    panel.get_by_label("Layer animation", exact=True).select_option("Pulse")
    panel.get_by_label("Depth peeling", exact=True).check()
    panel.get_by_text("Vectors and clipping", exact=True).click()
    panel.get_by_label("Vortex cores", exact=True).check()
    canvas = page.locator(".scene-view canvas").first
    before = canvas.evaluate("c => c.toDataURL()")
    panel.get_by_label("Flow texture (LIC)", exact=True).check()
    assert before != canvas.evaluate("c => c.toDataURL()")
    panel.get_by_label("Field clipping", exact=True).select_option("Sphere")
    panel.get_by_label("Clip extent", exact=True).fill("0.25")
    panel.get_by_label("Vector glyphs", exact=True).check()
    panel.get_by_text("Scene timeline", exact=True).click()
    panel.get_by_text("Set 0 s", exact=True).click()
    panel.get_by_label("Clip extent", exact=True).fill("0.65")
    panel.get_by_text("Set 3 s", exact=True).click()
    panel.get_by_label("Animate scene", exact=True).check()
    panel.get_by_role("button", name="Play scene", exact=True).click()
    panel.get_by_role("button", name="Pause scene", exact=True).click()
    panel.get_by_text("Create 360° orbit", exact=True).click()
    page.get_by_label("Motion position", exact=True).fill("1")
    assert before != canvas.evaluate("c => c.toDataURL()")
    panel.get_by_text("Clear keys", exact=True).click()
    panel.get_by_text("Remove", exact=True).click()
    assert not panel.get_by_label("Overlay field", exact=True).count()
    assert page.locator('[data-result-field="Speed"]').is_visible()


def test_jet_rotor_from_standard_solid(page):
    """Reuse the standard solid and switch drives without changing the geometry."""
    page.goto(url + "&example=Swept%20turbine%20blisk")
    page.locator("[data-view=physics]").click()
    assert not page.locator(".active-model").count()
    choose_engineering_model(page, "swirlDrive")
    page.get_by_label("Inlet swirl", exact=True).wait_for()
    choose_engineering_model(page, "rotation")
    page.get_by_label("Shaft speed", exact=True).wait_for()
    assert not page.get_by_label("Gas mass flow", exact=True).count()
    page.locator(".bar .primary").click()
    page.locator('[data-result-field="Displacement"]').wait_for(timeout=90000)
    page.get_by_role("tab", name="Motion", exact=True).click()
    page.get_by_role("button", name="Play rotor").wait_for()
    assert not page.get_by_role("checkbox", name="Stator streamlines", exact=True).count()


def test_geometry_motion(page):
    """Geometry editing cannot generate unsolved rigid motion."""
    page.goto(url + "&example=Thermal%20vias")
    page.locator(".cad canvas").first.wait_for()
    assert not page.get_by_role("button", name="Preview motion", exact=True).count()
    assert not page.get_by_label("Motion position", exact=True).count()


@pytest.mark.parametrize("name,control,guide,action", [
    ("EV traction motor", "Phase current", "Flux guides", "rotor"),
    ("Offshore wind turbine · scale rotor", "Wind speed", "Wind paths", "rotor"),
    ("MEMS laser scanner", "Electrode voltage", "Laser beam", "deformation"),
])
def test_machine_playback(page, name, control, guide, action):
    from urllib.parse import quote

    page.goto(url + "&example=" + quote(name))
    page.locator("[data-view=physics]").click()
    page.get_by_label(control, exact=True).wait_for()
    page.locator(".bar .primary").click()
    page.locator('[data-result-field="Displacement"]').wait_for(timeout=90000)
    canvas = page.locator(".v-canvas canvas").first
    initial = canvas.evaluate("c => c.toDataURL()")
    assert not page.get_by_role("checkbox", name=guide, exact=True).count()
    page.get_by_role("tab", name="Measure", exact=True).click()
    page.locator(".measurement-source").filter(has_text="Structural FEM").first.wait_for(timeout=5000)
    page.get_by_role("tab", name="Plot", exact=True).click()
    page.get_by_role("button", name="Play deformation").click()
    page.wait_for_function(
        "before => document.querySelector('.v-canvas canvas').toDataURL() !== before", arg=initial, timeout=10000,
    )
    page.get_by_role("button", name="Pause deformation").click()
    paused = canvas.evaluate("c => c.toDataURL()")
    page.wait_for_timeout(200)
    assert canvas.evaluate("c => c.toDataURL()") == paused
    page.get_by_role("slider", name="Displayed deformation percentage").press("Home")
    assert canvas.evaluate("c => c.toDataURL()") != initial
    page.get_by_role("button", name="Reset deformation").click()
    assert canvas.evaluate("c => c.toDataURL()") == initial
    if action == "deformation":
        page.locator(".shape-controls").get_by_text("Static", exact=True).wait_for()
        return
    assert not page.get_by_role("button", name="Play rotor startup").count()
    page.get_by_role("tab", name="Plot", exact=True).press("ArrowRight")
    expect(page.get_by_role("tab", name="Measure", exact=True)).to_have_attribute("aria-selected", "true")
    page.get_by_role("tab", name="Motion", exact=True).click()
    page.get_by_role("button", name="Play rotor startup", exact=True).click()
    page.wait_for_timeout(450)
    page.get_by_role("button", name="Pause rotor startup").click()
    assert canvas.evaluate("c => c.toDataURL()") != initial
    page.get_by_role("button", name="Reset motion").click()
    assert canvas.evaluate("c => c.toDataURL()") == initial


def test_ev_no_current(page):
    page.goto(url + "&example=EV%20traction%20motor")
    page.locator("[data-view=physics]").click()
    current = page.get_by_label("Phase current", exact=True)
    current.fill("0")
    current.press("Enter")
    page.locator(".bar .primary").click()
    page.locator('[data-result-field="Displacement"]').wait_for(timeout=90000)
    page.get_by_role("tab", name="Motion", exact=True).click()
    page.get_by_text("Stationary · 0 rpm", exact=True).wait_for()
    assert not page.get_by_label("Motion position", exact=True).count()
    page.get_by_role("tab", name="Export", exact=True).click()
    assert not page.get_by_role("button", name="Animated GIF").count()


def test_results_drawings(page):
    """The result inspector keeps the drawing and its label inside each clickable tile."""
    page.goto(url + "&example=Thermal%20vias")
    page.locator(".bar .primary").click()
    panel = page.locator(".result-inspector")
    panel.get_by_role("tab", name="Export").click(timeout=60000)
    assert panel.locator(".scene-sizes").evaluate("row => row.scrollWidth <= row.clientWidth + 1")
    panel.get_by_role("tab", name="Plot", exact=True).click()
    assert panel.get_by_role("button", name="Surface", exact=True).locator("svg").evaluate(
        "icon => getComputedStyle(icon).maskImage.includes('svg')"
    )
    panel.get_by_role("tab", name="Compare").click()
    panel.get_by_role("button", name="Keep as reference").click()
    page.locator(".bar .primary").click()
    panel.locator(".results-caption").get_by_text("Run 2", exact=True).wait_for(timeout=60000)
    panel.get_by_role("tab", name="Compare").click()
    panel.get_by_role("group", name="Compare with", exact=True).get_by_role("button").last.click()
    views = panel.get_by_role("group", name="Comparison view")
    for mode in ("Swipe", "Difference", "Side by side"):
        tile = views.get_by_role("button", name=mode, exact=True)
        tile.click()
        assert tile.get_attribute("aria-pressed") == "true"
        assert tile.evaluate("b => b.scrollHeight <= b.clientHeight + 1 && b.scrollWidth <= b.clientWidth + 1")
    panel.locator(".metric-changes").wait_for()


@pytest.mark.parametrize("volume", [False, True])
def test_layer_switch(page, volume):
    """Layer names and switches stay clickable without a second visibility icon."""
    page.goto(url + "&example=Thermal%20vias" if volume else url.split("?")[0] + "?example=Current%20bottleneck")
    page.locator(".bar .primary" if volume else "#solve").click()
    label = "Mesh overlay" if volume else "Material interfaces"
    page.locator("#plot-settings :is(.plot-layers,.map-layers) > summary").click(timeout=60000)
    row = page.locator(".plot-layer-toggle").filter(has_text=label)
    switch = row.get_by_role("checkbox", name=label, exact=True)
    switch.wait_for(timeout=60000)
    initial = switch.is_checked()
    assert not row.locator("svg:visible").count()
    switch.click()
    assert switch.is_checked() != initial
    assert not row.locator("svg:visible").count()
    row.locator("span").click()
    assert switch.is_checked() == initial


def test_body_views_and_dashboard(page, errors):
    """Style solved parts, reuse settings, compare linked views and design a graph."""
    page.on("console", lambda msg: errors.append(msg.text) if "Shader Error" in msg.text else None)
    page.goto(url + "&example=Thermal%20vias")
    page.locator(".bar .primary").click()
    page.locator('[data-result-field="Temperature"]').wait_for(timeout=90000)
    colors = page.locator(".result-inspector .plot-colors")
    expect(colors).to_be_visible()
    assert not colors.evaluate("el => el.open")
    assert colors.locator(".range-gradient").bounding_box()["width"] > 150
    shortcuts = page.locator(".plot-shortcuts")
    for label in ("Mesh", "Contours", "Maximum"):
        toggle = shortcuts.get_by_role("button", name=label, exact=True)
        initial = toggle.get_attribute("aria-pressed")
        toggle.click()
        expect(toggle).not_to_have_attribute("aria-pressed", initial)
        toggle.click()
        expect(toggle).to_have_attribute("aria-pressed", initial)
    assert not colors.evaluate("el => el.open")
    expect(page.locator(".result-inspector .plot-style, .result-inspector .plot-bookmarks")).to_have_count(0)
    panel = page.locator(".visual-panel")
    panel.locator("summary").first.click()
    panel.get_by_text("Geometry and materials", exact=True).click()
    panel.get_by_text("Body materials", exact=False).click()
    canvas = page.locator(".scene-view canvas").first
    before = canvas.screenshot()
    finish = panel.get_by_label("Heater finish", exact=True)
    finish.select_option("Copper")
    assert before != canvas.screenshot()
    panel.get_by_text("Opacity expression", exact=True).click()
    formula = panel.get_by_label("Opacity formula")
    formula.fill("1")
    panel.get_by_text("Apply opacity", exact=True).click()
    panel.get_by_text("Opacity needs a varying field.").wait_for()
    formula.fill("f1")
    panel.get_by_text("Apply opacity", exact=True).click()
    panel.get_by_text("normalized per frame", exact=False).wait_for()
    panel.get_by_text("View templates", exact=False).click()
    panel.get_by_label("Template name").fill("Thermal comparison")
    panel.get_by_text("Save template", exact=True).click()
    finish.select_option("Hidden")
    panel.get_by_text("Apply template", exact=True).click()
    assert finish.input_value() == "Copper"
    panel.get_by_text("Field layers", exact=True).click()
    panel.get_by_text("Expression layer", exact=True).click()
    panel.get_by_label("Layer formula").fill("f1-min(f1)")
    panel.get_by_text("Add expression", exact=True).click()
    panel.get_by_text("Slice · f1-min(f1)", exact=True).wait_for()
    panel.get_by_label("Representation", exact=True).select_option("Surface")
    panel.get_by_label("Layer region").select_option(label="Via 1")
    assert panel.get_by_label("Layer region").input_value() != "All"
    panel.get_by_text("Open field dashboard").click()
    board = page.get_by_role("dialog", name="Field dashboard")
    board.get_by_text("Add view").click()
    board.get_by_text("Add view").click()
    board.locator("canvas").nth(3).wait_for()
    assert board.locator("canvas").count() == 4
    board.get_by_label("Section position").fill("0.6")
    assert board.evaluate("el=>el.scrollWidth<=el.clientWidth+1")
    board.get_by_text("Design graph").click()
    page.get_by_role("dialog", name="Scientific Plot").wait_for()
    page.keyboard.press("Escape")
    page.set_viewport_size({"width": 1024, "height": 844})
    assert board.evaluate("el=>el.scrollWidth<=el.clientWidth+1")
    board.get_by_text("Close dashboard").click()
    assert canvas.is_visible()


def test_stress_glyphs(page):
    """Draw the sampled stress eigenvectors in the reference configuration."""
    page.goto(url + "&example=Compression%20twist%20coupling")
    page.locator(".bar .primary").click()
    page.locator('[data-result-field="Displacement"]').wait_for(timeout=90000)
    page.get_by_role("button", name="Surface", exact=True).click()
    panel = page.locator(".visual-panel")
    panel.locator("summary").first.click()
    canvas = page.locator(".scene-view canvas").first
    before = canvas.screenshot()
    panel.get_by_text("Geometry and materials", exact=True).click()
    panel.get_by_label("Principal stress axes").select_option("All")
    panel.get_by_text("sampled cells", exact=False).wait_for()
    assert before != canvas.screenshot()


def test_pinned_time_layer(page):
    """Compare two saved time steps without changing the displayed solution."""
    page.goto(url + "&example=Transient%20microheater")
    page.locator(".bar .primary").click()
    panel = page.locator(".visual-panel")
    panel.locator("summary").first.click(timeout=90000)
    panel.get_by_text("Field layers", exact=True).click()
    panel.get_by_text("+ Add field layer", exact=True).click()
    panel.get_by_label("Overlay field", exact=True).select_option("Temperature")
    panel.get_by_label("Pin layer frame").check()
    panel.get_by_role("slider", name="Layer frame", exact=True).fill("1")
    assert panel.get_by_role("slider", name="Layer frame", exact=True).input_value() == "1"
    panel.get_by_text("Open field dashboard").click()
    board = page.get_by_role("dialog", name="Field dashboard")
    times = board.get_by_label("Panel frame")
    assert times.count() == 2
    assert times.first.input_value() != times.last.input_value()
    board.get_by_text("View templates", exact=False).click()
    board.get_by_label("Template name").fill("Heating cycle")
    board.get_by_text("Save template", exact=True).click()
    times.last.fill("1")
    board.get_by_text("Apply template", exact=True).click()
    assert times.last.input_value() == "0"


@pytest.mark.parametrize("name,action", [
    ("Electromagnetic loudspeaker", "response"),
    ("Taipei-inspired tuned mass tower", "response"),
    ("Coaxial magnetic gear", "rotor startup"),
    ("Regenerative brake dynamometer", "rotor startup"),
    ("Wireless charging coupler", None),
    ("Adaptive telescope mirror", None),
])
def test_cad_assembly_playback(page, name, action):
    """Only driven oscillators and shafts have a physical playback control."""
    from urllib.parse import quote

    page.goto(url + "&example=" + quote(name))
    page.locator('.cad[data-reference="ready"]').wait_for()
    page.locator(".bar .primary").click()
    page.locator('[data-result-field="Displacement"]').wait_for(timeout=60000)
    page.get_by_role("button", name="Deformation", exact=True).click()
    canvas = page.locator(".plots3 canvas").first
    part = canvas.evaluate("c => c.toDataURL()")
    page.get_by_role("checkbox", name="Show surrounding assembly", exact=True).check()
    page.wait_for_function(
        "part => document.querySelector('.plots3 canvas').toDataURL() !== part", arg=part, timeout=10000,
    )
    tab = page.get_by_role("tab", name="Motion", exact=True)
    if action is None:
        page.locator(".shape-controls").get_by_text("Static", exact=True).wait_for()
        action = "deformation"
    tab.click()
    canvas = page.locator(".plots3 canvas").first
    initial = canvas.evaluate("c => c.toDataURL()")
    page.get_by_role("button", name="Play " + action, exact=True).click()
    page.wait_for_function(
        "initial => document.querySelector('.plots3 canvas').toDataURL() !== initial", arg=initial, timeout=10000,
    )
    page.get_by_role("button", name="Pause " + action, exact=True).click()

@pytest.mark.parametrize("part,control", [
    ("tractioncore", "Phase current"), ("windwheel", "Wind speed"), ("blisk", "Vane exit angle"),
])
def test_machine_from_empty_domain(page, part, control):
    page.goto(url + "&example=Blank%20volume")
    page.get_by_label("Fitted solid", exact=True).select_option(part)
    page.locator("[data-view=physics]").click()
    page.get_by_label(control, exact=True).wait_for()
    page.locator(".bar .primary").click()
    page.locator('[data-result-field="Displacement"]').wait_for(timeout=90000)
    page.get_by_role("tab", name="Measure", exact=True).click()
    page.locator(".measurement-source").filter(has_text="Structural FEM").first.wait_for()


def test_surface_drive_without_hardware(page):
    """Apply a load model to a user-defined domain without using a gallery assembly."""
    page.goto(url + "&example=Blank%20volume")
    page.locator("[data-view=physics]").click()
    page.get_by_role("button", name="Change physics").click()
    page.get_by_role("group", name="Available physics").get_by_role("button", name="Solid mechanics").click()
    fields = page.get_by_role("region", name="Selected fields")
    assert not page.get_by_label("Load model", exact=True).count()
    choose_engineering_model(page, "pmDrive")
    expect(page.locator(".active-model")).to_have_attribute("data-analysis", "pmDrive")
    assert "Motor torque" in fields.inner_text()
    page.get_by_label("Phase current", exact=True).wait_for()
    assert not page.get_by_label("Traction", exact=True).count()
    page.get_by_label("Loaded face", exact=True).wait_for()
    fields.locator("summary").filter(has_text="Motor torque · Analytical").wait_for()
    fields.locator("summary").filter(has_text="Winding temperature · Lumped").wait_for()
    page.get_by_text("Coupling map", exact=True).first.click()
    page.get_by_text("Electromagnetic torque · N·m", exact=True).wait_for()
    choose_engineering_model(page, "swirlDrive")
    assert not page.get_by_label("Axial exit speed", exact=True).count()
    assert not page.get_by_label("Phase current", exact=True).count()
    choose_engineering_model(page, "rotation")
    assert not page.get_by_label("Loaded face", exact=True).count()


def test_rotor_on_user_domain(page):
    """Drive an ordinary solid from a guide vane solve without loading a fitted assembly."""
    page.goto(url + "&example=Blank%20volume")
    page.locator("[data-view=physics]").click()
    page.get_by_role("button", name="Change physics").click()
    page.get_by_role("group", name="Available physics").get_by_role("button", name="Solid mechanics").click()
    loads = page.locator(".active-model")
    choose_engineering_model(page, "axialStage")
    warning = page.get_by_text("Guide vanes require equal", exact=False)
    loads.hover()
    help_box = page.get_by_role("status", name="Context help")
    expect(help_box).to_contain_text("stationary vanes")
    expect(page.locator(".studio-status:visible")).to_contain_text("Check model")
    warning.wait_for()
    help_bounds = help_box.bounding_box()
    assert help_bounds["y"] + help_bounds["height"] <= warning.bounding_box()["y"]
    assert warning.evaluate("el => el.scrollHeight <= el.clientHeight + 1")
    page.get_by_role("button", name="Review physics").click()
    review = page.get_by_role("dialog", name="Physics review")
    review.get_by_role("button", name="Error · Guide vanes require equal").click()
    for label, length in (("Size x", "8 mm"), ("Size y", "8 mm"), ("Depth", "2 mm")):
        size = page.get_by_label(label, exact=True)
        size.fill(length)
        size.press("Enter")
    page.locator("[data-view=materials]").click()
    modulus = page.get_by_label("Young modulus", exact=True)
    modulus.fill("205 GPa")
    modulus.press("Enter")
    page.locator("[data-view=physics]").click()
    expect(loads).to_have_attribute("data-analysis", "axialStage")
    assert not warning.count()
    page.get_by_label("Gas mass flow", exact=True).fill("0.001")
    page.get_by_label("Gas mass flow", exact=True).press("Enter")
    page.get_by_role("button", name="Prescribed speed", exact=True).click()
    assert "Fixed speed" in page.locator(".selected-fields").inner_text()
    page.locator(".bar .primary").click()
    page.locator('[data-result-field="Displacement"]').wait_for(timeout=90000)


def test_coupled_wall_material_inputs(page):
    page.goto(url + "&example=Blank%20volume")
    page.locator("[data-view=physics]").click()
    page.get_by_role("button", name="Change physics").click()
    page.get_by_role("group", name="Available physics").get_by_role("button", name="3D fluid flow").click()
    choose_engineering_model(page, "sliding")
    density = page.get_by_label("Fluid density", exact=True)
    density.fill("850 kg/m³")
    density.press("Enter")
    page.locator("[data-view=materials]").click()
    assert page.get_by_label("Fluid density", exact=True).input_value() == "850"
    assert not page.get_by_label("Region drag", exact=True).count()


def test_fitted_boundary_inspection(page):
    """Reveal the underside winding from above and distinguish it from the support."""
    page.goto(url + "&example=Wireless%20charging%20coupler")
    page.locator("[data-view=physics]").click()
    load = page.locator('.cad-contact[data-face="z_min"]')
    clamp = page.locator('.cad-contact[data-face="y_min"]')
    assert load.inner_text() == "Mean axial force"
    assert clamp.inner_text() == "Fixed"
    canvas = page.locator(".cad canvas").first
    initial = canvas.evaluate("el => el.toDataURL()")
    load.hover()
    highlighted = canvas.evaluate("el => el.toDataURL()")
    assert highlighted != initial
    load.click()
    current = page.get_by_label("Primary current", exact=True)
    page.wait_for_function("el => document.activeElement === el", arg=current.element_handle())
    page.get_by_label("Coil gap", exact=True).hover()
    assert canvas.evaluate("el => el.toDataURL()") == highlighted
    clamp.hover()
    assert canvas.evaluate("el => el.toDataURL()") not in (initial, highlighted)
    page.mouse.move(1, 1)
    page.evaluate("document.activeElement.blur()")
    assert canvas.evaluate("el => el.toDataURL()") == initial


def test_physics_review(page):
    """Review a load, jump to its actual control and follow the changed shaft model."""
    page.set_viewport_size({"width": 1024, "height": 720})
    page.goto(url + "&example=Jet%20turbine%20rotor")
    page.locator("[data-view=physics]").click()
    review = page.get_by_role("button", name="Review physics")
    sheet = page.locator("dialog .physics-review")
    review.click()
    assert sheet.evaluate("s => s.scrollWidth <= s.clientWidth")
    assert "Shaft dynamics" in sheet.inner_text()
    assert "Blade surfaces" in sheet.inner_text()
    sheet.get_by_role("button", name="Gas mass flow").click()
    expect(page.get_by_label("Gas mass flow", exact=True)).to_be_focused()
    page.get_by_role("button", name="Prescribed speed", exact=True).click()
    review.click()
    assert "Shaft drag" not in sheet.inner_text()
    assert "Fixed speed" in sheet.inner_text()
    assert "Prescribed" in sheet.locator(".review-line").filter(has_text="Rotor speed (rpm)").inner_text()
    page.keyboard.press("Escape")
    assert not sheet.count()

    page.goto(url.split("?")[0] + "?example=Current%20bottleneck")
    page.locator("[data-view=physics]").click()
    review.click()
    assert "Joule heating" in sheet.inner_text()
    assert "2 V" in sheet.get_by_role("region", name="Loads and boundaries").inner_text()
    page.keyboard.press("Escape")
    page.get_by_role("button", name="Current to Heat via Joule heating").click()
    review.click()
    assert "Joule heating" not in sheet.inner_text()


def test_fitted_physics_switch(page):
    """Change equations on a fitted solid, swap contacts, solve and restore the drive."""
    page.set_default_timeout(45000)
    page.goto(url + "&example=Jet%20turbine%20rotor")
    page.locator("[data-view=physics]").click()
    panel = page.locator(".studio-inspector:visible")
    change = panel.get_by_role("button", name="Change physics")
    change.click()
    assert not panel.get_by_role("button", name="3D fluid flow").count()
    panel.get_by_role("button", name="Joule heating", exact=True).click()
    panel.get_by_role("button", name="Heat to Elasticity").click()
    panel.get_by_role("button", name="Boundaries").click()
    panel.get_by_role("button", name="Shaft bore", exact=True).first.click()
    assert "Shaft bore" in panel.locator('[data-condition="terminal"]').inner_text()
    assert "Blade tips" in panel.locator('[data-condition="ground"]').inner_text()
    assert not panel.get_by_text("Reset surfaces").count()
    page.locator(".bar .primary").click()
    page.locator("[data-view=result][aria-pressed=true]").wait_for()
    panel.get_by_role("button", name="Deformation", exact=True).wait_for()
    page.locator("[data-view=physics]").click()
    panel.get_by_role("button", name="Model", exact=True).click()
    change.click()
    panel.get_by_role("button", name="Solid mechanics", exact=True).click()
    expect(panel.locator(".active-model")).to_have_attribute("data-analysis", "axialStage")
    panel.get_by_text("Coupling map", exact=True).click()
    swirl = panel.get_by_role("button", name="Stator to Rotor")
    swirl.click()
    expect(panel.locator(".active-model")).to_have_attribute("data-analysis", "swirlDrive")
    swirl.click()
    expect(panel.locator(".active-model")).to_have_attribute("data-analysis", "axialStage")


@pytest.mark.parametrize("volume", [True, False])
def test_workspace_library(page, tmp_path, volume):
    """Reuse a saved display after changing the palette and reopening an archive."""
    page.set_default_timeout(45000)
    base = url.split("?")[0]
    page.goto(url + "&example=Thermal%20vias" if volume else base + "?example=Twin%20heaters")
    toggle = page.get_by_role("button", name="Model tree", exact=True)
    toggle.click()
    tree = page.locator(".model-tree")
    tree.locator("summary", has_text="Study setups").click()
    tree.get_by_label("Name study setup").fill("Baseline")
    tree.get_by_label("Save study setup").click()
    tree.locator("summary", has_text="Selection rules").click()
    tree.get_by_label("Match parts by").select_option("op")
    tree.get_by_label("Selection value").select_option("layer")
    tree.get_by_label("Name selection rule").fill("Material regions")
    tree.get_by_label("Save selection rule").click()
    if volume:
        page.locator("[data-view=physics]").click()
        page.get_by_role("button", name="Boundaries", exact=True).click()
        page.get_by_label("Name surface", exact=True).fill("Anchor")
        page.get_by_label("Save surface", exact=True).click()
    page.locator(".bar .primary" if volume else "#solve").click()
    page.locator('[data-result-field="Temperature"]').first.wait_for()
    page.locator("#plot-settings .plot-colors > summary").click()
    palette = page.get_by_label("Palette" if volume else "Color map", exact=True)
    palette.select_option("Gray")
    tree.get_by_label("Name plot group").fill("Grayscale")
    tree.get_by_label("Save plot group").click()
    palette.select_option("Thermal")
    tree.get_by_role("button", name="Grayscale", exact=True).click()
    expect(palette).to_have_value("Gray")
    with page.expect_download() as save:
        page.get_by_title("Save 3D project" if volume else "Save project", exact=True).click()
    file = tmp_path / "library.ofem"
    save.value.save_as(file)
    payload = json.loads(gzip.decompress(file.read_bytes()))
    library = payload["state"]["library"]
    assert library["setups"][0]["name"] == "Baseline"
    assert library["rules"][0]["name"] == "Material regions"
    if volume:
        assert library["surfaces"][0]["name"] == "Anchor"
    page.goto(base)
    page.locator("input[type=file]").first.set_input_files(file)
    page.locator('[data-result-field="Temperature"]').first.wait_for()
    toggle.click()
    tree.get_by_role("button", name="Grayscale", exact=True).wait_for()
    tree.locator("summary", has_text="Study setups").click()
    tree.get_by_role("button", name="Baseline", exact=True).click()
    page.locator("[data-view=study][aria-pressed=true]").wait_for()


def test_rotating_heat_coupling(page):
    """Build the blade study from an empty domain and keep heat when changing gas loads."""
    page.set_default_timeout(60000)
    page.goto(url + "&example=Blank%20volume")
    page.get_by_label("Fitted solid", exact=True).select_option("blisk")
    page.locator("[data-view=physics]").click()
    panel = page.locator(".studio-inspector:visible")
    panel.get_by_text("Coupling map", exact=True).click()
    panel.get_by_role("button", name="Heat to Elasticity").click()
    power = panel.get_by_label("Heat generation", exact=True)
    power.fill("10000")
    power.press("Enter")
    gas = panel.get_by_role("button", name="Gas to Rotor via Angular momentum")
    gas.click()
    expect(panel.locator(".active-model")).to_have_attribute("data-analysis", "rotation")
    gas.click()
    expect(panel.locator(".active-model")).to_have_attribute("data-analysis", "swirlDrive")
    panel.get_by_role("button", name="Stator to Rotor").click()
    expect(panel.locator(".active-model")).to_have_attribute("data-analysis", "axialStage")
    page.locator(".bar .primary").click()
    page.locator("[data-view=result][aria-pressed=true]").wait_for()
    select_plot_field(page, "Temperature")
    page.locator('[data-result-field="Temperature"]').first.wait_for()
    select_plot_field(page, "Von Mises stress")
    page.locator('[data-result-field="Von Mises stress"]').first.wait_for()


def test_parametric_design(*, page, tmp_path):
    """Build, mesh and reopen a patterned plate without retaining stale geometry."""
    pytest.importorskip("gmsh")
    pytest.importorskip("OptiFEM.cad_import")
    page.goto(url + "&example=Blank%20volume")
    page.get_by_role("button", name="Assembly", exact=True).click()
    panel = page.get_by_role("region", name="STEP inspection")
    panel.get_by_text("Parametric design", exact=False).first.click()
    panel.get_by_role("button", name="Build & inspect").click()
    panel.get_by_text("1 solid · No repairs").wait_for(timeout=30000)
    panel.get_by_label("Solid 1 material", exact=True).select_option(label="Copper")
    panel.get_by_role("button", name="Generate tetrahedra").click()
    panel.get_by_label("STEP surface triangles").wait_for(timeout=45000)
    with page.expect_download() as saved:
        panel.get_by_role("button", name="Save design").click()
    path = tmp_path / "plate.json"
    saved.value.save_as(path)
    panel.get_by_role("button", name="Remove", exact=True).click()
    assert not panel.get_by_label("STEP surface triangles").count()
    panel.get_by_label("Design file").set_input_files(path)
    panel.get_by_text("1 solid · No repairs").wait_for(timeout=30000)
    assert panel.get_by_role("button", name="2 · Cylinder").count() == 1


@pytest.mark.parametrize("volume", [False, True])
def test_workspace_tabs(page, volume):
    page.set_default_timeout(45000)
    query = "volume&example=Jet%20turbine%20rotor" if volume else "example=Current%20bottleneck"
    page.goto(url.split("?")[0] + "?" + query)
    nav = page.get_by_role("group", name="Workspace", exact=True)
    nav.get_by_role("button", name="Geometry", exact=True).wait_for()
    for width in (1024, 1440):
        page.set_viewport_size({"width":width, "height":900})
        assert nav.evaluate("el=>el.scrollWidth<=el.clientWidth+1 && el.scrollHeight<=el.clientHeight+1")
        labels = nav.locator("button[data-view] > span:visible").all_inner_texts()
        assert labels[:6] == ["Geometry", "Materials", "Physics", "Mesh", "Study", "Results"]
    for mode in ("Materials", "Geometry", "Physics"):
        nav.get_by_role("button", name=mode, exact=True).click()
        expect(nav.locator('button[data-view][aria-pressed=true]')).to_have_accessible_name(mode)
        page.locator(f'.studio-inspector[data-mode="{mode}"]').wait_for()
        assert not page.locator(".studio-inspector > .workspace-sections").count()
    calculation = page.locator(".calculation").first
    calculation.locator("summary").click()
    assert calculation.locator(".calculation-formula").is_visible()
    if volume:
        loads = page.locator(".inspector-card:has(.load-list) > summary")
        expect(loads).to_contain_text("Loads & constraints")
        loads.hover()
        expect(page.locator(".context-help:visible")).to_contain_text("loads and constraints")
        loads.click()
        expect(page.locator(".load-list")).not_to_be_visible()
        loads.click()
        page.locator(".load-list").get_by_role("button", name="Gas thrust and torque").click()
        page.locator('[data-field="surface-load"]:focus').wait_for()
        expect(page.locator(".physics-loads")).to_have_count(0)
        expect(page.locator(".engineering-inputs > summary")).to_be_visible()
    nav.get_by_role("button", name="Study", exact=True).click()
    nav.get_by_role("button", name="Mesh", exact=True).click()
    page.locator('.studio-inspector[data-mode="Mesh"]').wait_for()
    nav.get_by_role("button", name="Study", exact=True).click()
    sequence = page.locator(".solve-sequence").filter(has_text="What will run")
    expect(sequence.locator("ol")).not_to_be_visible()
    sequence.locator("summary").first.click()
    expect(sequence.locator("ol")).to_be_visible()


def test_fixed_bimorph_load(page):
    page.goto(url + "&example=Piezoelectric%20bimorph")
    page.locator("[data-view=physics]").click()
    page.locator(".load-list").get_by_role("button", name="Clamp").click()
    clamp = page.locator('[data-field="Clamp"]:focus')
    expect(clamp).to_contain_text("Fixed by the bimorph model")


@pytest.mark.parametrize("query", ["?example=Twin%20heaters", "?volume&example=Thermal%20vias", "?volume&example=Coaxial%20magnetic%20gear"])
def test_coupled_field_authoring(page, query, tmp_path):
    """Add an equation to a real native solve and plot it through the ordinary field selector."""
    page.set_default_timeout(20000)
    page.goto(url.split("?")[0] + query)
    page.locator(".bar .primary").click()
    page.locator("[data-result-field]:visible").first.wait_for(timeout=90000)
    page.locator(".studio-navigation [data-view=physics]").click()
    if "gear" in query:
        page.get_by_role("button", name="Edit coupled fields").click()
        expect(page.locator(".coupled-stages")).to_contain_text("NonlocalStress")
    else:
        page.locator("summary").filter(has_text="Coupled fields").first.click()
        page.get_by_role("button", name="Connect fields").click()
    page.get_by_role("button", name="Add stage").click()
    source = page.get_by_label("Source field 1", exact=True)
    name = "Displacement" if "gear" in query else "Temperature"
    source.select_option(value=source.locator("option").filter(has_text=name).first.get_attribute("value"))
    page.get_by_label("Variable", exact=True).fill("sensor")
    page.get_by_role("button", name="Save stage").click()
    page.get_by_role("button", name="Apply coupled fields").click()
    page.get_by_role("button", name="Review physics").click()
    review = page.get_by_role("dialog")
    review.get_by_text(name + " → sensor", exact=True).wait_for()
    review.get_by_text("Mean sensor (" + ("nm" if "gear" in query else "K") + ")", exact=True).wait_for()
    page.keyboard.press("Escape")
    page.locator(".bar .primary").click()
    field = page.get_by_role("combobox", name="3D field" if "volume" in query else "Field", exact=True)
    option = field.locator("option").filter(has_text="sensor")
    field.select_option(value=option.get_attribute("value", timeout=60000))
    page.locator('[data-result-field="sensor"]:visible').first.wait_for()

    with page.expect_download() as save:
        page.get_by_title("Save 3D project" if "volume" in query else "Save project", exact=True).click()
    path = tmp_path / "coupled.ofem"
    save.value.save_as(path)
    archive = json.loads(gzip.decompress(path.read_bytes()))
    assert archive["model"]["fieldSystem"]["stages"][-1][0]["inputs"][0]["field"] == name
    page.goto(url.split("?")[0])
    page.locator("input[type=file]").first.set_input_files(path)
    page.locator(".studio-navigation [data-view=physics]").click()
    page.get_by_role("button", name="Edit coupled fields").click()
    page.get_by_role("button", name="Edit stage 2" if "gear" in query else "Edit stage 1").click()
    expect(page.get_by_label("Variable", exact=True)).to_have_value("sensor")


def test_field_stages_before_solve(page, tmp_path):
    """Build a two-stage chain before solving and guard against dangling dependencies."""
    page.goto(url.split("?")[0] + "?example=Twin%20heaters")
    page.locator(".studio-navigation [data-view=physics]").click()
    page.locator("summary").filter(has_text="Coupled fields").first.click()
    page.get_by_role("button", name="Connect fields").click()
    for source, output in [("Temperature", "sensor"), ("sensor", "filtered")]:
        page.get_by_role("button", name="Add stage").click()
        selector = page.get_by_label("Source field 1", exact=True)
        selector.select_option(value=selector.locator("option").filter(has_text=source).first.get_attribute("value"))
        page.get_by_label("Variable", exact=True).fill(output)
        page.get_by_role("button", name="Save stage").click()
    for layout in ("Connections", "Table", "Steps"):
        page.get_by_role("button", name=layout, exact=True).click()
        expect(page.locator(".coupled-stages")).to_contain_text("filtered")
        assert page.locator(".coupled-stages").evaluate("e => e.scrollWidth <= e.clientWidth")
    page.get_by_role("button", name="Refine stage 2").click()
    page.get_by_label("Stage time model").select_option("time")
    page.locator(".stage-clock input").last.fill("2")
    page.get_by_role("button", name="Remove stage 1").click()
    page.get_by_text("filtered needs sensor", exact=False).wait_for()
    page.get_by_role("button", name="Apply coupled fields").click()
    page.locator(".bar .primary").click()
    field = page.get_by_role("combobox", name="Field", exact=True)
    field.select_option(value=field.locator("option").filter(has_text="filtered").get_attribute("value", timeout=60000))
    page.locator('[data-result-field="filtered"]:visible').first.wait_for()

    with page.expect_download() as save:
        page.get_by_title("Save project", exact=True).click()
    path = tmp_path / "transient.ofem"
    save.value.save_as(path)
    page.goto(url.split("?")[0])
    page.locator("input[type=file]").first.set_input_files(path)
    page.locator('[data-result-field="filtered"]:visible').first.wait_for()
    page.locator(".studio-navigation [data-view=physics]").click()
    page.get_by_role("button", name="Edit coupled fields").click()
    expect(page.get_by_label("Stage time model")).to_have_value("time")
    expect(page.get_by_role("button", name="Refine stage 2")).to_have_attribute("aria-pressed", "true")


@pytest.mark.parametrize("example,recipe,output", [
    ("Diffusion%20relay", "Pump · 1", "Signal"),
    ("Jet%20turbine%20rotor", "Stress average", "NonlocalStress"),
    ("Coaxial%20magnetic%20gear", "Stress average", "NonlocalStress"),
    ("EV%20traction%20motor", "Stress average", "NonlocalStress"),
    ("EV%20battery%20module%20busbar", "Temperature rise", "TemperatureRise"),
])
def test_rebuild_example_stage(page, example, recipe, output, tmp_path):
    """A fresh user-created stage can replace the catalog stage before solving."""
    planar = output == "Signal"
    page.goto(url.split("?")[0] + ("?example=" if planar else "?volume&example=") + example)
    page.locator(".studio-navigation [data-view=physics]").click()
    page.get_by_role("button", name="Edit coupled fields").click()
    page.get_by_role("button", name="Remove stage 1").click()
    page.get_by_role("button", name=recipe).click()
    if planar:
        editor = page.get_by_role("dialog")
        editor.get_by_label("Variable", exact=True).fill(output)
        editor.get_by_label("Gain 1").fill("22000")
        editor.get_by_text("Coefficients & materials", exact=True).click()
        editor.get_by_label("D · diffusion", exact=True).fill("2e-9")
        editor.get_by_label("a · reaction", exact=True).fill("1700")
        editor.locator("summary").filter(has_text="Boundary conditions").click()
        for side in ("−X", "+X", "−Y", "+Y"):
            editor.get_by_label("Boundary condition " + side, exact=True).select_option("fixed")
    expect(page.get_by_label("Variable", exact=True)).to_have_value(output)
    page.get_by_role("button", name="Save stage").click()
    page.get_by_role("button", name="Apply coupled fields").click()
    with page.expect_download() as save:
        page.get_by_title("Save project" if planar else "Save 3D project", exact=True).click()
    path = tmp_path / "rebuilt.ofem"
    save.value.save_as(path)
    rebuilt = json.loads(gzip.decompress(path.read_bytes()))["model"]
    catalog = json.loads((Path(__file__).parents[1] / "frontend/src/generated-examples.json").read_text())
    assert rebuilt["fieldSystem"] == catalog[rebuilt["name"]]["model"]["fieldSystem"]
    page.locator(".bar .primary").click()
    field = page.get_by_role("combobox", name="Field" if planar else "3D field", exact=True)
    option = field.locator("option").filter(has_text=output)
    field.select_option(value=option.get_attribute("value", timeout=90000))
    page.locator(f'[data-result-field="{output}"]:visible').first.wait_for()


def test_motor_field_picker(page):
    """Choose a vector-backed motor field before a first solve."""
    page.goto(url.split("?")[0] + "?example=Wound%20rotor%20motor")
    page.locator(".studio-navigation [data-view=physics]").click()
    page.locator("summary").filter(has_text="Coupled fields").first.click()
    page.get_by_role("button", name="Connect fields").click()
    picker = page.locator(".field-picker")
    for layout in ("List", "Cards", "Table"):
        picker.get_by_role("button", name=layout + " view").click()
        expect(picker.locator(".picker-options button")).to_have_count(7)
        assert picker.evaluate("e => e.scrollWidth <= e.clientWidth")
    picker.get_by_label("Search model fields").fill("N/m³")
    expect(picker.locator(".picker-options button")).to_have_count(1)
    picker.get_by_role("button", name="Lorentz force · N/m³").click()
    expect(page.get_by_label("Source field 1").locator("option:checked")).to_contain_text("Lorentz force")
    page.get_by_role("button", name="Save stage").click()
    page.get_by_role("button", name="Apply coupled fields").click()
    page.locator(".bar .primary").click()
    page.get_by_role("combobox", name="Field", exact=True).locator("option").filter(has_text="response").wait_for(
        state="attached", timeout=60000
    )

@pytest.mark.parametrize("name,kind", [("Centrifugal rotor", "rotation"), ("Swirl-driven turbine", "swirlDrive")])
def test_rotor_examples(page, name, kind):
    page.goto(url + "&example=" + name.replace(" ", "%20"))
    page.locator("[data-view=physics]").click()
    expect(page.locator(".active-model")).to_have_attribute("data-analysis", kind)
    assert not page.locator(".engineering-library, .model-choice").count()
    assert not page.get_by_label("Vane exit angle", exact=True).count()
    expect(page.get_by_label("Inlet swirl", exact=True)).to_have_count(int(kind == "swirlDrive"))
    page.locator(".load-list").get_by_role("button", name="Centrifugal load").click()
    expect(page.get_by_label("Shaft speed" if kind == "rotation" else "Rotor density", exact=True)).to_be_focused()


@pytest.mark.parametrize("example,body", [("Faceted aircraft scatterer", "Aircraft"), ("Motorcycle wind tunnel", "Motorcycle")])
def test_embedded_geometry_actions(page, example, body):
    """Exercise the actual disclosure and pointer events used for fitted objects."""
    page.goto(url + "&example=" + example)
    panel = page.locator(".studio-inspector:visible").first
    obj = panel.locator(".fitted-object")
    obj.get_by_role("button", name="Hide " + body).click()
    obj.get_by_role("button", name="Show " + body).click()
    obj.get_by_role("button", name="Exclude").click()
    obj.get_by_role("button", name="Include").click()
    obj.get_by_role("button", name="Replace").click()
    obj.get_by_role("button", name="Box", exact=True).click()
    panel.get_by_role("button", name="Duplicate", exact=True).wait_for()
    page.get_by_role("button", name="Undo", exact=True).first.click()
    obj.get_by_role("button", name="Remove", exact=True).click()
    obj.wait_for(state="detached")
    panel.get_by_role("button", name="Add", exact=True).wait_for()
