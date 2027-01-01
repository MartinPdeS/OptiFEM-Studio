"""Fingerprint the simulation inputs and the images rendered from them."""

import hashlib
import json


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, allow_nan=False).encode()).hexdigest()


def preview_motion(item):
    """Use solved motion first. Camera movement and planar markers are opt-in."""
    model = item["model"]
    if item.get("thumbnail_streamlines"):
        return "streamlines"
    flow = model.get("flow") or {}
    equations = model.get("equations")
    if ((model.get("analysis") or {}).get("kind") in ("impact", "acoustic", "resonance", "induction", "electrode", "sloshing", "ultrasound", "pack", "sonication") or model.get("transient") or (model.get("fluid") or {}).get("duration")
            or flow.get("steps") or flow.get("wake") or flow.get("particles")
            or (equations and item["kind"] == "volume" and equations[0].get("evolution"))):
        return "timeline"
    if item["kind"] == "volume" and (model.get("analysis") or {}).get("kind") in (
        "modes", "rotation", "swirlDrive", "axialStage", "pmDrive", "windDrive", "voicecoil", "tunedtower", "fluxgear", "recuperator"
    ):
        return "deformation"
    if item.get("thumbnail_motion") == "rotate":
        return "surface" if item["kind"] == "section" else "orbit"
    return item.get("thumbnail_motion")


def capture(item, folder, *, posters_only=False):
    paths = [folder / item["thumbnail"]]
    motion = preview_motion(item)
    if not posters_only and motion:
        paths.append(folder / "time.webp")
    if item["kind"] != "guided":
        paths.extend([folder / "geometry.webp", folder / "mesh.webp"])
    return {
        "inputs": digest([item["model"], item["visualization"]]),
        **({"thumbnail_colorbar": item.get("thumbnail_colorbar", False)} if item["kind"] == "section" else {}),
        **({"thumbnail_streamlines": True} if item.get("thumbnail_streamlines") else {}),
        **({"thumbnail_surface": True} if item.get("thumbnail_surface") else {}),
        **({"motion": motion} if motion else {}),
        "images": {path.name: hashlib.sha256(path.read_bytes()).hexdigest() for path in paths},
    }


def dashboard(study, model, image):
    return {
        "inputs": digest([model, study["plan"]]),
        "image": hashlib.sha256(image.read_bytes()).hexdigest(),
    }
