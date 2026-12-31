"""Small, process-local verification checkpoints and grid study evidence."""
from collections import OrderedDict
import json

import numpy as np
import OptiFEM

# Serialized copies prevent changes to accepted fields from contaminating a later solve.
# The cache dies with the worker. Large results are regenerated from their input model.
_CACHE_BYTES = 16 * 1024**2
_LEVEL_BYTES = 4 * 1024**2


class VerificationPlan:
    """One interactive mesh sequence. Never accept numerical results from a client."""

    def __init__(self, *, saved=None, uniform=False):
        self.saved = saved if saved is not None else OrderedDict()
        self.uniform = uniform
        self.frames = []
        self.remaining = _CACHE_BYTES

    def remember(self, model, data):
        """Cache small independent solves only. Optical branches require their tracking state."""
        if (len(data.get("cells", ())) > 30000 or data.get("timeline") or data.get("channel")
                or model.get("flow") or model.get("adaptiveTarget") or model.get("bisections")
                or (model["format"] == 2 and model["physics"].get("optical"))):
            return
        key = json.dumps(model, sort_keys=True, separators=(",", ":"))
        try:
            blob = json.dumps(data, allow_nan=False, separators=(",", ":")).encode()
        except (ValueError, TypeError):
            return
        if len(blob) + len(key) > _LEVEL_BYTES:
            return
        self.saved[key] = blob
        self.saved.move_to_end(key)
        while sum(len(k)+len(v) for k, v in self.saved.items()) > _CACHE_BYTES:
            self.saved.popitem(last=False)

    def lookup(self, model):
        """Exact model equality includes physics, mesh, material and solver settings."""
        key = json.dumps(model, sort_keys=True, separators=(",", ":"))
        value = self.saved.get(key)
        return json.loads(value) if value is not None else None

    def record(self, model, result, row):
        """Keep a bounded set of replayable solutions outside exported result data."""
        self.remember(model, result)
        key = json.dumps(model, sort_keys=True, separators=(",", ":"))
        blob = self.saved.get(key)
        frame = {}
        if len(key) <= self.remaining:
            frame["model"] = model
            self.remaining -= len(key)
            if blob and len(blob) <= self.remaining:
                frame["data"] = json.loads(blob)
                self.remaining -= len(blob)
        self.frames.append(frame)
        # Report actual algebraic sizes only when the solver exposes them.
        size = result.get("resources", {}).get("unknowns") or result.get("diagnostics", {}).get("unknowns")
        if size:
            row["dofs"] = int(size)
        elif uniform_scalar(model) or (
            model["format"] == 3 and model["physics"] in ("heat", "current", "static")
            and not any(model.get(k) for k in ("analysis", "equations", "structural", "ac", "transient", "feedback"))
        ):
            row["dofs"] = len(result["points"])
        if self.uniform:
            points = np.asarray(result["points"])
            axes = [np.unique(axis) for axis in points.T]
            if np.prod([len(axis) for axis in axes]) == len(points) and all(
                len(axis) > 1 and np.allclose(np.diff(axis), axis[1]-axis[0], atol=0, rtol=1e-7) for axis in axes
            ):
                row["spacing"] = [float(axis[1]-axis[0])*1e-6 for axis in axes]


def uniform_scalar(model):
    """Only plain static P1 scalar boxes qualify for uniform grid extrapolation."""
    if any(model.get(k) for k in ("items", "hardware", "windTunnel", "equations", "transient", "flow",
                                  "analysis", "structural", "adaptiveStrips", "qualityPasses", "bisections",
                                  "layerGrading", "adaptiveTarget", "adaptiveMesh", "ac", "feedback", "composition")):
        return False
    physics = model["physics"]
    if model["format"] == 3:
        return physics in ("heat", "current", "static")
    return not physics["optical"] and bool(physics["heat"]) != (physics["electric"] != "off")


def grid_estimate(history):
    """Use actual axis spacings and OptiFEM's stability tests, never adaptive cell counts."""
    if len(history) < 4 or any("spacing" not in row for row in history):
        return {"reason": "Four uniform grids are required."}
    axes = np.array([r["spacing"] for r in history])
    ratios = axes[:-1] / axes[1:]
    if ratios.min() < 1.1 or not np.allclose(ratios, ratios.flat[0], rtol=1e-7):
        return {"reason": "Grid spacing ratios differ."}
    values = np.array([r["value"] for r in history])
    estimate = OptiFEM.refinement_estimate(spacings=axes[:, 0], values=values)
    if estimate["limit"] is not None and abs(values[-1]) > np.finfo(float).eps * np.max(abs(values)):
        # NASA NPARC, Examining Spatial (Grid) Convergence, safety factor for 3+ grids.
        estimate["gciPercent"] = float(125 * estimate["correction"] / abs(values[-1]))
    return estimate
