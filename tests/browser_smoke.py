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
        page = browser.new_page(locale="nl-NL")
        assert page.evaluate("(1.5).toLocaleString()") == "1,5"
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
        search.fill("Current bottleneck")
        page.locator(".home-grid .model").click()
        assert page.locator("footer .node-count").inner_text() == "— nodes"
        assert page.locator("footer .element-count").inner_text() == "— triangles"
        page.locator("[data-view=mesh]").click()
        density = page.get_by_role("group", name="Mesh density")
        quality = page.get_by_role("region", name="Mesh quality")
        assert density.locator("[aria-pressed=true]").inner_text() == "Fine"
        quality.get_by_text("3,072", exact=True).wait_for()
        density.get_by_text("Normal", exact=True).click()
        quality.get_by_text("768", exact=True).wait_for()
        assert page.get_by_label("Resolution", exact=True).input_value() == "24"
        assert quality.locator(".quality-bars span").count() == 10
        assert "Triangles" in quality.inner_text()
        assert not page.get_by_role("button", name="Generate mesh").count()
        density.get_by_text("Fine", exact=True).click()
        quality.get_by_text("3,072", exact=True).wait_for()
        page.locator("[data-view=design]").click()
        help_box = page.locator("footer").get_by_role("status", name="Context help")
        page.locator(".work-modes [data-view=physics]").hover()
        assert "boundary conditions" in help_box.inner_text()
        assert page.locator("main").bounding_box()["y"] + page.locator("main").bounding_box()["height"] <= help_box.bounding_box()["y"] + 1
        page.get_by_role("button", name="Parameters", exact=True).click()
        dialog = page.locator("dialog[open]")
        dialog.locator("textarea").focus()
        assert "one value per line" in dialog.get_by_role("status", name="Context help").inner_text()
        page.keyboard.press("Escape")
        page.locator(".work-modes [data-view=physics]").click()
        assert not page.get_by_role("group", name="Canvas tools").count()
        equations = page.get_by_role("region", name="Governing equations")
        assert "σ|∇V|²" in equations.inner_text()
        assert not page.get_by_role("button", name="Add physics", exact=True).count()
        workspace = page.locator(".work2:visible")
        assert workspace.get_attribute("data-physics") == "joule"
        joule_color = workspace.evaluate("el => getComputedStyle(el).getPropertyValue('--accent')")
        choices = page.get_by_role("group", name="Available physics")
        assert "Temperature T" in equations.inner_text()
        choices.get_by_role("button", name="Replace DC conduction with Electrostatics").click()
        assert workspace.get_attribute("data-physics") == "coupled"
        assert page.locator(".studio-bar").get_attribute("data-physics") == "coupled"
        assert workspace.evaluate("el => getComputedStyle(el).getPropertyValue('--accent')") != joule_color
        assert "ε∇V" in equations.inner_text() and "σ|∇V|²" not in equations.inner_text()
        choices.get_by_role("button", name="Replace Electrostatics with DC conduction").click()
        choices.get_by_role("button", name="Optical modes").press("Space")
        assert "∇×∇×E" in equations.inner_text()
        page.get_by_role("button", name="Remove Optical modes").click()
        assert "∇×∇×E" not in equations.inner_text()
        page.get_by_text("DC current → Joule heat", exact=True).click()
        assert "σ|∇V|²" not in equations.inner_text()
        page.locator(".physics-sections").get_by_role("button", name="Boundaries", exact=True).click()
        page.locator(".physics-sections button[aria-pressed=true]:has-text('Boundaries')").wait_for()
        edges = page.get_by_role("group", name="Domain edge")
        edges.get_by_role("button", name="Bottom").click()
        assert page.locator(".face:visible").count() == 2
        assert "∇T" in equations.inner_text()
        edges.get_by_role("button", name="All").click()
        assert page.locator(".face:visible").count() == 8
        page.locator(".work-modes [data-view=design]").click()
        page.locator(".model2 .tree").get_by_text("Neck", exact=True).click()
        library = page.get_by_role("button", name="Material library", exact=True)
        manager = page.get_by_role("dialog")
        library.click()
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
        assert "150 S/m" in page.locator(".model2 .inspector").inner_text()
        assert not page.locator(".model2 .inspector input").count()
        assign_copy = page.get_by_role("combobox", name="Assign a copy")
        assign_copy.select_option(label="Test conductor")
        assert "151 S/m" in page.locator(".model2 .inspector").inner_text()
        page.get_by_role("button", name="Undo", exact=True).click()
        regions.get_by_role("button", name="Neck").click()
        assert "150 S/m" in page.locator(".model2 .inspector").inner_text()
        regions.get_by_role("button", name="Left contact").click(modifiers=["Shift"])
        assert regions.locator("[aria-pressed=true]").count() == 2
        regions.get_by_role("button", name="Neck").click()
        page.locator("[data-view=design]").click()
        page.get_by_label("Promote dimension to parameter").select_option(index=3)
        page.locator("#solve").click()
        page.locator(".work-modes [data-view=result][aria-pressed=true]").wait_for(timeout=30000)
        fields = page.get_by_role("group", name="Field", exact=True)
        assert not page.get_by_role("combobox", name="Field", exact=True).count()
        fields.get_by_role("button", name="Potential").click()
        assert "Potential" in fields.locator("[aria-pressed=true]").inner_text()
        assert "Auto · Ocean" in page.locator(".palette option:checked").inner_text()
        domain = page.locator(".domain-range").inner_text()
        page.get_by_role("button", name="Plot settings", exact=True).click()
        settings = page.get_by_role("dialog", name="Plot settings")
        assert settings.locator(".number > div > small").all_inner_texts() == ["V", "V"]
        settings.get_by_label("Minimum", exact=True).fill("-1.5")
        settings.get_by_label("Maximum", exact=True).focus()
        assert page.locator(".domain-range").inner_text() == domain
        settings.get_by_role("button", name="Auto range").click()
        page.keyboard.press("Escape")
        fields.get_by_role("button", name="Temperature").click()
        assert "Auto · Thermal" in page.locator(".palette option:checked").inner_text()
        canvas = page.locator("#canvas")
        bounds = canvas.bounding_box()
        probe_tool = page.get_by_role("button", name="Place probe", exact=True)
        coordinate = page.locator(".probe-location input").first
        initial_x = coordinate.input_value()
        target = {"x": bounds["width"] * 0.62, "y": bounds["height"] * 0.5}
        canvas.click(position=target)
        assert coordinate.input_value() == initial_x
        probe_tool.click()
        canvas.click(position=target)
        assert probe_tool.get_attribute("aria-pressed") == "false"
        placed_x = coordinate.input_value()
        assert placed_x != initial_x
        canvas.click()
        assert coordinate.input_value() == placed_x
        page.get_by_text("Draw path", exact=True).click()
        bounds = canvas.bounding_box()
        for horizontal, vertical in [(0.35, 0.4), (0.5, 0.5), (0.65, 0.4)]:
            canvas.click(position={"x": bounds["width"] * horizontal, "y": bounds["height"] * vertical})
        path_label = page.locator(".profile header small").first.inner_text()
        assert "µm" in path_label
        with TemporaryDirectory() as folder:
            with page.expect_download() as save:
                page.get_by_title("Save project", exact=True).click()
            destination = Path(folder) / "path.ofem"
            save.value.save_as(destination)
            page.goto(url.split("?")[0])
            page.locator("input[type=file]").first.set_input_files(destination)
            page.locator(".profile .graph").wait_for()
            assert page.locator(".profile header small").first.inner_text() == path_label
        page.locator(".work-modes [data-view=study]").click()
        assert "Study setup" not in page.locator(".model2").inner_text()
        assert "Study settings" not in page.locator(".model2").inner_text()
        page.get_by_text("Parameter slider", exact=True).click()
        page.get_by_label("Adjust parameter").press("ArrowLeft")
        page.get_by_text("Solve on apply", exact=True).click()
        page.get_by_text("Apply and solve", exact=True).click()
        page.locator(".plots.paired").wait_for(timeout=30000)
        assert page.locator(".plots.paired canvas").count() == 2
        page.goto(url.split("?")[0])
        for example, button in (("Drifting plume", "#solve.primary"), ("Thermal vias", ".bar .primary")):
            search.fill(example)
            page.locator(".home-grid .model").click()
            equations.wait_for()
            bar = page.locator("header.studio-bar")
            assert bar.locator(".dimension").inner_text() == ("3D" if example == "Thermal vias" else "2D")
            assert bar.get_by_role("button", name="Workspace home").count() == 1
            for width in (320, 390, 800, 1366):
                page.set_viewport_size({"width": width, "height": 800})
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
                for action in ("Open", "Save", "Examples", "Switch theme"):
                    assert bar.get_by_role("button", name=action, exact=True).is_visible()
            for destination in ("Geometry", "Physics", "Materials", "Mesh", "Study", "Results", "Checks"):
                assert page.get_by_role("button", name=destination, exact=True).count() == 1, destination
            assert not page.locator(".model-rail, .inspect-button, [title='Add tab'], [title='Reset view']").count()
            assert page.locator("[data-view=result]").is_disabled()
            assert ("b·∇" if example == "Drifting plume" else "∇T") in equations.inner_text()
            assert not page.locator("[data-view=settings], .edit-material").count()
            if example == "Thermal vias":
                solid_canvas = page.locator('canvas[aria-label="3D model"][aria-busy="false"]')
                move_tool = page.get_by_role("button", name="Move", exact=True)
                solid_canvas.click()
                assert move_tool.get_attribute("aria-pressed") == "true"
                assert not page.locator(".cad-size:visible").count()
                solid_canvas.click(modifiers=["Meta"])
                assert page.get_by_role("button", name="Scale", exact=True).get_attribute("aria-pressed") == "true"
                page.locator(".tree3").get_by_text("Via 1", exact=True).click()
                assert move_tool.get_attribute("aria-pressed") == "true"
                for width in (390, 1366):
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
            page.locator(".work-modes [data-view=materials]").click()
            assert library.count() == 1
            if example == "Drifting plume":
                regions.get_by_role("button", name="Injector").click()
                assert "10000" in page.locator(".region-coefficients").inner_text()
            else:
                regions.get_by_role("button", name="Via 1").click()
                material = page.get_by_role("combobox", name="Assigned material", exact=True)
                material.select_option(label="Via 2 material")
                assert not page.locator(".view-corner").count()
                editor = page.locator(".region-editor").inner_text()
                assert "Assigned material" not in editor and "Also used by" not in editor
                assert regions.get_by_text("Via 2 material", exact=True).count() == 1
                assert material.locator("option:checked").inner_text() == "Via 2 material"
                library.click()
                assert "Via 1, Via 2" in manager.inner_text()
                assert not manager.get_by_role("checkbox").count()
                manager.get_by_title("Duplicate material").click()
                manager.get_by_text("Unassigned", exact=True).wait_for()
                conductivity = manager.get_by_label("Thermal k", exact=True)
                conductivity.fill("65")
                conductivity.press("Enter")
                manager.get_by_label("Close dialog").click()
                assert regions.locator("[aria-pressed=true]").inner_text() == "Via 1"
                assert not page.locator(".region-editor strong").count()
                assert "80 W/m K" in page.locator(".material-values").inner_text()
                material.select_option(label="Via 2 material copy")
                assert regions.get_by_text("Via 2 material", exact=True).count() == 1
                assert "65 W/m K" in page.locator(".material-values").inner_text()
                regions.get_by_role("button", name="Via 2", exact=False).last.click()
                assert "80 W/m K" in page.locator(".material-values").inner_text()
                regions.get_by_role("button", name="Via 1").click()
                material.select_option(label="Via 1 material")
            page.locator(".work-modes [data-view=physics]").click()
            equations.wait_for()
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
                sections.get_by_role("button", name="Boundaries").click()
                assert "∇T" in equations.inner_text()
                sink.select_option(label="Via 1")
                page.get_by_role("button", name="+X", exact=True).click()
                assert "Via 1 · +X" in page.locator(".bc3").inner_text()
                page.get_by_role("button", name="Reset surfaces").click()
                sections.get_by_role("button", name="Model").click()
                assert not sink.count()
                page.locator("[data-view=mesh]").click()
                assert density.locator("[aria-pressed=true]").inner_text() == "Normal"
                quality.get_by_text("11,520", exact=True).wait_for()
                assert "Tetrahedra" in quality.inner_text()
                assert not page.get_by_role("button", name="Rebuild mesh").count()
                page.locator(".mesh-axes summary").click()
                assert page.get_by_label("Nx", exact=True).input_value() == "16"
                page.locator(".mesh-axes summary").click()
                via = page.get_by_role("group", name="Via 1 refinement")
                assert not via.locator("input").count()
                finer = via.get_by_role("button", name="More refinement for Via 1")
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
                assert "Auto" in page.get_by_role("group", name="Via 2 refinement").inner_text()
                via.get_by_role("button", name="Less refinement for Via 1").click()
                via.get_by_text("0.25 µm", exact=True).wait_for()
                via.get_by_role("button", name="Reset Via 1 to automatic sizing").click()
                via.get_by_role("button", name="Reset Via 1 to automatic sizing").wait_for(state="detached")
                via.get_by_text("0.25 µm", exact=True).wait_for()
                assert via.get_by_role("button", name="Less refinement for Via 1").is_disabled()
                page.locator("[data-view=physics]").click()
                page.get_by_role("button", name="Change physics").click()
                choices.get_by_role("button", name="Full-wave Maxwell").click()
                assert page.get_by_role("combobox", name="Linear solver").is_visible()
                wave = page.get_by_text("The wave travels along", exact=False)
                assert page.get_by_text("Reflection and transmission count only", exact=False).is_visible()
                for width in (390, 900, 1366):
                    page.set_viewport_size({"width": width, "height": 800})
                    assert page.locator(".v-left").bounding_box()["width"] >= 255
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
                for width in (390, 1366):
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
                assert page.locator(".work3").evaluate("el => getComputedStyle(el).getPropertyValue('--accent')") == joule_color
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
                assert page.get_by_role("heading", name="Solver settings").is_visible()
                assert page.get_by_role("combobox", name="Compute").is_visible()
                page.get_by_text("CPU workers").wait_for()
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
            page.locator(".work-modes [data-view=mesh]").click()
            page.locator(".work-modes [data-view=mesh][aria-pressed=true]").wait_for()
            page.locator(button).click(timeout=30000)
            page.locator(".work-modes [data-view=result][aria-pressed=true]").wait_for(timeout=30000)
            footer = page.locator("footer.studio-footer:visible")
            slots = footer.locator(".studio-status, .node-count, .element-count, .context-help, .physics-mark")
            assert slots.count() == 5
            assert footer.locator(".node-count").inner_text().endswith(" nodes")
            assert footer.locator(".element-count").inner_text().endswith(
                " tetrahedra" if example == "Thermal vias" else " triangles"
            )
            assert "—" not in footer.locator(".node-count").inner_text()
            assert footer.locator(".physics-mark").inner_text()
            for width in (390, 1366):
                page.set_viewport_size({"width": width, "height": 800})
                baseline = None
                for destination in ("design", "physics", "materials", "mesh", "study", "result"):
                    page.locator(f".work-modes [data-view={destination}]").click()
                    layout = slots.evaluate_all("""items => items.map(el => {
                        const {x, y, width, height} = el.getBoundingClientRect();
                        return [x, y, width, height, el.matches('.context-help') ? null : el.innerText];
                    })""")
                    assert len(layout) == 5 and all(slot[2] > 0 and slot[3] > 0 for slot in layout)
                    if baseline is None:
                        baseline = layout
                    assert layout == baseline, (example, width, destination)
            equations.wait_for()
            assert page.locator("select:visible").evaluate_all(
                "menus => menus.every(menu => menu.querySelectorAll('option:not(:disabled)').length > 2)"
            )
            if example == "Thermal vias":
                fields = page.get_by_role("group", name="3D field")
                flux = fields.get_by_role("button", name="Heat flux", exact=False)
                flux.click()
                assert flux.get_attribute("aria-pressed") == "true"
                fields.get_by_role("button", name="Temperature", exact=False).click()
                assert page.get_by_role("heading", name="Integrals", exact=True).is_visible()
                assert page.get_by_role("group", name="Volume", exact=True).inner_text().count("Volume") == 1
                assert "m²" in page.get_by_role("group", name="Surface", exact=True).inner_text()
                assert page.locator(".probe-grid .number > div > small").all_inner_texts() == ["µm"] * 3
                assert page.locator(".probe-grid label > span").all_inner_texts() == ["X", "Y", "Z"]
                plot = page.locator(".plots3 .js-plotly-plot").first
                page.wait_for_function("typeof document.querySelector('.plots3 .js-plotly-plot')?.emit === 'function'")
                # Exercise the Plotly event independently of GPU picking and frame timing.
                click_field = """el => { el.emit('plotly_click', {points: [
                    {x: 0.25, y: 0, z: 0, data: {type: 'mesh3d'}}
                ]}); }"""
                plot.evaluate(click_field)
                assert not page.locator(".v-probe").count()
                probe_tool.click()
                page.keyboard.press("Escape")
                assert probe_tool.get_attribute("aria-pressed") == "false"
                probe_tool.click()
                plot.evaluate(click_field)
                page.locator(".v-probe").wait_for()
                assert probe_tool.get_attribute("aria-pressed") == "false"
                plot.evaluate(click_field)
                assert page.locator(".v-probe").count() == 1
                page.get_by_role("button", name="Remove probe 1").click()
                page.get_by_label("Probe X", exact=True).fill("0.5")
                page.get_by_role("button", name="Add probe", exact=True).click()
                page.locator(".plots3 .annotation-text").first.wait_for()
                reading = page.locator(".v-probe")
                assert "0.5, 0, 0 µm" in reading.inner_text() and " K" in reading.inner_text()
                flux.click()
                assert "W/m²" in reading.inner_text()
                page.get_by_role("button", name="Remove probe 1").click()
                assert not reading.count()
                page.get_by_role("button", name="Streamlines", exact=True).click()
                fields.get_by_role("button", name="Temperature").click()
                assert page.get_by_role("button", name="Slice", exact=True).get_attribute("aria-pressed") == "true"
            page.set_viewport_size({"width": 320, "height": 800})
            tabs = page.get_by_role("group", name="Workspace", exact=True)
            assert tabs.evaluate("el => el.scrollWidth <= el.clientWidth")
            assert tabs.locator("[data-view]").all_inner_texts() == ["Geometry", "Physics", "Materials", "Mesh", "Study", "Results"]
            page.set_viewport_size({"width": 1366, "height": 800})
            page.goto(url.split("?")[0])
        page.get_by_role("button", name="Resume 3D draft").click()
        page.get_by_role("region", name="Governing equations").wait_for()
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
        sphere.locator('canvas[aria-label="3D model"][aria-busy="false"]').click()
        sphere.locator(".bc3").get_by_text("1 triangle", exact=True).wait_for()
        sphere.close()
        post = browser.new_page(viewport={"width": 1366, "height": 768})
        post.on("pageerror", lambda error: errors.append(str(error)))
        post.goto(url.split("?")[0])
        post.get_by_label("Search examples").fill("Scattering post")
        post.locator(".home-grid .model").click()
        post.locator("[data-view=mesh]").click()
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
        cylinder.get_by_text("Mesh kept · limit of 16,000 tetrahedra").wait_for(timeout=10000)
        assert counts.inner_text() == previous
        assert cylinder.locator("output").inner_text() == spacing
        assert more.is_disabled() and post.locator(".bar .primary").is_enabled()
        assert not post.get_by_text("Fit mesh to budget").count()
        cylinder.get_by_role("button", name="Less refinement for Cylinder").click()
        sizing.wait_for()
        assert more.is_enabled() and not cylinder.locator(".mesh-note").count()
        post.close()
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
                page.locator(".work-modes [data-view=physics]").click()
                page.locator(".physics-actions > button").last.click()
                pane = page.get_by_role("dialog")
                face = pane.get_by_role("group", name="Boundary condition −X")
                face.get_by_role("button", name="Flux").click()
                assert face.get_by_role("button", name="Flux").get_attribute("aria-pressed") == "true"
                face.get_by_role("button", name="Fixed").click()
                boundary = pane.get_by_label("Boundary value +X", exact=True)
                boundary.fill("1,0")
                assert boundary.input_value() == "1.0"
                pane.get_by_text("Apply equations", exact=True).click()
                page.locator("#solve" if dimension == 2 else ".bar .primary").click()
                page.locator(".work-modes [data-view=result][aria-pressed=true]").wait_for(timeout=30000)
                field = page.get_by_role("group", name="Field" if dimension == 2 else "3D field", exact=True)
                assert field.is_visible() and field.get_by_role("button").count() == 0
                page.get_by_role("button", name="Runs", exact=True).click()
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
        page.goto(url.split("?")[0])
        page.get_by_label("Search examples").fill("Heat pulses")
        page.locator(".home-grid .model").click()
        timeline = page.get_by_role("slider", name="Time frame")
        timeline.wait_for()
        assert timeline.input_value() == "40"
        page.get_by_role("button", name="Play", exact=True).click()
        page.wait_for_function("document.querySelector('.time-strip input').valueAsNumber < 40")
        page.get_by_role("button", name="Pause", exact=True).click()
        timeline.press("Home")
        assert timeline.get_attribute("aria-valuetext") == "0 ns"
        page.locator(".domain-range").get_by_text("Maximum", exact=True).click()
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
        page.locator(".work-modes [data-view=study]").click()
        page.get_by_role("button", name="More time steps").click()
        page.get_by_text("Stationary", exact=True).click()
        assert not page.get_by_label("Duration", exact=True).count()
        page.get_by_text("Time dependent", exact=True).click()
        page.locator("#solve").click()
        timeline.wait_for()
        assert timeline.input_value() == "50"
        page.goto(url.split("?")[0] + "?example=Current%20bottleneck")
        page.locator(".model2 .tree").get_by_text("Neck", exact=True).click()
        page.locator("[data-view=mesh]").click()
        page.get_by_text("3,072", exact=True).wait_for()
        page.get_by_label("More local refinement").click()
        page.get_by_text("2×", exact=True).wait_for()
        page.locator("[data-view=materials]").click()
        assert regions.locator("[aria-pressed=true]").inner_text().startswith("Neck")
        assert not page.locator(".region-editor strong").count()
        for query, panel in [("?volume&example=Blank%20volume", ".v-left"), ("?editor", ".model2")]:
            page.goto(url.split("?")[0] + query)
            page.locator(".work-modes [data-view=materials]").click()
            regions.get_by_text("Background", exact=True).wait_for()
            assert page.locator(panel).inner_text().count("Background") == 1
            assert not regions.get_by_role("button").count()
            assert not regions.locator(".material-columns").count()
            if panel == ".v-left":
                assert not page.get_by_label("Assigned material", exact=True).count()
                assert "1.4 W/m K" in page.locator(".material-values").inner_text()
                page.locator("[data-view=design]").click()
                assert not page.locator(".tree3 button").count()
                page.locator("[data-view=physics]").click()
                assert page.locator("body").inner_text().count("Heat transfer") == 1
                page.locator("[data-view=study]").click()
                assert page.locator("body").inner_text().count("Heat transfer") == 1
                assert not page.locator(".v-tools").is_visible()
                page.get_by_title("Focus viewport", exact=True).click()
                page.get_by_title("Restore panels", exact=True).click()
        page.goto(url + "&example=Mie%20sphere")
        page.locator(".work-modes [data-view=materials]").click()
        choices = page.get_by_role("group", name="Assigned material", exact=True)
        assert choices.get_by_role("button").count() == 2
        assert page.locator(".v-left").inner_text().count("Sphere material") == 1
        regions.get_by_role("button", name="Sphere", exact=True).click()
        assert choices.get_by_role("button", name="Sphere material").get_attribute("aria-pressed") == "true"
        regions.get_by_role("button", name="Domain").click(modifiers=["Shift"])
        assert regions.locator("[aria-pressed=true]").count() == 2
        choices.get_by_role("button", name="Background").click()
        assert choices.get_by_role("button", name="Background").get_attribute("aria-pressed") == "true"
        page.goto(url.split("?")[0] + "?example=Current%20bottleneck")
        page.locator("[data-view=study]").click()
        study = page.get_by_role("group", name="Study type")
        study.get_by_role("button", name="Sweep", exact=True).click()
        assert study.get_by_role("button", name="Sweep", exact=True).get_attribute("aria-pressed") == "true"
        run_sweep = page.get_by_role("button", name="Run sweep", exact=True)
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
        study.get_by_role("button", name="Single solve").click()
        assert page.locator("#solve").inner_text() == "Solve"
        assert not errors, errors
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
