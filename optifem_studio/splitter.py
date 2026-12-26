"""Reproduce the fixed port layout in the OptiFEM splitter experiment."""

import numpy as np
import OptiFEM as fem

from .sensitivity import SensitivityStudy


def splitter_study(*, target=50, smoothing=160, tolerance=0, fill=100):
    """Return the port model, auditable objective and projected initial fill.

    Inputs are the mode-one power target (%), filter radius (nm),
    additive permittivity offset and maximum mean fill (%).
    """
    mesh = fem.rectangle_mesh(size=(2e-6, 1.2e-6), shape=(24, 16))
    x, y = mesh.points[mesh.cells].mean(axis=1).T
    mask = (abs(x - 1e-6) < 0.45e-6) & (y > 0.45e-6)
    model = fem.PortOptimizer(
        mesh=mesh,
        design=mask,
        background=1,
        material=2,
        wavelengths=[1e-6],
        targets={2: target / 100, 3: 1 - target / 100},
        radius=smoothing * 1e-9,
        variations=[0, -tolerance, tolerance] if tolerance else [0],
        aggregation="worst",
    )
    initial = model.optimize(initial=np.full(mask.sum(), 0.37), iterations=0, max_fill=fill / 100)
    study = SensitivityStudy(lambda x: model.evaluate(variables=x)[:2])
    return model, study, initial


def splitter_report(*, parameters):
    """Check the same projected seed as the interactive constrained design."""
    from OptiFEM import laboratory

    report = laboratory.run_experiment(study="splitter", parameters=parameters)
    inputs = report["parameters"]
    _, study, seed = splitter_study(**{key: inputs[key] for key in ("target", "smoothing", "tolerance", "fill")})
    if not np.isclose(seed.history[0], report["values"][0], rtol=1e-9, atol=1e-13):
        raise ValueError("Splitter seed differs from the engine experiment. Check the engine version.")
    if inputs["fill"] < 37:
        report["reference"] = (
            "Lossless reflected and transmitted channels should total 100%. "
            "Step zero projects the 37% seed onto the requested fill cap."
        )
    directions = np.random.default_rng(42).choice([-1.0, 1.0], size=(3, len(seed.variables)))
    report["sensitivity"] = dict(
        initial=(100 * seed.powers[0]).tolist(), checks=study.check(seed.variables, directions=directions)
    )
    return report
