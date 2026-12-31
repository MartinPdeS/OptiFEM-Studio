"""Lossless array frames for editor solves and compact projections for studies."""

from hashlib import sha256
import json
from pathlib import Path
from time import perf_counter

import numpy as np

from .automation import study_readings

_PREVIEW = json.loads(Path(__file__).with_name("study_preview.json").read_text(encoding="utf-8"))


def project_result(run, mode, fields):
    """Project after verification and reduction, keeping original mesh connectivity for previews."""
    data = run.data
    report = run.verify()
    if mode == "full":
        return {**data, "verification": report, "runtime": run.runtime}
    readings = study_readings(data)
    if mode == "metrics":
        quality = data["quality"]
        if isinstance(quality, list):
            counts, _ = np.histogram(quality, bins=10, range=(0, 1))
            quality = dict(minimum=min(quality), histogram=counts.tolist())
        return {"readings": readings, "verification": report, "quality": quality}
    if mode != "preview" or not isinstance(fields, list) or not all(isinstance(f, str) for f in fields):
        raise ValueError("Choose full, metrics or preview with field names.")
    names = [f["name"] for f in data["fields"]]
    primary = names[0] if names else None
    wanted = {name or primary for name in fields}
    companions = _PREVIEW["planarVectors"]
    vectors = {companions.get(name) for name in wanted}
    view = {key: data[key] for key in _PREVIEW["resultKeys"] if key in data}
    view.update(
        primaryField=primary,
        fieldNames=names,
        fields=[f for f in data["fields"] if f["name"] in wanted or (f["name"] in vectors and f.get("planar"))],
    )
    return {"readings": readings, "verification": report, "view": view}


def write_frame(stream, result, profile, previous_mesh=None, *, compact=False):
    """Write length, padded UTF-8 envelope and consecutive little-endian arrays."""
    started = perf_counter()
    buffers = []
    arrays = []
    data = result.get("view", result)
    if "view" in result:
        # Only coordinates and connectivity are shared. Labels and other
        # attributes can change on an identical mesh.
        geometry = sha256()
        for key in ("points", "cells"):
            values = np.asarray(data[key], dtype="<f8")
            geometry.update(str(values.shape).encode())
            geometry.update(values)
            data[key] = values
        profile["geometry"] = geometry.hexdigest()
        if previous_mesh == profile["geometry"]:
            del data["points"], data["cells"]
            profile["shared"] = True
    if "fields" in data:
        data["fields"] = [dict(field) for field in data["fields"]]
    sources = [([], data)]
    for index, field in enumerate(data.get("fields", [])):
        sources.append((["fields", index], field))
        if field.get("imaginary"):
            field["imaginary"] = dict(field["imaginary"])
            sources.append((["fields", index, "imaginary"], field["imaginary"]))
    if data.get("timeline", {}).get("samples"):
        histories = list(data["timeline"]["samples"])
        data["timeline"] = dict(data["timeline"], samples=histories)
        sources.append((["timeline", "samples"], histories))
    for path, source in sources:
        keys = (
            range(len(source))
            if isinstance(source, list)
            else (
                "points",
                "cells",
                "labels",
                "quality",
                "volumes",
                "ratios",
                "values",
                "vectors",
                "imaginaryVectors",
                "cellValues",
                "planar",
                "displacementNm",
                "quadratic",
            )
        )
        for key in keys:
            values = source[key] if isinstance(source, list) else source.get(key)
            if not isinstance(values, np.ndarray) and (
                not isinstance(values, list) or (len(values) < 64 and not isinstance(source, list))
            ):
                continue
            array = np.asarray(values)
            if array.ndim not in (1, 2) or array.dtype.kind not in "iuf" or not array.size:
                continue
            if not np.isfinite(array).all():
                raise ValueError("Non-finite result array.")
            # Geometry IDs are integral even after the floating-point mesh fingerprint.
            indices = compact and not path and key in ("cells", "labels", "primitiveBits")
            if indices and (array.min() < 0 or array.max() > 0xffffffff or not np.equal(array, np.floor(array)).all()):
                indices = False
            array = np.ascontiguousarray(array, dtype="<u4" if indices else "<f8")
            buffers.append(memoryview(array).cast("B"))
            if array.nbytes % 8:
                buffers.append(bytes(-array.nbytes % 8))
            arrays.append([path, key, array.shape, "u32"] if indices else [path, key, array.shape])
            source[key] = None
    meta = json.dumps(dict(result=result, arrays=arrays), allow_nan=False, separators=(",", ":")).encode()
    meta += b" " * (-len(meta) % 8)
    profile["packingMs"] = (perf_counter() - started) * 1000
    size = 8 + len(meta) + sum(map(len, buffers))
    stream.write(json.dumps(dict(binary=size, profile=profile), allow_nan=False).encode() + b"\n")
    stream.write(len(meta).to_bytes(8, "little"))
    stream.write(meta)
    for buffer in buffers:
        stream.write(buffer)
    stream.flush()
