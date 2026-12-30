"""Cross-check the catalog with the engine and portable institutional records."""

import json
from fastapi.testclient import TestClient
import numpy as np
import pytest

from optifem_studio.materials import (
    at_temperature,
    catalog,
    cubic_stiffness,
    multiphysics,
    optical_range,
    pyoptik_spectrum,
)
from optifem_studio.studio import create_app


def test_silicon_and_gold():
    """Check independent thermal, DC, mechanical and optical properties."""
    items = {item["formula"]: item for item in catalog()}
    si = items["Si"]
    medium = multiphysics(si)
    assert medium.optical(wavelength=1.55e-6).real == pytest.approx(3.48, abs=0.01)
    assert medium.thermal.conductivity == 130
    assert medium.electrical.conductivity == pytest.approx(1 / 3200)
    assert medium.electrical.relative_permittivity == 11.7
    assert si["capacity"] == si["rho"] * si["cp"]
    matrix = cubic_stiffness(si)
    assert matrix[0, 1] == 64e9 and matrix[4, 4] == 79.6e9
    assert np.linalg.eigvalsh(matrix).min() > 0
    assert cubic_stiffness(si, kelvin=500)[0, 0] == pytest.approx(157.4e9)
    for endpoint in (400, 873):
        with pytest.raises(ValueError):
            cubic_stiffness(si, kelvin=endpoint)
    with pytest.raises(ValueError):
        medium.optical(wavelength=5e-7)
    assert multiphysics(items["Au"]).optical(wavelength=520.9e-9) == pytest.approx(0.62 + 2.081j)


def test_institution(tmp_path, monkeypatch):
    """Check server-side validation, nominal temperature and missing uncertainty."""
    path = tmp_path / "institution.json"
    item = dict(
        name="Lab film",
        temperature=320,
        rho=2000,
        cp=600,
        uncertainty={"k": 0.1},
        tables={"k": [[300, 5], [350, 4]]},
        sources={"Data": "https://example.org/film"},
    )
    path.write_text(json.dumps([item]))
    monkeypatch.setenv("OPTIFEM_MATERIAL_LIBRARY", str(path))
    with TestClient(create_app()) as client:
        records = client.get("/api/materials").json()
    assert len(records) == 1
    film = records[0]
    assert film["capacity"] == 1200000 and film["k"] == pytest.approx(4.6)
    assert film["uncertainty"] == {"k": 0.1}
    assert at_temperature(film, 350)["k"] == 4 and film["k"] != 4
    with pytest.raises(ValueError, match="requires"):
        at_temperature(film, 351)
    for invalid in [
        dict(name="SILICON"),
        dict(sources={"a": "javascript:alert()"}),
        dict(uncertainty={"k": -1}),
        dict(c11=1, c12=2, c44=3),
        dict(spectrum=dict(source="lab", rows=[[1, 2, 0], [1, 2, 1]])),
        dict(tables={"k": [[300, 2], [200, 4]]}),
        dict(sigma=float("nan")),
    ]:
        path.write_text(json.dumps([{**item, **invalid}]))
        with pytest.raises(ValueError):
            catalog(path)


def test_pyoptik_local(tmp_path):
    """Use the installed PyOptik reader on synthetic passive data, without downloading files."""
    pyoptik = pytest.importorskip("PyOptik")
    path = tmp_path / "sample.yml"
    path.write_text(
        "REFERENCES: Lab\nDATA:\n  - type: tabulated nk\n    data: |\n      0.4 1.5 0.1\n      0.6 1.7 0.3\n"
    )
    model = pyoptik.TabulatedMaterial(filename="sample", file_path=path)
    table = pyoptik_spectrum(model, [420, 500, 580], source="Lab")
    assert table["rows"][1] == pytest.approx([500, 1.6, 0.2])
    with pytest.raises(ValueError):
        pyoptik_spectrum(model, [300, 500], source="Lab")


def test_optical_tensor(tmp_path):
    """Retain the lab axes of an institutional birefringent material."""
    path = tmp_path / "tensor.json"
    tensor = [[2, 0.1, 0], [0.1, 3, 0], [0, 0, 4]]
    path.write_text(json.dumps([dict(name="Crystal", tensor=tensor)]))
    medium = multiphysics(catalog(path)[-1])
    np.testing.assert_array_equal(medium.optical(wavelength=1e-6), tensor)
    tensor[0][0] = -1
    path.write_text(json.dumps([dict(name="Crystal", tensor=tensor)]))
    with pytest.raises(ValueError, match="positive definite"):
        catalog(path)


def test_optical_endpoints():
    """Round-trip nanometers through SI while still rejecting extrapolation."""
    for item in catalog():
        bounds = optical_range(item)
        if bounds is None:
            continue
        model = multiphysics(item)
        for endpoint in bounds:
            assert model.optical(wavelength=endpoint * 1e-9).real > 0
        for outside in (bounds[0] - 0.001, bounds[1] + 0.001):
            with pytest.raises(ValueError):
                model.optical(wavelength=outside * 1e-9)
