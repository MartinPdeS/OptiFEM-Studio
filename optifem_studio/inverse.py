"""Small fixed-domain material studies and weighted calibration for Studio."""

import csv
from io import StringIO

import numpy as np
import OptiFEM as fem

from .sensitivity import SensitivityStudy


def specimen(kind, refinement, *, full_end=False):
    """Build a 20 × 10 mm plate or a 2 mm thick cantilever under a unit load."""
    solid = kind == "elastic"
    if solid:
        mesh = fem.box_mesh(
            size=[0.02, 0.01, 0.002], shape=[12 * refinement + 1, 6 * refinement + 1, 2 * refinement + 1]
        )
    else:
        mesh = fem.rectangle_mesh(size=(0.02, 0.01), shape=(12 * refinement, 6 * refinement))
    if kind == "duct":
        # Fully developed axial velocity under a unit pressure drop per metre.
        return dict(space=mesh, load=mesh.integral_weights(), fixed=["x_min", "x_max", "y_min", "y_max"])
    faces = mesh.boundary_facets
    selected = np.zeros(len(faces))
    selected[mesh.face_indices(name="x_max")] = 1
    if not full_end and not solid:
        selected *= mesh.points[faces, 1].mean(axis=1) > 0.005
    weights = mesh.integral_weights(coefficient=selected, boundary=True)
    load = weights / weights.sum()
    if solid:
        load = load[:, None] * [0, -1, 0]
    return dict(space=mesh, load=load, poisson=0.3 if solid else None)


def calibrate(kind, data):
    """Fit offset and positive compliance from independent known standard errors."""
    if not isinstance(data, str) or len(data) > 60000:
        raise ValueError("Supply a CSV of at most 60,000 characters.")
    try:
        reader = csv.reader(StringIO(data), strict=True)
        if next(reader, None) != ["load", "response", "sigma", "set"]:
            raise ValueError("Use the header load,response,sigma,set.")
        rows = list(reader)
    except csv.Error as error:
        raise ValueError("Invalid CSV quoting.") from error
    if not 3 <= len(rows) <= 1000 or any(len(row) != 4 or row[3] not in ("fit", "test") for row in rows):
        raise ValueError("Provide 3–1000 rows with four columns and fit or test labels.")
    x, y, sigma = np.asarray([r[:3] for r in rows], dtype=float).T
    fit = np.array([r[3] == "fit" for r in rows])
    if not np.all(np.isfinite([x, y, sigma])) or min(sigma) <= 0 or fit.all() or fit.sum() < 2:
        raise ValueError("Use finite observations, positive uncertainties, two fit rows and a held-out test.")
    with np.errstate(all="raise"):
        matrix = np.column_stack([np.ones_like(x), x])
        weighted = matrix[fit] / sigma[fit, None]
        scale = np.linalg.norm(weighted, axis=0)
        if min(scale) == 0 or np.linalg.cond(weighted / scale) > 1e8:
            raise ValueError("Use more distinct calibration loads to identify the slope.")
        q, r = np.linalg.qr(weighted / scale)
        inverse = np.linalg.inv(r) / scale[:, None]
        intercept, slope = inverse @ (q.T @ (y[fit] / sigma[fit]))
        if slope <= 0:
            raise ValueError("The estimated response must increase with load.")
        reference = fem.material_response(**specimen(kind, 2, full_end=True), coefficient=1.0).value
        prediction = matrix @ [intercept, slope]
        residual = y - prediction
        return dict(
            coefficient=reference / slope,
            standardError=reference * np.linalg.norm(inverse[1]) / slope**2,
            offset=intercept,
            condition=np.linalg.cond(weighted / scale),
            holdoutRMSE=np.sqrt(np.mean(residual[~fit] ** 2)),
            prediction=prediction.tolist(),
            standardizedResidual=(residual / sigma).tolist(),
        )


def inverse_report(*, project):
    """Design a filtered material distribution or infer a uniform coefficient."""
    if not isinstance(project, dict) or project.get("kind") not in ("thermal", "electric", "elastic", "duct"):
        raise ValueError("Choose thermal, electric, duct or elastic response.")
    if not hasattr(fem, "material_response"):
        raise ValueError("Install the matching OptiFEM engine with material_response.")
    kind = project["kind"]
    if "csv" in project:
        return calibrate(kind, project["csv"])
    for key, low, high in (
        ("fill", 10, 90),
        ("margin", 0, 5),
        ("radius", 0, 3),
        ("iterations", 1, 25),
        ("target", 0.01, 20),
        ("bias", 0, 20),
    ):
        value = project[key]
        if type(value) not in ((float, int) if key == "target" else (int,)) or not low <= value <= high:
            raise ValueError(f"Check {key} ({low}–{high}).")
    fill = project["fill"] / 100
    floor, contrast = {"thermal": (1.0, 19.0), "electric": (1.0, 99.0), "elastic": (1e9, 69e9), "duct": (0.001, 0.009)}[
        kind
    ]
    y, x = np.indices((6, 12)).reshape(2, -1)
    active = (x >= project["margin"]) & (x < 12 - project["margin"])
    coords = np.stack([x[active], y[active]], axis=1)
    sharpness = project.get("sharpness", 1)
    feedback = project.get("feedback", 0)
    partitions = project.get("partitions", 0)
    if type(sharpness) is not int or not 1 <= sharpness <= 4:
        raise ValueError("Choose projection sharpness from 1 to 4.")
    if type(feedback) is not int or not 0 <= feedback <= 100 or (feedback and kind != "thermal"):
        raise ValueError("Feedback is available for heat spreaders only, from 0 to 100 %/K.")
    if (
        type(partitions) is not int
        or not 0 <= partitions <= 8
        or (partitions and (partitions == 1 or kind == "elastic"))
    ):
        raise ValueError("Choose direct or 2–8 subdomains for a scalar design.")
    try:
        from OptiFEM.topology import DensityFilter
        from OptiFEM.material_design import regulated_heater
    except ImportError as error:
        if sharpness != 1 or feedback or partitions:
            raise ValueError("Update OptiFEM to use the advanced design controls.") from error
        # Older engines support the original 72-site design only.
        distances = np.linalg.norm(coords[:, None] - coords, axis=2)
        kernel = np.maximum(0, 1 + project["radius"] - distances)
        kernel /= kernel.sum(axis=1, keepdims=True)
        design_filter = None
    else:
        design_filter = DensityFilter(points=coords, radius=1 + project["radius"])
    models = []
    levels = (1, 2) if kind == "elastic" else (1, 2, 4, 8)
    for level in levels:
        model = specimen(kind, level)
        mesh = model["space"]
        if partitions:
            model["partitions"] = np.minimum((mesh.points[:, 0] * partitions / 0.02).astype(int), partitions - 1)
            model["rtol"] = 1e-11
        centers = mesh.points[mesh.cells, :2].mean(axis=1)
        ix, iy = (centers * 600).astype(int).T
        models.append((model, 12 * iy + ix))

    def density(params):
        if design_filter is not None:
            values, pullback = design_filter.project(parameters=params, fill=fill, sharpness=sharpness)
        else:
            filtered = kernel @ params
            low, high = -20.0, 20.0
            for _ in range(55):
                mid = (low + high) / 2
                values = 1 / (1 + np.exp(-filtered - mid))
                if values.mean() < fill:
                    low = mid
                else:
                    high = mid

            def pullback(g):
                slope = values * (1 - values)
                return kernel.T @ (slope * (g - g @ slope / slope.sum()))

        rho = np.full(72, fill)
        rho[active] = values
        return rho, pullback

    def solve(rho, level=0):
        model, indices = models[level]
        response = fem.material_response(**model, coefficient=floor + contrast * rho[indices] ** 2)
        return regulated_heater(response=response, feedback=feedback / 100) if feedback else response

    start = np.zeros(len(coords))
    initial = solve(density(start)[0]).value

    def objective(params):
        rho, pullback = density(params)
        result = solve(rho)
        g = np.bincount(models[0][1], weights=result.gradient, minlength=72)[active] * 2 * contrast * rho[active]
        return result.value / initial, pullback(g) / initial

    study = SensitivityStudy(objective)
    checks = study.check(start, directions=np.random.default_rng(42).normal(size=(2, len(start))), atol=1e-7)
    if not all(row["passed"] for row in checks):
        raise ValueError("Gradient audit failed. Optimization stopped.")
    tilt = project["bias"] / 100 * (2 * coords[:, 1] / 5 - 1)
    result = study.minimize(
        initial=start,
        bounds=np.tile([-5.0, 5.0], (len(start), 1)),
        iterations=project["iterations"],
        offsets=[tilt, -tilt] if project["bias"] else None,
    )
    rho, _ = density(result.parameters)
    samples = []
    for i in range(len(models)):
        response = solve(rho, i)
        samples.append(response.value)
    final, fine = samples[0], samples[-1]
    changes = 100 * np.abs(np.diff(samples) / samples[1:])
    change = float(max(changes[-2:]))
    estimate = (
        fem.refinement_estimate(spacings=1 / (600 * np.array(levels)), values=samples)
        if len(levels) == 4
        else dict(reason="Two grids only", correction=None, limit=None, orders=[])
    )
    return dict(
        initial=initial,
        final=final,
        refined=fine,
        solver="Two-level Schwarz CG" if partitions else "Direct",
        partitions=partitions,
        sharpness=sharpness,
        materialFraction=float(rho.mean()),
        controller=dict(
            power=response.power, iterations=response.iterations, adjointIterations=response.dual_iterations
        )
        if feedback
        else None,
        meshValues=samples,
        meshChanges=changes.tolist(),
        estimate=estimate,
        change=change,
        passed=bool(change <= project["target"]),
        density=rho.reshape(6, 12).tolist(),
        checks=checks,
        history=result.objectives.tolist(),
        scenarios=result.cases.tolist(),
        status=result.status,
    )
