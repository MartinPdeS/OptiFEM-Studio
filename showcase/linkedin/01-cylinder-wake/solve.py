"""From Studio's checkout run this script with the matching OptiFEM engine."""

import json
from pathlib import Path
import numpy as np
from optifem_studio.builder import calculate

out = Path(__file__).resolve().parent
project = json.loads((out.parents[2] / "frontend/src/generated-examples.json").read_text())["Cylinder wake"]["model"]
for resolution in (96, 120):
    project["study"]["res"] = resolution
    result = calculate(project=project, solve=True)
    data = result["channel"]
    points = np.asarray(result["points"]) / 1000  # mm
    cells = np.asarray(result["cells"])
    centers = points[cells].mean(axis=1)
    probe = np.argmin(np.linalg.norm(centers, axis=1))
    v = np.array([frame[0]["planar"][probe][1] for frame in data["frames"]])  # mm/s
    curl = np.array([frame[2]["values"] for frame in data["frames"]])  # 1/s
    t = np.linspace(0, data["duration"], len(v))  # ms from end of warm-up
    i = np.flatnonzero((v[:-1] <= 0) & (v[1:] > 0))
    crossings = t[i] - v[i] * np.diff(t)[i] / np.diff(v)[i]
    period = np.mean(np.diff(crossings))
    print(
        resolution,
        centers[probe],
        points.min(0),
        points.max(0),
        cells.shape,
        curl.shape,
        np.percentile(curl, [0, 5, 50, 95, 100]),
        crossings,
        period,
        1000 / period,
        v.round(1),
    )
    np.savetxt(
        out / f"probe-{resolution}.csv",
        np.c_[t, v],
        delimiter=",",
        header="time_ms,transverse_velocity_mm_s",
        comments="",
    )
    if resolution == 120:
        np.savez_compressed(
            out / "wake.npz", points=points, cells=cells, probe=centers[probe], v=v, t=t, curl=curl, period=period
        )
