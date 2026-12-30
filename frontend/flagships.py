"""Generate paired solution and mesh views with the editor's own tetrahedral slicer."""

import base64
import io
import json
from pathlib import Path
import subprocess
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.colors import LinearSegmentedColormap, PowerNorm
from matplotlib.figure import Figure
from matplotlib.patches import Circle, Rectangle
import numpy as np
from PIL import Image

# Field, plane normal and offset (µm), horizontal and vertical axes, plot width and height (µm).
VIEWS = {
    "Laser-heated bead": ("Temperature", 2, 0, 0, 1, 1.2, 1.0),
    "Thermo-optic pair": ("Index shift", 2, 0, 0, 1, 1.2, 1.0),
    "Expanding photonic pillar": ("Displacement", 1, 0, 0, 2, 1.2, 1.2),
    "Photonic crystal cavity": ("|E|", 1, 0, 2, 0, 2, 0.25),
    "Transient microheater": ("Temperature", 0, 0, 1, 2, 3, 2),
    "Plasmonic nanorod dimer": ("|E total|", 1, 0, 2, 0, 0.52, 0.32),
    "Microchip cooling": ("Temperature", 2, 0.5, 0, 1, 8, 6),
    "Comb capacitor": ("Electric field", 2, 0, 0, 1, 5, 3),
    "Mie sphere": ("|E scattered|", 2, 0, 0, 1, 1.2, 1.0),
    "Graded-index fiber": ("Mode 1 · |E|²", None, 0, 0, 1, 16, 14),
    "Ring-heated guide": ("Temperature", None, 0, 0, 1, 3, 2.6),
}


def material_corners(*, data, values):
    """Project cell samples to area-weighted vertices within each region.

    Parameters
    ----------
    data : dict
        Section points (µm), triangle indices and material labels.
    values : array_like
        One scalar per triangle, in display units.

    Returns
    -------
    numpy.ndarray
        Three display samples per triangle. No averaging across interfaces.
    """
    points = np.asarray(data["points"])
    cells = np.asarray(data["cells"])
    first, second, third = points[cells].transpose(1, 0, 2)
    a, b = second - first, third - first
    areas = np.abs(a[:, 0]*b[:, 1] - a[:, 1]*b[:, 0])
    keys = cells + len(points) * np.asarray(data["labels"])[:, None]
    _, ids = np.unique(keys.ravel(), return_inverse=True)
    total = np.bincount(ids, weights=np.repeat(areas, 3))
    summed = np.bincount(ids, weights=np.repeat(areas * values, 3))
    return (summed / total)[ids].reshape(-1, 3)


def illustrate(*, model, data, slicer):
    """Render the physical field and grid and return a WebP thumbnail and caption.

    Parameters
    ----------
    model, data : dict
        Studio preset and solved data in editor coordinates (µm).
    slicer : str
        Bundled JavaScript that slices a tetrahedral result on stdin.

    Returns
    -------
    tuple[str, str]
        Inline WebP image and field name. The PNG includes the physical scale.
    """
    name = model["name"]
    quantity, axis, plane, horizontal, vertical, width, height = VIEWS[name]
    field = next(field for field in data["fields"] if field["name"] == quantity)
    if axis is None:
        vertices, triangles, values = data["points"], data["cells"], field["values"]
    else:
        mesh = {key: data[key] for key in ("points", "cells", "volumes", "labels", "sampleIds") if key in data}
        vertices, triangles, values = json.loads(
            subprocess.check_output(["node", "-e", slicer], input=json.dumps(dict(mesh=mesh, field=field, axis=axis, plane=plane)), text=True)
        )
    x, y = np.asarray(vertices)[:, [horizontal, vertical]].T
    values = np.asarray(values)
    assert np.isfinite(values).all() and np.ptp(values) > 0
    units = field["unit"]
    label = {"|E|": "Electric field magnitude", "|E total|": "Total electric field", "|E scattered|": "Scattered electric field"}.get(
        quantity, quantity
    )
    if quantity == "Temperature":
        values = values - 293.15
        label = "Temperature rise" + (" at 100 ns" if model.get("transient") else "")
    elif quantity == "Electric field":
        values = values / 1e6
        units = "MV/m"
    elif axis is None:
        label, units = "Fundamental mode intensity", "normalized"
    caption = label + " (" + units + ")"
    thermal = quantity == "Temperature"
    palette = (
        "inferno" if thermal else LinearSegmentedColormap.from_list("optics", ["#08152e", "#173e91", "#087ac0", "#16c5c6", "#b2f6c2", "#fff3a6"])
    )
    norm = PowerNorm(0.6 if name == "Plasmonic nanorod dimer" else 1, vmin=values.min() if thermal else 0, vmax=values.max())
    ink, muted, background = "#eef5ff", "#adbed4", "#0c1525"
    plane_name = "2D cross section" if axis is None else f"{'xyz'[axis]} = {plane:g} µm"
    elements = "triangles" if axis is None else "physical tetrahedra"
    for thumbnail in (False, True):
        stacked = name == "Photonic crystal cavity"
        figure = Figure(figsize=(9.6, 4) if thumbnail else (11.2, 5.9), dpi=100 if thumbnail else 145, facecolor=background)
        canvas = FigureCanvasAgg(figure)
        if thumbnail:
            boxes = [[0, 0.51, 1, 0.48], [0, 0.01, 1, 0.48]] if stacked else [[0, 0, 1, 1]]
            if name == "Thermo-optic pair":
                # Place the bead separation along the long axis of the card.
                horizontal, vertical = vertical, horizontal
                x, y = y, x
                width = 1.12
            if name == "Transient microheater":
                width = 1.8
        elif stacked:
            boxes = [[0.08, 0.58, 0.87, 0.21], [0.08, 0.20, 0.87, 0.21]]
        else:
            boxes = [[0.072, 0.225, 0.40, 0.585], [0.565, 0.225, 0.40, 0.585]]
        for grid, box in enumerate(boxes):
            panel = figure.add_axes(box, facecolor=background)
            panel.set_aspect("equal", adjustable="box")
            panel.set_xlim(-width / 2, width / 2)
            half = min(height / 2, width / 4.8) if thumbnail else height / 2
            panel.set_ylim(-half, half)
            if grid:
                panel.triplot(x, y, triangles, color="#78b8db", linewidth=0.32, alpha=0.82)
            else:
                if axis is None:
                    corners = material_corners(data=data, values=values)
                    artist = panel.tripcolor(x[triangles].ravel(), y[triangles].ravel(), np.arange(corners.size).reshape(-1, 3), corners.ravel(), shading="gouraud", norm=norm, cmap=palette)
                else:
                    artist = panel.tripcolor(x, y, triangles, values, shading="gouraud", norm=norm, cmap=palette)
            for item in model["items"]:
                if axis is None:
                    shape = Circle((item["x"], item["y"]), item["w"] / 2)
                else:
                    center, size = item["center"], item["size"]
                    if abs(center[axis] - plane) > size[axis] / 2:
                        continue
                    if item["kind"] == "sphere":
                        shape = Circle((center[horizontal], center[vertical]), size[0] / 2)
                    else:
                        shape = Rectangle(
                            (center[horizontal] - size[horizontal] / 2, center[vertical] - size[vertical] / 2), size[horizontal], size[vertical]
                        )
                shape.set(fill=False, edgecolor="#ffd689" if grid else "white", alpha=0.95 if grid else 0.55, linewidth=1 if grid else 0.75)
                panel.add_patch(shape)
            if thumbnail:
                panel.set_axis_off()
                continue
            panel.tick_params(colors=muted, labelsize=8, length=3)
            for spine in panel.spines.values():
                spine.set_color("#48607b")
            panel.set_xlabel("xyz"[horizontal] + " (µm)", color=muted, fontsize=9, labelpad=2)
            panel.set_ylabel("xyz"[vertical] + " (µm)", color=muted, fontsize=9, labelpad=2)
            panel.set_title("Mesh" if grid else label, loc="left", color=ink, fontsize=11, pad=8)
        if thumbnail:
            canvas.draw()
            image = Image.fromarray(np.asarray(canvas.buffer_rgba())[:, :, :3])
            buffer = io.BytesIO()
            image.resize((480, 200), Image.Resampling.LANCZOS).save(buffer, format="WEBP", quality=92)
            if stacked:
                label += " and mesh"
            return "data:image/webp;base64," + base64.b64encode(buffer.getvalue()).decode(), label
        figure.text(0.055, 0.925, name, color=ink, fontsize=17, weight="bold")
        figure.text(0.96, 0.93, f"{plane_name}   /   {len(data['cells']):,} {elements}", ha="right", color=muted, fontsize=10)
        bar = figure.colorbar(artist, cax=figure.add_axes([0.075, 0.075, 0.42, 0.022]), orientation="horizontal")
        bar.ax.tick_params(colors=muted, labelsize=8, length=3)
        bar.outline.set_visible(False)
        figure.text(0.53, 0.077, caption, color=ink, fontsize=10)
        output = Path(__file__).resolve().parents[1] / "docs/source/_static" / (name.lower().replace(" ", "-") + ".png")
        canvas.print_png(output)
