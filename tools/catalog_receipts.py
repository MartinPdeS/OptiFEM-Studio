"""Fingerprint the simulation inputs and the images rendered from them."""

import hashlib
import json


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, allow_nan=False).encode()).hexdigest()


def animated_preview(item):
    """Include both physical timelines and illustrative streamline motion."""
    if item.get("thumbnail_streamlines"):
        return True
    model = item["model"]
    flow = model.get("flow") or {}
    equations = model.get("equations")
    if equations:
        return model.get("project_format_version") == 3 and bool(equations[0].get("evolution"))
    return bool(
        model.get("transient") or (model.get("fluid") or {}).get("duration")
        or flow.get("steps") or flow.get("wake") or flow.get("particles")
    )


def capture(item, folder, *, posters_only=False):
    paths = [folder / item["thumbnail"]]
    if not posters_only and animated_preview(item):
        paths.append(folder / "time.webp")
    if item["kind"] != "guided":
        paths.extend([folder / "geometry.webp", folder / "mesh.webp"])
    return {
        "inputs": digest([item["model"], item["visualization"]]),
        **({"thumbnail_colorbar": item.get("thumbnail_colorbar", False)} if item["kind"] == "section" else {}),
        **({"thumbnail_streamlines": True} if item.get("thumbnail_streamlines") else {}),
        **({"thumbnail_surface": True} if item.get("thumbnail_surface") else {}),
        "images": {path.name: hashlib.sha256(path.read_bytes()).hexdigest() for path in paths},
    }


def dashboard(study, model, image):
    return {
        "inputs": digest([model, study["plan"]]),
        "image": hashlib.sha256(image.read_bytes()).hexdigest(),
    }
