"""Independent checks for implicit and reciprocal derivatives."""

import numpy as np
import pytest
from optifem_studio.sensitivity import Linearization, SensitivityStudy


def test_complex_parameter_estimation():
    """Nonsymmetric complex solve with source and explicit loss derivatives."""

    def solve(x):
        matrix = np.array([[x[0] + 1j, 0.3], [0.2j, 2]])
        field = np.linalg.solve(matrix, [1, x[1]])
        error = field - [0.5j, 0.2]
        return Linearization(
            value=np.vdot(error, error).real + 0.1 * x @ x,
            state_gradient=2 * error,
            direct=0.2 * x,
            solve_adjoint=lambda g: np.linalg.solve(matrix.conj().T, g),
            residual_pullback=lambda dual: np.array([field[0].conjugate() * dual[0], -dual[1]]),
        )

    study = SensitivityStudy(solve)
    x = np.array([0.6, 0.3])
    rows = study.check(x, directions=[[1, 0], [0, 1], [0.7, -0.2]], rtol=1e-7)
    assert len(rows) == 6 and all(row["passed"] for row in rows)
    result = study.minimize(initial=x, bounds=[[0, 1], [0, 1]])
    assert result.objectives[-1] < result.objectives[0]


def test_wrong_derivative_and_invalid_checks():
    study = SensitivityStudy(lambda x: (x @ x, -2 * x))
    assert not any(row["passed"] for row in study.check([1.0], directions=[[1]]))
    for directions in ([[0]], [[1, 2]], [[np.nan]]):
        with pytest.raises(ValueError):
            study.check([1.0], directions=directions)
    with pytest.raises(ValueError, match="Increase"):
        study.check([1.0], directions=[[1]], step=1e-30)


def test_modal_design():
    from optifem_studio.splitter import splitter_study

    model, study, seed = splitter_study(target=70)
    x = seed.variables
    directions = np.random.default_rng(42).choice([-1.0, 1.0], size=(3, len(x)))
    assert all(row["passed"] for row in study.check(x, directions=directions))
    design = study.minimize(initial=x, bounds=np.tile([0.0, 1.0], (len(x), 1)), iterations=10)
    assert design.objectives[-1] < design.objectives[0] / 100
    np.testing.assert_allclose(model.evaluate(variables=design.parameters)[2][0], [0.7, 0.3], atol=0.02)


@pytest.mark.parametrize("fill,offset", [(100, 0), (15, 0.12)])
def test_splitter_report(fill, offset):
    from optifem_studio.splitter import splitter_report

    report = splitter_report(parameters=dict(target=70, fill=fill, tolerance=offset))
    checks = report["sensitivity"]["checks"]
    assert len(checks) == 6 and all(row["passed"] for row in checks)
    assert report["values"][-1] < report["values"][0]
    assert report["metrics"]["All ports (%)"] == pytest.approx(100)
