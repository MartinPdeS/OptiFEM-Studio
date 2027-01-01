"""Validate and compile example files for the offline browser bundle."""

import hashlib
import math
import re
import json
import os
from pathlib import Path
import sys
import yaml
from catalog_receipts import capture, dashboard, digest, preview_motion

loader = getattr(yaml, "CSafeLoader", yaml.SafeLoader)


root = Path(__file__).resolve().parents[1]
library = Path(os.environ.get("OPTIFEM_EXAMPLES", root / "examples")).resolve()
output = root / "frontend/src/generated-examples.json"
fields = json.loads((library / "schema-fields.json").read_text(encoding="utf-8"))


def convert(value):
    if isinstance(value, list):
        return [convert(item) for item in value]
    if not isinstance(value, dict):
        return value
    result = {}
    for key, item in value.items():
        if key not in fields:
            raise ValueError(f"unknown model field {key}")
        target = fields[key]
        if target in result:
            raise ValueError(f"duplicate model field {target}")
        result[target] = convert(item)
    return result


assets = root / "optifem_studio/assets/gallery"
packaged = {}
study_ids = set()
pending = "--previews" in sys.argv
report = library / "validation.json"
results = json.loads(report.read_text(encoding="utf-8")) if report.exists() else {}


def image_url(path):
    if path.is_symlink() or path.suffix not in (".webp", ".png") or not path.resolve().is_relative_to(library):
        raise ValueError(f"Invalid preview path: {path}")
    if not path.exists() and pending:
        return ""
    content = path.read_bytes()
    if not (
        content.startswith(b"RIFF") and content[8:12] == b"WEBP"
        if path.suffix == ".webp"
        else content.startswith(b"\x89PNG\r\n\x1a\n")
    ):
        raise ValueError(f"Invalid preview {path}")
    target = assets / (path.parent.name + "-" + path.name)
    if target in packaged:
        raise ValueError(f"Duplicate packaged image {target}")
    packaged[target] = content
    return "/assets/gallery/" + target.name + "?v=" + hashlib.sha256(content).hexdigest()[:12]


def check_study(study, model):
    key = study["id"]
    if not re.fullmatch("[a-z0-9-]+", key) or key in study_ids:
        raise ValueError("Invalid or duplicate study id")
    study_ids.add(key)
    plan = study["plan"]
    if not plan["axes"] or not plan["metric"] or not plan["title"] or plan["version"] != 1:
        raise ValueError(f"Invalid plan {key}")
    image = library / "studies" / (key + ".webp")
    receipt = image.with_suffix(".json")
    if not pending:
        expected = (
            plan["draws"]
            if plan.get("strategy") or plan["method"] == "Monte Carlo"
            else math.prod(axis["count"] for axis in plan["axes"])
        )
        if json.loads(receipt.read_text(encoding="utf-8")) != dict(dashboard(study, model, image), samples=expected):
            raise ValueError(f"Stale study preview {key}. Run make previews.")
    study["image"] = image_url(image)


entries = {}
for path in sorted(library.glob("*/example.yml")):
    try:
        data = yaml.load(path.read_text(encoding="utf-8"), Loader=loader)
        if not re.fullmatch("[a-z0-9-]+", path.parent.name):
            raise ValueError("Invalid example folder name")
        if not isinstance(data, dict):
            raise ValueError("example must be a mapping")
        for field in ("name", "category", "description", "kind", "thumbnail", "thumbnail_caption"):
            if not isinstance(data.get(field), str) or not data[field]:
                raise ValueError(f"{field} must be a non-empty string")
        if (
            type(data.get("schema_version")) is not int
            or data["schema_version"] != 2
            or type(data.get("catalog_order")) is not int
            or data["catalog_order"] < 0
            or type(data.get("new")) is not bool
        ):
            raise ValueError("unsupported schema version or invalid catalog ordering")
        name = data["name"]
        if name in entries or data["kind"] not in ("section", "volume", "guided"):
            raise ValueError("duplicate name or unsupported kind")
        if "thumbnail_colorbar" in data and (data["kind"] != "section" or type(data["thumbnail_colorbar"]) is not bool):
            raise ValueError("thumbnail_colorbar requires a boolean on a section example")
        for option in ("thumbnail_streamlines", "thumbnail_surface"):
            if option in data and (data["kind"] != "volume" or type(data[option]) is not bool):
                raise ValueError(f"{option} requires a boolean on a volume example")
        if data.get("thumbnail_streamlines") and data.get("thumbnail_surface"):
            raise ValueError("Choose either streamlines or a surface for the thumbnail")
        if "thumbnail_motion" in data:
            motion = data["thumbnail_motion"]
            if motion not in ("rotate", "directions", "wavefield", "redistribution") or data["kind"] == "guided":
                raise ValueError("Choose rotate, directions, wavefield or redistribution for a field preview")
            if motion == "directions" and data["kind"] != "section":
                raise ValueError("Direction markers require a section example")
            if data.get("thumbnail_streamlines"):
                raise ValueError("Choose only one type of preview motion")
        model = data.get("model")
        if not isinstance(model, dict) or model.get("name", name) != name:
            raise ValueError("model must be a mapping with a matching name")
        if data.get("thumbnail_motion") in ("wavefield", "redistribution") and (
            data["kind"] != "volume" or data.get("thumbnail_surface")
            or model.get("physics") not in ("wave", "scattering")
            or (model.get("physics") == "scattering" and data["thumbnail_motion"] != "wavefield")
        ):
            raise ValueError("Wavefield previews require a Maxwell volume without a surface override")
        if data["kind"] == "section" and model.get("project_format_version") != 2:
            raise ValueError("section model must use project format 2")
        if data["kind"] == "volume" and model.get("project_format_version") != 3:
            raise ValueError("volume model must use project format 3")
        if data["kind"] == "guided" and (
            model.get("guided_format_version") != 1
            or not isinstance(model.get("settings"), dict)
            or model["settings"].get("preset") != name
        ):
            raise ValueError("guided model must use format 1 and a matching preset")
        if "refinement" in data:
            reference = data["refinement"]
            levels = reference["levels"]
            grid = model["grid"] if data["kind"] == "volume" else [model["study"]["resolution"]]
            if (
                len(levels) != 3
                or levels[1]["grid"] != grid
                or not 0 < levels[0]["cells"] < levels[1]["cells"] < levels[2]["cells"]
                or not data["studies"]
                or reference["quantity"] not in (
                    data["studies"][0]["plan"]["metric"], *data["studies"][0]["plan"].get("monitors", [])
                )
                or any(
                    type(level["cells"]) is not int
                    or not math.isfinite(level["value"])
                    or len(level["grid"]) != len(grid)
                    or any(type(n) is not int or n < 2 for n in level["grid"])
                    for level in levels
                )
            ):
                raise ValueError("Expected three increasing mesh sizes, a matching preset and finite study measurements")
        if "mesh_reference" in data:
            levels = data["mesh_reference"]
            if (
                not isinstance(levels, list)
                or len(levels) != 3
                or not model.get("flow", {}).get("body_forces")
                or any(
                    not isinstance(row, dict)
                    or any(type(row.get(key)) is not int or row[key] <= 0 for key in ("resolution", "triangles"))
                    or any(type(row.get(key)) not in (int, float) or not math.isfinite(row[key]) for key in ("drag", "lift"))
                    or row["drag"] <= 0
                    for row in levels
                )
                or levels[1]["resolution"] != model["study"]["resolution"]
                or any(not levels[0][key] < levels[1][key] < levels[2][key] for key in ("triangles", "resolution"))
            ):
                raise ValueError("Wind tunnel references require three increasing meshes centered on the preset and finite loads")
        image = path.parent / data["thumbnail"]
        if image.parent != path.parent or image.suffix not in (".webp", ".png"):
            raise ValueError("thumbnail must be a PNG or WebP in the example folder")
        view = data["visualization"]
        if view["default"] not in view["plots"]:
            raise ValueError("Unknown default plot")
        motion_is_lines = data.get("thumbnail_motion") == "redistribution"
        if motion_is_lines:
            if view["plots"][view["default"]]["display"] != "Wavefield":
                raise ValueError("Redistribution previews must open in Wavefield")
        for plot in view["plots"].values():
            modes = {
                "section": ["Map"],
                "volume": ["Streamlines", "Slice", "Surface", "Clip", "Isosurface", "Deformation", "Wavefield"],
                "guided": ["Profile"],
            }
            if plot["display"] not in modes[data["kind"]]:
                raise ValueError("Unsupported plot display")
            if "deformation_scale" in plot:
                scale = plot["deformation_scale"]
                if plot["display"] != "Deformation" or type(scale) not in (int, float) or not math.isfinite(scale) or scale < 1:
                    raise ValueError("Deformation scale requires a deformation plot and a finite factor of at least one")
            if plot["display"] == "Wavefield":
                width = plot.get("line_width", 100)
                if data.get("thumbnail_motion") not in ("wavefield", "redistribution") or type(width) is not int or not 25 <= width <= 200:
                    raise ValueError("Wavefield requires a wavefield or redistribution preview and line width from 25 to 200")
            if data["kind"] != "guided" and (
                not plot.get("field")
                or plot["palette"]
                not in ("Auto", "Marine", "Ocean", "Thermal", "Inferno", "Magma", "Viridis", "Balance", "Phase", "Gray")
            ):
                raise ValueError("Invalid field or palette")
            if data["kind"] == "volume" and (
                plot["axis"] not in (0, 1, 2)
                or not 0 <= plot["position"] <= 1
                or ("camera" in plot) == ("direction" in plot)
                or plot.get("camera", "iso") not in ("x", "y", "z", "iso")
            ):
                raise ValueError("Invalid slice or camera")
            if "direction" in plot:
                direction = plot["direction"]
                up = plot.get("up", "z")
                if up not in ("x", "y", "z") or len(direction) != 3 or not all(math.isfinite(v) for v in direction):
                    raise ValueError("Invalid camera direction")
                if not any(direction[i] for i in range(3) if "xyz"[i] != up):
                    raise ValueError("Camera direction must not be parallel to up")
            if (
                not 0.1 <= plot.get("zoom", 1) <= 8
                or not 0 <= plot.get("opacity", 0.16) <= 1
                or not 0 <= plot.get("level", 0.45) <= 1
            ):
                raise ValueError("Invalid camera zoom, shell opacity or isosurface level")
            if any(type(plot.get(key, False)) is not bool for key in ("paths", "flow", "cross", "mesh")):
                raise ValueError("Expected a boolean overlay switch")
            if plot["display"] in ("Profile", "Isosurface") and ("mesh" in plot or "mesh_opacity" in plot):
                raise ValueError("Mesh overlays require a map, slice, clip, surface or deformation")
            opacity = plot.get("mesh_opacity", 1)
            if type(opacity) not in (int, float) or not 0 <= opacity <= 1:
                raise ValueError("Expected mesh_opacity between 0 and 1")
            if plot.get("density", 6) not in (4, 6, 9):
                raise ValueError("Invalid streamline density")
            if "range" in plot:
                lo, hi = plot["range"]
                if not math.isfinite(lo) or not math.isfinite(hi) or lo >= hi:
                    raise ValueError("Invalid plot range")
        checks = data["validation"]
        if checks["finite_fields"] is not True or not isinstance(checks["required_fields"], list):
            raise ValueError("Invalid field checks")
        for metric in checks.get("metrics", []):
            if not metric["name"] or not math.isfinite(metric["expected"]) or not 0 <= metric["tolerance"] < math.inf:
                raise ValueError("Invalid metric check")
        for study in data["studies"]:
            check_study(study, model)
        images = {"solution": image_url(image)}
        motion = preview_motion(data)
        if motion:
            images["time"] = image_url(path.parent / "time.webp")
        if data["kind"] != "guided":
            for mode in ("geometry", "mesh"):
                images[mode] = image_url(path.parent / (mode + ".webp"))
        receipt = path.parent / "capture.json"
        if not pending and json.loads(receipt.read_text(encoding="utf-8")) != capture(data, path.parent):
            raise ValueError("Stale model preview. Run make previews.")
        converted = convert(model)
        record = results.get(name, {})
        verified = record.get("inputs") == digest([converted, checks, view]) and not record.get("error")
        entries[name] = {
            **data,
            "model": converted,
            "motion": motion,
            "verified": verified and not pending,
            "failure": record.get("error") if record.get("inputs") == digest([converted, checks, view]) else None,
            "image": images["solution"],
            "images": images,
        }
    except (OSError, ValueError, KeyError, TypeError, yaml.YAMLError) as error:
        raise SystemExit(f"{path}: {error}") from error
if len({entry["catalog_order"] for entry in entries.values()}) != len(entries):
    raise SystemExit("Duplicate catalog order")
if not entries:
    raise SystemExit("No examples found")
standalone = []
for path in sorted((library / "studies").glob("*.yml")):
    study = yaml.load(path.read_text(encoding="utf-8"), Loader=loader)
    check_study(study, study["source"])
    standalone.append(study)
if "--validate-only" in sys.argv:
    if pending:
        raise SystemExit("Full validation requires capture receipts")
    invalid = sorted(name for name, entry in entries.items() if not entry["verified"])
    if invalid or set(results) != set(entries):
        raise SystemExit(f"Unverified or stale validation records: {invalid + sorted(set(results)-set(entries))}")
    print(f"Verified {len(entries)} model records and {len(study_ids)} study captures in {library}")
    raise SystemExit(0)
if "--check" not in sys.argv:
    assets.mkdir(exist_ok=True)
for target, content in packaged.items():
    if not target.exists() or target.read_bytes() != content:
        if "--check" in sys.argv:
            raise SystemExit(f"Stale packaged image {target}")
        target.write_bytes(content)
for target, content in [(output, entries), (output.with_name("generated-studies.json"), standalone)]:
    compiled = json.dumps(content, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n"
    if "--check" in sys.argv:
        if not target.exists() or target.read_text(encoding="utf-8") != compiled:
            raise SystemExit("Compiled examples are stale; run tools/compile_examples.py")
    else:
        target.write_text(compiled, encoding="utf-8")
print(f"Validated {len(entries)} examples and {len(study_ids)} studies")
