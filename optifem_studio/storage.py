"""Binary output for the Python study API, isolated from the editor's JSON contract."""

from contextvars import ContextVar
from pathlib import Path
import numpy as np
import OptiFEM

from .environment import runtime_manifest
from ._formats import BINARY

destination = ContextVar("studio_binary_result", default=None)


def samples(values):
    """Keep numerical buffers for binary runs and return lists for the browser JSON transport."""
    return values if destination.get() is not None else values.tolist()


def save_result(result, store):
    """Write large arrays once. Metadata records names, association and SI coordinate scale."""
    data = dict(result.data)
    if "points" not in data or "cells" not in data:
        raise ValueError("Binary export requires a mesh result")
    points = np.asarray(data.pop("points"))
    cells = np.asarray(data.pop("cells"))
    store.mesh(points * 1e-6, cells)
    fields = []
    for i, source in enumerate(data.pop("fields", [])):
        field = dict(source)
        keys = {}
        for key in ("values", "cellValues", "vectors", "imaginaryVectors", "planar", "quadratic"):
            if key not in field:
                continue
            values = np.asarray(field.pop(key))
            name = f"field-{i}-{key}"
            location = (
                "sample" if key == "quadratic" else "node" if key == "values" and points.shape[1] == 3 else "cell"
            )
            if location == "node" and len(values) != len(points):
                location = "cell"
            store.put(name, values, unit=field["unit"], location=location)
            store[name].attrs["label"] = field["name"]
            keys[key] = name
        fields.append(dict(field, arrays=keys))
    for key in ("labels", "ratios", "quality", "volumes", "primitiveBits", "displacementNm", "sampleIds"):
        if key in data and not isinstance(data[key], dict):
            store.put(
                key,
                data.pop(key),
                unit={"volumes": "µm³", "displacementNm": "nm"}.get(key, "1"),
                location="sample" if key == "sampleIds" else "node" if key == "displacementNm" else "cell",
            )
    if "farField" in data:
        store.put("farField", data.pop("farField"), unit="mixed")
    for i, phasor in enumerate(data.pop("phasors", [])):
        store.put(f"phasor-{i}", phasor, unit="E (V/m), H (A/m)", location="cell")
    if "timeline" in data:
        timeline = dict(data["timeline"])
        for i, series in enumerate(timeline.pop("samples", [])):
            for time, frame in zip(np.linspace(0, timeline["duration"] * 1e-9, len(series)), series, strict=True):
                store.append(f"history-{i}", time, frame, unit=fields[i]["unit"])
        data["timeline"] = timeline
    store.set_metadata(
        dict(
            schema=BINARY,
            model=result.model,
            inputs=result.source.inputs(),
            study=result.study.definition(),
            runtime=result.runtime,
            observables=result.observables,
            fields=fields,
            verification=result.verify(),
            seconds=result.seconds,
            data=data,
        )
    )


def run_to(model, path, *, study, resume=False, progress=None):
    """Publish one completed run or validate all chunks of a matching checkpoint."""
    path = Path(path)
    if study.operation not in ("mesh", "solve", "refine"):
        raise ValueError("Binary jobs require a mesh, solve or refinement study")
    if resume and path.exists():
        with OptiFEM.ResultStore(path) as store:
            record = store.validate()
            if (
                not isinstance(record, dict)
                or record.get("schema") != BINARY
                or record.get("inputs") != model.inputs()
                or record.get("study") != study.definition()
                or record.get("runtime") != runtime_manifest()
            ):
                raise ValueError("Checkpoint does not match model, study or runtime")
            return record
    with OptiFEM.ResultStore(path, create=True) as store:
        # Adaptive comparison uses overlapping trial meshes. Only persist the accepted one.
        token = destination.set(store if study.operation != "refine" else None)
        try:
            result = study.run(model, progress=progress)
            save_result(result, store)
            return store.metadata
        finally:
            destination.reset(token)


def result_router(path):
    """Expose one administrator-selected result with bounded, read-only binary windows."""
    from fastapi import APIRouter, HTTPException, Query
    from fastapi.responses import Response
    from io import BytesIO

    router = APIRouter(prefix="/api/result")

    @router.get("")
    def inventory():
        """Only field descriptors are public, never the source model or server path."""
        with OptiFEM.ResultStore(path) as store:
            return dict(
                fields={
                    key: dict(
                        shape=value.shape,
                        unit=value.attrs["unit"],
                        location=value.attrs["location"],
                        label=value.attrs.get("label", key),
                    )
                    for key, value in store.file["fields"].items()
                },
                mesh={key: store.file[key].shape for key in ("points", "cells") if key in store.file},
                frames={
                    key: dict(shape=group["values"].shape, unit=group.attrs["unit"])
                    for key, group in store.file["frames"].items()
                },
            )

    @router.get("/nodes/{name}")
    def nodes(
        name: str,
        start: int = Query(0, ge=0),
        count: int = Query(4096, ge=1, le=16384),
        stride: int = Query(1, ge=1, le=4096),
    ):
        """Stream xyz in metres and one scalar as little-endian float64 rows."""
        with OptiFEM.ResultStore(path) as store:
            if name not in store.file["fields"].keys() or "points" not in store.file:
                raise HTTPException(404, "Unknown nodal field")
            points = store.file["points"]
            field = store[name]
            if (
                points.ndim != 2 or points.shape[1] != 3 or field.shape != (len(points),)
                or field.attrs["location"] != "node" or field.dtype.kind not in "iuf"
            ):
                raise HTTPException(422, "Choose a scalar field on 3D nodes")
            if start >= len(points):
                raise HTTPException(416, "Start outside result")
            if count * stride > 1048576:
                raise HTTPException(413, "Request a smaller window")
            rows = slice(start, start + count * stride, stride)
            values = np.column_stack((points[rows], field[rows])).astype("<f8", copy=False)
            return Response(values.tobytes(), media_type="application/octet-stream")

    @router.get("/{kind}/{name}")
    def window(
        kind: str,
        name: str,
        start: int = Query(0, ge=0),
        count: int = Query(4096, ge=1, le=65536),
        stride: int = Query(1, ge=1, le=4096),
        frame: int = Query(0, ge=0),
    ):
        """Return a NumPy payload for a contiguous or strided window, at most 8 MiB."""
        with OptiFEM.ResultStore(path) as store:
            if kind == "mesh" and name in ("points", "cells") and name in store.file:
                data = store.file[name]
            elif kind == "fields" and name in store.file["fields"].keys():
                data = store[name]
            elif kind == "frames" and name in store.file["frames"].keys():
                data = store.file["frames"][name]["values"]
                if frame >= len(data):
                    raise HTTPException(416, "Frame outside result")
            else:
                raise HTTPException(404, "Unknown dataset")
            shape = data.shape[1:] if kind == "frames" else data.shape
            if start >= shape[0]:
                raise HTTPException(416, "Start outside result")
            if count * stride > 1048576 or count * int(np.prod(shape[1:])) * data.dtype.itemsize > 8 * 1024**2:
                raise HTTPException(413, "Request a smaller window")
            rows = slice(start, start + count * stride, stride)
            buffer = BytesIO()
            np.save(buffer, data[frame, rows] if kind == "frames" else data[rows], allow_pickle=False)
            return Response(buffer.getvalue(), media_type="application/octet-stream")

    return router
