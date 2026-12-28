"""Generate offline thumbnails with refined grids on Studio example geometries."""

import argparse
import base64
import io
import json
from pathlib import Path
import subprocess
import matplotlib
import matplotlib.tri
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure
from matplotlib.collections import PolyCollection
import numpy as np
import yaml
from PIL import Image, ImageDraw
from flagships import VIEWS, illustrate, material_corners
from optifem_studio.builder import calculate
from optifem_studio.studio import _simulate

# Slice normal, horizontal axis, vertical axis and cut position in micrometres.
VOLUME_SECTIONS = {
    "Split-ring metamaterial": (2, 0, 1, 0.01),
    "Asymmetric metasurface": (2, 0, 1, 0.01),
    "Fishnet metamaterial": (2, 0, 1, 0.01),
    "Crossed bilayer grating": (2, 0, 1, 0.08),
    "Conducting via": (2, 0, 1, 0),
    "Dielectric slab": (1, 2, 0, 0),
    "Scattering post": (1, 2, 0, 0),
    "Bragg reflector": (1, 2, 0, 0),
    "Photonic crystal woodpile": (1, 2, 0, 0.06),
    "Photonic crystal slab": (2, 0, 1, 0),
    "Photonic crystal channel": (1, 2, 0, 0),
    "Photonic crystal vacancy": (2, 0, 1, 0.07),
    "Dielectric pillar grating": (1, 0, 2, 0),
    "Absorbing window": (1, 2, 0, 0),
    "Pin-fin heat sink": (1, 0, 2, 0),
    "Annular microheater": (2, 0, 1, 0),
    "Quadrupole electrodes": (2, 0, 1, 0),
    "Concentric capacitor": (2, 0, 1, 0),
    "Via array": (2, 0, 1, 0),
    "Melting fuse film": (1, 0, 2, 0),
    "Fuse link": (2, 0, 1, 0),
}


def draw_volume(*, figure, mesh):
    """Project the external faces of non-background tetrahedra onto the left panel."""
    cells = np.asarray(mesh["cells"])[np.asarray(mesh["labels"]) > 0]
    faces = cells[:, [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]]].reshape(-1, 3)
    unique, counts = np.unique(np.sort(faces, axis=1), return_counts=True, axis=0)
    vertices = np.asarray(mesh["points"])[unique[counts == 1]]
    # Orthographic projection keeps the periods comparable across the lattice.
    view = np.array([0.52, -0.75, 0.63])
    view /= np.linalg.norm(view)
    right = np.cross([0, 0, 1], view)
    right /= np.linalg.norm(right)
    projected = vertices @ np.stack([right, np.cross(view, right), view], axis=1)
    order = np.argsort(projected[:, :, 2].mean(axis=1))
    normal = np.cross(vertices[:, 1] - vertices[:, 0], vertices[:, 2] - vertices[:, 0])
    normal /= np.linalg.norm(normal, axis=1)[:, None]
    light = np.abs(normal) @ [0.28, 0.57, 1.0]
    colors = matplotlib.colormaps["cividis"](np.clip(light, 0.1, 0.98))
    panel = figure.add_axes([0, 0, 0.45, 1])
    panel.add_collection(PolyCollection(projected[order, :, :2], facecolors=colors[order], edgecolors=colors[order], linewidths=0.55))
    panel.autoscale_view()
    panel.margins(0.055)
    panel.set_aspect("equal")
    panel.set_axis_off()


if __name__ == "__main__":
    bundle = subprocess.check_output(
        [
            "node_modules/.bin/esbuild",
            "src/catalog.ts",
            "--bundle",
            "--platform=node",
            "--format=cjs",
        ],
        text=True,
    )
    models = json.loads(
        subprocess.check_output(
            ["node"],
            input=bundle
            + '\nconsole.log(JSON.stringify(catalog.map(([name])=>name==="EME cavity"?null:project(name))))',
            text=True,
        )
    )
    slicer = (
        subprocess.check_output(
            [
                "node_modules/.bin/esbuild",
                "src/tetra.ts",
                "--bundle",
                "--platform=node",
                "--format=cjs",
            ],
            text=True,
        )
        + """
    const {mesh,field,axis,plane=0}=JSON.parse(require("fs").readFileSync(0,"utf8"));
    const projected=field && displayField(mesh,field,field.quadratic?"quadratic":"material");
    const cut=section(mesh,field?.values??[],axis,plane,false,[],projected?.corner);
    console.log(JSON.stringify([cut.vertices,cut.triangles,cut.intensity]));
    """
    )
    parser = argparse.ArgumentParser()
    parser.add_argument("--flagships", action="store_true", help="Refresh only paired field and mesh studies")
    parser.add_argument("--volumes", action="store_true", help="Refresh the paired solid and field thumbnails")
    parser.add_argument("--example", action="append", help="Refresh a named example (repeatable)")
    options = parser.parse_args()
    examples = {}
    images, captions = {}, {}
    for path in sorted(Path("../examples").glob("*/example.yml")):
        entry = yaml.safe_load(path.read_text(encoding="utf-8"))
        name = entry["name"]
        examples[name] = (path, entry)
        thumbnail = path.parent / entry["thumbnail"]
        image = thumbnail.read_bytes()
        images[name] = "data:image/" + thumbnail.suffix[1:] + ";base64," + base64.b64encode(image).decode()
        captions[name] = entry["thumbnail_caption"]

    for model in ([] if options.volumes else models):
        if options.example and (model["name"] if model else "EME cavity") not in options.example:
            continue
        if options.flagships and (not model or model["name"] not in VIEWS):
            continue
        if model is None:
            name = "EME cavity"
            captions[name] = "Port powers"
            _, (lengths, transmission, reflection, _) = _simulate(
                preset=name,
                width=2,
                height=1.2,
                gap=3,
                core=2,
                cladding=1.45,
                target=1.96,
                resolution=12,
                count=1,
                wavelength=1550,
                order=2,
                symmetry="Full domain",
            )
            image = Image.new("RGB", (960, 400), "#101f35")
            for signal, color in [(transmission, "#56caff"), (reflection, "#ffb466")]:
                ImageDraw.Draw(image).line(
                    [
                        (float(x * 300 + 30), float(355 - 310 * y))
                        for x, y in zip(lengths, signal[:, 0])
                    ],
                    fill=color,
                    width=6,
                )
        else:
            name = model["name"]
            # Offline grids leave the editable starting project unchanged.
            if model.get("flow", {}).get("depth"):
                model["study"]["res"] = max(model["study"]["res"], 24)
            elif not model["physics"]["optical"] and not any(k in model for k in ("equations", "transient")):
                model["study"]["res"] = max(model["study"]["res"], 64 if "flow" in model else 128)
            elif model["physics"]["optical"]:
                model["study"]["res"] = max(model["study"]["res"], 36 if model["study"]["order"] == 2 else 52)
            model["study"]["res"] = calculate(project=dict(model, fitDensity=True), solve=False)["resolution"]
            data = calculate(project=model, solve=True)
            if name in VIEWS:
                images[name], captions[name] = illustrate(model=model, data=data, slicer=slicer)
                print(name, captions[name], flush=True)
                continue
            physics = model["physics"]
            if "flow" in model:
                quantity="Vorticity" if model["flow"].get("wake") else {"none":"Speed","heat":"Temperature","dye":"Dye fraction"}[model["flow"]["transport"]]
                if model["flow"].get("wallHeating"):
                    quantity = "Temperature"
            elif name in ("Diffusion relay", "Two-stage signal spread"):
                quantity = "Signal"
            elif name in ("Drifting plume", "Reactive screen", "Tracer capture wall"):
                quantity = "Tracer"
            elif name in ("Current bottleneck", "Serpentine heater"):
                quantity = "Joule heating"
            elif physics["heat"]:
                quantity = "Temperature"
            elif physics["electric"] != "off":
                quantity = "Electric field"
            else:
                quantity = "Mode 1 · |E|²"
            field = next(f for f in data["fields"] if f["name"] == quantity)
            captions[name] = "Mode intensity" if "|E|" in quantity else quantity
            values = np.array(field["values"])
            assert np.isfinite(values).all() and np.ptp(values) > 0
            print(name, field["name"], values.min(), values.max(), flush=True)
            mesh = matplotlib.tri.Triangulation(
                *np.array(data["points"]).T, triangles=data["cells"]
            )
            # Equal scale on both axes. Optical thumbnails crop to the core.
            width = {
                "Air-hole fiber": 25,
                "Octagonal holey fiber": 40,
                "Annular heater": 5,
                "Biaxial guide": 1.8,
                "Graded-index fiber": 24,
                "Trench-assisted fiber": 28,
                "Elliptical fiber": 26,
                "Nitride at 780 nm": 2.4,
                "Lossy overlay": 1.8,
                "Trapezoidal strip": 1.8,
                "Rib waveguide": 2.2,
                "Step-index fiber": 34,
                "Twin-core fiber": 30,
                "Ring-core fiber": 32,
                "Silicon strip": 1.55,
                "Slot waveguide": 1.75,
                "Directional coupler": 2.4,
                "Defect lattice": 5,
            }.get(name, model["w"])
            palette = matplotlib.colors.LinearSegmentedColormap.from_list(
                "intensity",
                ["#0c182c", "#153c78", "#2271b5", "#20bdcd", "#bcf2cf", "#fffaae"],
            )
            if field["name"] in ("Temperature", "Electric field", "Joule heating"):
                palette = matplotlib.colormaps[
                    "inferno" if field["name"] == "Temperature" else "magma"
                ]
            relative = (values - values.min()) / np.ptp(values)
            if quantity == "Vorticity":
                palette = matplotlib.colormaps["RdBu_r"]
                relative = 0.5 + 0.5 * values / np.abs(values).max()
            corners = material_corners(data=data, values=relative)
            # Evaluate the linear interpolant on a supersampled image grid.
            x, y = np.meshgrid(np.linspace(-0.499, 0.499, 960) * width, np.linspace(0.207, -0.207, 400) * width)
            cells = mesh.get_trifinder()(x, y)
            vertices = np.asarray(data["points"])[mesh.triangles]
            origin = vertices[:, 0]
            differences = corners[:, 1:] - corners[:, :1]
            gradients = np.linalg.solve(vertices[:, 1:] - origin[:, None], differences[..., None])[..., 0]
            offset = corners[:, 0] - (gradients * origin).sum(axis=1)
            intensity = offset[cells] + x * gradients[cells, 0] + y * gradients[cells, 1]
            pixels = palette(intensity, bytes=True)[:, :, :3].copy()
            pixels[cells < 0] = [15, 24, 39]
            image = Image.fromarray(pixels)
            # Trace actual interfaces on the solved mesh, including holes and rotated profiles.
            draw = ImageDraw.Draw(image, "RGBA")
            neighbors = mesh.neighbors
            labels = np.asarray(data["labels"])
            rows, sides = np.where((neighbors >= 0) & (labels[:, None] > labels[neighbors]))
            endpoints = mesh.triangles[rows[:, None], (sides[:, None] + [0, 1]) % 3]
            lines = np.asarray(data["points"])[endpoints] * [959 / (0.998 * width), -399 / (0.414 * width)] + [479.5, 199.5]
            for line in lines:
                draw.line(line.ravel().tolist(), fill=(236, 250, 255, 158), width=2)
            if quantity in ("Temperature", "Electric field", "Mode 1 · |E|²"):
                # Isolines use the same normalized interpolant as the color image.
                figure = Figure(figsize=(9.6, 4), dpi=100)
                canvas = FigureCanvasAgg(figure)
                panel = figure.add_axes([0, 0, 1, 1])
                panel.imshow(image)
                panel.contour(np.ma.masked_where(cells < 0, intensity), levels=np.arange(0.1, 1, 0.1),
                              colors="white", linewidths=0.85, alpha=0.38)
                panel.set_axis_off()
                canvas.draw()
                image = Image.fromarray(np.asarray(canvas.buffer_rgba())[:, :, :3])
        buffer = io.BytesIO()
        image.resize((480, 200), Image.Resampling.LANCZOS).save(
            buffer, format="WEBP", quality=95
        )
        images[name] = (
            "data:image/webp;base64," + base64.b64encode(buffer.getvalue()).decode()
        )
    # Use Studio's own tetrahedral slicer and region-aware projection.
    geometry = subprocess.check_output(
        [
            "node_modules/.bin/esbuild",
            "src/solid.ts",
            "--bundle",
            "--platform=node",
            "--format=cjs",
        ],
        text=True,
    )
    volumes = json.loads(
        subprocess.check_output(
            ["node"],
            input=geometry + "\nconsole.log(JSON.stringify(examples.map(preset)))",
            text=True,
        )
    )
    for model in volumes:
        name = model["name"]
        if options.example and name not in options.example:
            continue
        if options.volumes and name not in VOLUME_SECTIONS:
            continue
        if options.flagships and name not in VIEWS:
            continue
        if model["physics"] in ("static", "current", "heat", "joule") and not model.get("transient") and not model.get("structural") and name != "Blank volume" and name not in VIEWS:
            for factor in (1.15, 1.0):
                candidate = dict(model, compute="cpu", grid=[round(n * factor) for n in model["grid"]])
                try:
                    calculate(project=candidate, solve=False)
                except ValueError as error:
                    if not any(term in str(error) for term in ("tetrahedra", "bricks", "RAM")):
                        raise
                else:
                    model = candidate
                    break
        if name in VIEWS:
            images[name], captions[name] = illustrate(model=model, data=calculate(project=model, solve=True), slicer=slicer)
            print(name, captions[name], flush=True)
            continue
        quantity = {
            "heat": "Temperature",
            "joule": "Current density",
            "static": "Electric field",
            "current": "Current density",
            "scattering": "|E scattered|",
            "wave": "Re Ey" if name == "Empty TEM guide" else "|E|",
        }[model["physics"]]
        if name == "Melting fuse film":
            quantity = "Temperature"
        blank = name == "Blank volume"
        data = calculate(project=model, solve=not blank)
        field = (
            None if blank else next(f for f in data["fields"] if f["name"] == quantity)
        )
        axis = 2 if model["physics"] in ("joule", "static", "scattering") or blank else 1
        horizontal, vertical = (2, 0) if model["physics"] == "wave" else (0, 3 - axis)
        paired = name in VOLUME_SECTIONS
        axis, horizontal, vertical, plane = VOLUME_SECTIONS.get(name, (axis, horizontal, vertical, 0))
        mesh = {key: data[key] for key in ("points", "cells", "volumes", "labels", "sampleIds") if key in data}
        vertices, triangles, intensity = json.loads(
            subprocess.check_output(
                ["node", "-e", slicer],
                input=json.dumps(dict(mesh=mesh, field=field, axis=axis, plane=plane)),
                text=True,
            )
        )
        x, y = np.asarray(vertices)[:, [horizontal, vertical]].T
        figure = Figure(figsize=(9.6, 4), dpi=100, facecolor="#101f35")
        canvas = FigureCanvasAgg(figure)
        if paired:
            draw_volume(figure=figure, mesh=mesh)
        axes = figure.add_axes([0.46, 0, 0.54, 1] if paired else [0, 0, 1, 1])
        axes.set_axis_off()
        axes.set_aspect("equal", adjustable="box")
        width = model["size"][horizontal]
        axes.set_xlim(-width / 2, width / 2)
        half_height = model["size"][vertical] / 2 if paired else width / 4.8
        axes.set_ylim(-half_height, half_height)
        if blank:
            axes.triplot(x, y, triangles, color="#5889b1", linewidth=0.8)
        else:
            assert np.isfinite(intensity).all() and np.ptp(intensity) > 0
            colors = {
                "Temperature": "inferno",
                "Re Ey": "RdBu_r",
                "Electric field": "magma",
            }
            axes.tripcolor(
                x,
                y,
                triangles,
                intensity,
                shading="gouraud",
                cmap=colors.get(quantity, "viridis"),
            )
        canvas.draw()
        image = Image.fromarray(np.asarray(canvas.buffer_rgba())[:, :, :3])
        buffer = io.BytesIO()
        image.resize((480, 200), Image.Resampling.LANCZOS).save(
            buffer, format="WEBP", quality=95
        )
        images[name] = (
            "data:image/webp;base64," + base64.b64encode(buffer.getvalue()).decode()
        )
        captions[name] = "Mesh" if blank else f"Solid and {quantity}" if paired else quantity
        print(name, captions[name], flush=True)

    for name, image in images.items():
        path, entry = examples[name]
        target = path.parent / entry["thumbnail"]
        header, encoded = image.split(",", 1)
        contents = base64.b64decode(encoded, validate=True)
        if target.suffix == ".png" and header.startswith("data:image/webp"):
            converted = io.BytesIO()
            Image.open(io.BytesIO(contents)).save(converted, format="PNG")
            contents = converted.getvalue()
        if target.read_bytes() != contents:
            target.write_bytes(contents)
        if entry["thumbnail_caption"] != captions[name]:
            entry["thumbnail_caption"] = captions[name]
            path.write_text(yaml.safe_dump(entry, sort_keys=False, allow_unicode=True), encoding="utf-8")
