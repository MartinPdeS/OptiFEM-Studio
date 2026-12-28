"""Fingerprint the simulation inputs and the images rendered from them."""

import hashlib
import json


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, allow_nan=False).encode()).hexdigest()


def capture(item, folder):
    paths = [folder / item["thumbnail"]]
    if item["kind"] != "guided":
        paths.extend([folder / "geometry.webp", folder / "mesh.webp"])
    return {
        "inputs": digest([item["model"], item["visualization"]]),
        "images": {path.name: hashlib.sha256(path.read_bytes()).hexdigest() for path in paths},
    }


def dashboard(study, model, image):
    return {
        "inputs": digest([model, study["plan"]]),
        "image": hashlib.sha256(image.read_bytes()).hexdigest(),
    }
