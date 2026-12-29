"""Run resolved Studio designs in Python, with one portable checkpoint per sample."""

import argparse
import csv
from itertools import islice, product
import json
from math import isfinite, prod
import os
from pathlib import Path
import platform
from time import perf_counter
from uuid import uuid4

import numpy as np
import OptiFEM

from . import __version__
from .batch import _read_archive, solve_archive
from ._formats import CONTRACT, DESIGN, PLAN_VERSION, RUN, TABLE
from .execution import Model
from .limits import setting

MAX_BYTES = 64 * 1024**2


def grid(model: Model, axes: dict, *, title="Python grid"):
    """Build a Cartesian design on existing numeric paths, e.g. voltage or items.0.size.1.

    Values use Studio model units. The last axis varies fastest. Use resolved
    models, without expressions bound to the swept properties.
    """
    if not axes or not all(isinstance(k, str) and k for k in axes):
        raise ValueError("Provide numeric model paths and their values")
    maximum = setting("MAX_CASES", 10000, 1000000)
    values = [list(islice(v, maximum + 1)) for v in axes.values()]
    if not 1 <= prod(map(len, values)) <= maximum:
        raise ValueError(f"Expected 1 to {maximum} samples")
    cases = []
    size = 0
    for coordinates in product(*values):
        project = model.inputs()
        point = dict(zip(axes, coordinates, strict=True))
        for path, value in point.items():
            parent = project
            try:
                for part in path.split("."):
                    if isinstance(parent, list) and part.isdecimal():
                        key = int(part)
                    elif isinstance(parent, dict):
                        key = part
                    else:
                        raise ValueError
                    container = parent
                    parent = container[key]
                if type(parent) not in (int, float) or type(value) not in (int, float) or not isfinite(value):
                    raise ValueError
            except (ValueError, KeyError, IndexError, OverflowError) as error:
                raise ValueError(f"Invalid numeric input at {path}") from error
            container[key] = value
        case = dict(point=point, model=project)
        size += len(json.dumps(case).encode()) + 2
        if size > MAX_BYTES:
            raise ValueError("Split the grid into designs under 64 MiB.")
        cases.append(case)
    return dict(schema=DESIGN, title=title, cases=cases)


def _design_cases(design):
    """Check all coordinates and models before any worker publishes its first case."""
    maximum = setting("MAX_CASES", 10000, 1000000)
    cases = design.get("cases") if isinstance(design, dict) else None
    if not isinstance(cases, list) or design.get("schema") != DESIGN or not 1 <= len(cases) <= maximum:
        raise ValueError(f"Expected {DESIGN} with 1 to {maximum} cases")
    for case in cases:
        point = case.get("point") if isinstance(case, dict) else None
        if (
            not isinstance(point, dict)
            or not point
            or not all(isinstance(k, str) and k and type(v) in (float, int) and isfinite(v) for k, v in point.items())
            or point.keys() != cases[0]["point"].keys()
        ):
            raise ValueError("Check case coordinates and numeric values")
        Model(project=case.get("model"))
    return cases


def read_table(path):
    """Read an exported design or completed table, without executing anything."""
    with Path(path).open("rb") as stream:
        raw = stream.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("Study interchange files are limited to 64 MiB")
    table = json.loads(raw)
    if not isinstance(table, dict):
        raise ValueError("Expected a Studio design or results table")
    if table.get("schema") == DESIGN:
        _design_cases(table)
        return table
    # Current browser exports carry their version in the embedded Study plan.
    if "schema" not in table:
        run = table.get("run", {})
        if not isinstance(run, dict):
            raise ValueError("Expected a run object")
        plan = table.get("plan", run.get("plan"))
        if not isinstance(plan, dict) or type(plan.get("version")) is not int or plan["version"] != PLAN_VERSION:
            raise ValueError("Expected a versioned Studio study plan")
        table.update(schema=TABLE, title=plan.get("title", ""), runtime=run.get("runtime", {}))
    if table.get("schema") != TABLE or not isinstance(table.get("rows"), list):
        raise ValueError("Expected a Studio design or results table")
    for row in table["rows"]:
        if not isinstance(row, dict) or not all(
            isinstance(row.get(k), dict) and all(type(v) in (float, int) and isfinite(v) for v in row[k].values())
            for k in ("point", "metrics")
        ):
            raise ValueError("Expected finite sample coordinates and readings")
    return table


def study_readings(data):
    """Reduce a solved sample identically for Python designs and browser sweeps."""
    metrics = {k: v for k, v in data.get("observables", data["metrics"]) if type(v) in (int, float) and isfinite(v)}
    for field in data["fields"]:
        values = field.get("cellValues") or field["values"]
        if values:
            metrics[f"Peak |{field['name']}| ({field['unit']})"] = max(map(abs, values))
    metrics["Elements"] = len(data["cells"])
    for key, value in data.get("scaledResidual", {}).items():
        metrics[key + " residual"] = value
    for kind in ("heat", "charge", "current"):
        if kind + "Imbalance" in data:
            metrics[kind.capitalize() + " imbalance (%)"] = data[kind + "Imbalance"]
    if data.get("peakBytes"):
        metrics["Peak process memory (MiB)"] = data["peakBytes"] / 1048576
    if data.get("resources", {}).get("peakMiB") is not None:
        metrics["Estimated memory (MiB)"] = data["resources"]["peakMiB"]
    if data.get("modal"):
        left = data["modal"]["left"]
        for j, (re, im) in enumerate(data["modal"]["outgoing"]):
            name = f"Reflected mode {j + 1}" if j < left else f"Transmitted mode {j - left + 1}"
            metrics[name + " power"] = re**2 + im**2
    return metrics


def run_design(design, directory, *, resume=False, progress=None):
    """Solve ordered cases. Return numeric readings and keep a reopenable .ofem per case.

    The optional callback receives (one_based_index, total, readings) after
    each durable checkpoint. Raise in the callback to stop between samples.
    """
    cases = _design_cases(design)
    directory = Path(directory)
    directory.mkdir(exist_ok=True, parents=True)
    records = []
    start = perf_counter()
    for i, case in enumerate(cases, 1):
        output = directory / f"sample-{i:05d}.ofem"
        try:
            data = solve_archive(project=case["model"], output=output, resume=resume)
        except Exception as error:
            error.add_note(f"Sample {i}: {case['point']}")
            raise
        metrics = study_readings(data)
        verification = data.get("verification", {})
        metrics["Numerical checks"] = int(verification["passed"]) if verification.get("checks") else -1
        if not all(map(isfinite, metrics.values())):
            raise ValueError(f"Invalid readings for sample {i}")
        records.append(dict(point=case["point"], metrics=metrics))
        if progress:
            progress(i, len(cases), metrics.copy())
    return dict(
        schema=TABLE,
        title=design.get("title", ""),
        rows=records,
        runtime=dict(engine=OptiFEM.__version__, studio=__version__, python=platform.python_version()),
        seconds=perf_counter() - start,
        cases=cases,
    )


def write_table(table, path):
    """Create a JSON, rectangular CSV or pickle-free NumPy archive. Never overwrite."""
    dest = Path(path)
    suffix = dest.suffix.lower()
    temp = dest.with_suffix("." + uuid4().hex + ".tmp")
    try:
        if suffix == ".json":
            with temp.open("x", encoding="utf-8") as stream:
                json.dump(table, stream, allow_nan=False, ensure_ascii=False, separators=(",", ":"))
            if temp.stat().st_size > MAX_BYTES:
                raise ValueError("Split the design into smaller files (64 MiB limit)")
        elif suffix in {".npz", ".csv"}:
            rows = table["rows"]
            columns = [
                (group, k)
                for group in ("point", "metrics")
                for k in dict.fromkeys(k for row in rows for k in row[group])
            ]
            names = [f"{group}.{key}" for group, key in columns]
            values = [[row[group].get(key) for group, key in columns] for row in rows]
            if suffix == ".csv":
                with temp.open("x", encoding="utf-8", newline="") as stream:
                    writer = csv.writer(stream)
                    writer.writerow(["sample", *names])
                    writer.writerows([i, *row] for i, row in enumerate(values, 1))
            else:
                with temp.open("xb") as stream:
                    np.savez_compressed(
                        stream,
                        columns=names,
                        values=np.asarray(values, dtype=float),
                        sample=np.arange(1, len(rows) + 1),
                        runtime=json.dumps(table.get("runtime", {})),
                    )
        else:
            raise ValueError("Use .json, .csv or .npz")
        os.link(temp, dest)
    finally:
        temp.unlink(missing_ok=True)


def read_solution(path, *, run=None):
    """Read a saved Studio run or Export fields JSON without recomputing.

    Select by Studio run number. Multiple archived runs need an explicit selection.
    Returns the result payload accepted by mesh_arrays and write_vtu.
    """
    path = Path(path)
    if path.suffix.lower() == ".ofem":
        archive = _read_archive(path=path)
        runs = archive["state"].get("runs", [])
        key = "id" if archive["kind"] == "volume" else "run"
        if not isinstance(runs, list) or any(not isinstance(r, dict) or type(r.get(key)) is not int for r in runs):
            raise ValueError("Invalid archive run list")
        matches = [r for r in runs if run is None or r[key] == run]
        if len(matches) != 1:
            raise ValueError("Select exactly one archived run with run=number")
        data = matches[0].get("data")
    else:
        if run is not None or path.stat().st_size > CONTRACT["archiveBytes"]:
            raise ValueError("Use a single field JSON up to 256 MiB without a run selector")
        data = json.loads(path.read_bytes())
        if isinstance(data, dict) and "schema" in data:
            if data["schema"] != RUN:
                raise ValueError(f"Expected a {RUN} record or raw fields")
            data = data.get("data")
    if not isinstance(data, dict) or not all(k in data for k in ("points", "cells", "fields")):
        raise ValueError("Expected solved Studio fields")
    return data


def mesh_arrays(data):
    """Return coordinates in µm, zero-based simplex indices and arrays grouped by association."""
    points = np.asarray(data["points"], dtype=float)
    cells = np.asarray(data["cells"])
    if (
        points.ndim != 2
        or points.shape[1] not in (2, 3)
        or cells.ndim != 2
        or cells.shape[1] != points.shape[1] + 1
        or not np.issubdtype(cells.dtype, np.integer)
        or not cells.size
        or cells.min() < 0
        or cells.max() >= len(points)
        or not np.isfinite(points).all()
    ):
        raise ValueError("Expected finite coordinates and valid triangle or tetrahedron connectivity")
    dim = points.shape[1]
    nodal, elemental = {}, {}
    if "labels" in data:
        elemental["Region"] = np.asarray(data["labels"])
    if dim == 3 and "volumes" in data:
        elemental["Volume [µm³]"] = np.asarray(data["volumes"], dtype=float)
    for field in data["fields"]:
        label = field["name"] + (f" [{field['unit']}]" if field["unit"] else "")
        for part, suffix in [(field, ""), (field.get("imaginary"), " · imaginary")]:
            if not part:
                continue
            target = nodal if dim == 3 else elemental
            if label + suffix in target:
                raise ValueError(f"Duplicate field: {label}")
            target[label + suffix] = np.asarray(part["values"], dtype=float)
            if dim == 3 and "cellValues" in part:
                elemental[label + suffix] = np.asarray(part["cellValues"], dtype=float)
        for key in ("planar", "vectors", "imaginaryVectors"):
            if key in field:
                vectors = np.asarray(field[key], dtype=float)
                if vectors.shape != (len(cells), dim):
                    raise ValueError(f"Invalid vectors for {label}")
                elemental[label + (" · imaginary vector" if key == "imaginaryVectors" else " · vector")] = vectors
    for arrays, length in [(nodal, len(points)), (elemental, len(cells))]:
        for name, a in arrays.items():
            if a.shape not in ((length,), (length, dim)) or not np.isfinite(a).all():
                raise ValueError(f"Invalid field values for {name}")
    return dict(points=points, cells=cells, point_data=nodal, cell_data=elemental)


def write_vtu(data, path):
    """Export a linear simplex grid and displayed fields as VTK XML, with coordinates in µm."""
    from xml.sax.saxutils import quoteattr

    mesh = mesh_arrays(data)
    points, cells = mesh["points"], mesh["cells"]
    n = len(cells)
    dest = Path(path)
    if dest.suffix.lower() != ".vtu":
        raise ValueError("Expected a .vtu destination")
    temp = dest.with_suffix("." + uuid4().hex + ".tmp")
    try:
        with temp.open("x", encoding="utf-8") as stream:
            stream.write(
                '<?xml version="1.0" encoding="UTF-8"?>\n<VTKFile type="UnstructuredGrid" version="0.1" byte_order="LittleEndian"><UnstructuredGrid>\n'
            )
            stream.write(f'<Piece NumberOfPoints="{len(points)}" NumberOfCells="{n}">\n')
            for group, arrays in [
                ("PointData", mesh["point_data"]),
                ("CellData", mesh["cell_data"]),
                ("Points", {"Coordinates [µm]": points}),
                (
                    "Cells",
                    {
                        "connectivity": cells.ravel(),
                        "offsets": np.arange(1, n + 1) * cells.shape[1],
                        "types": np.full(n, 5 if cells.shape[1] == 3 else 10, dtype=np.uint8),
                    },
                ),
            ]:
                stream.write(f"<{group}>\n")
                for name, array in arrays.items():
                    kind = (
                        "UInt8"
                        if group == "Cells" and name == "types"
                        else "Int64"
                        if array.dtype.kind in "iu"
                        else "Float64"
                    )
                    components = 1 if array.ndim == 1 else 3
                    stream.write(
                        f'<DataArray type="{kind}" Name={quoteattr(name)} NumberOfComponents="{components}" format="ascii">\n'
                    )
                    for i in range(0, len(array), 8192):
                        chunk = array[i : i + 8192]
                        if chunk.ndim == 2 and chunk.shape[1] == 2:
                            chunk = np.pad(chunk, ((0, 0), (0, 1)))
                        stream.write(" ".join(map(str, chunk.ravel().tolist())) + "\n")
                    stream.write("</DataArray>\n")
                stream.write(f"</{group}>\n")
            stream.write("</Piece></UnstructuredGrid></VTKFile>\n")
        os.link(temp, dest)
    finally:
        temp.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("design", type=Path)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--resume", action="store_true", help="Reuse matching .ofem checkpoints")
    args = parser.parse_args()
    outputs = [args.directory / ("results." + ext) for ext in ("json", "csv", "npz")]
    for path in outputs:
        if path.exists():
            raise FileExistsError(path)
    table = run_design(
        read_table(args.design),
        args.directory,
        resume=args.resume,
        progress=lambda i, total, _: print(f"{i}/{total}", flush=True),
    )
    for path in outputs:
        write_table(table, path)


if __name__ == "__main__":
    main()
