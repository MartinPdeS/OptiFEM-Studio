"""Local Studio workspace and chart checks."""

from unittest.mock import patch
import numpy as np
import pytest
from optifem_studio.studio import main, _simulate, _figures, create_app, _validate_project, _INPUTS


def test_local_dashboard():
    """Request the layout and compare the probe and raster data."""
    from fastapi.testclient import TestClient

    client = TestClient(create_app())
    assert b"/assets/app.js" in client.get("/").content
    assert client.get("/examples").status_code == 200
    for asset in ("app.css", "app.js", "favicon.svg", "logo-light.svg", "logo-dark.svg"):
        assert client.get("/assets/" + asset).status_code == 200
    devices = client.get("/api/devices").json()
    assert devices["materialResponse"] and devices["projectedDesign"]
    settings = client.get("/api/examples").json()["EME cavity"]["settings"]
    response = client.post("/api/section/preset", json={"optifem": 1, "settings": settings})
    assert len(response.json()["profile"]["curves"][0]["x"]) == 101
    modes, cavity = _simulate(preset="Silicon strip", width=0.5, height=0.22, gap=0, core=3.48, cladding=1.44, target=2.5, resolution=16, count=1, wavelength=1550, order=2, symmetry="Ex parity")
    field, profile, title = _figures(modes=modes, cavity=cavity, number=0, quantity="Ex", part="Real", overlays=["Mesh"])
    assert len(field["mesh"]) == len(modes.space.cells) and "Horizontal cut" in title
    image = field["z"]
    np.testing.assert_allclose(profile["curves"][0]["y"], image[np.nanargmax(abs(image)) // len(field["x"])], equal_nan=True)


def test_cavity_preset():
    """Check that the plotted port excitation conserves incident power."""
    modes, cavity = _simulate(preset="EME cavity", width=2, height=1.2, gap=3, core=2, cladding=1.45, target=1.96, resolution=12, count=1, wavelength=1550, order=2, symmetry="Full domain")
    lengths, transmission, reflection, mismatch = cavity
    assert lengths[-1] == 3 and mismatch < 1e-5 and len(modes.effective_indices) == 1
    np.testing.assert_allclose(transmission + reflection, 1, rtol=0, atol=1e-10)


@pytest.mark.parametrize(("arguments", "port"), [([], 8050), (["--port", "8051"], 8051)])
def test_studio_command(arguments, port):
    """Keep the CLI on the loopback interface even with a custom port."""
    with patch("uvicorn.run") as run, patch("sys.argv", ["OptiFEM", *arguments]), patch("optifem_studio.studio.create_app") as create:
        main()
        run.assert_called_once_with(create.return_value, host="127.0.0.1", port=port, ws="websockets-sansio", access_log=False)


def test_studio_probe():
    """Compare clicked horizontal and vertical profiles with solved cell temperatures."""
    settings = dict(preset="Heated strip", width=0.5, height=0.22, gap=2, core=3.48, cladding=1.44, target=2.5, resolution=12, count=1, wavelength=1550, order=2, symmetry="Full domain")
    modes, study = _simulate(**settings)
    probe = {"x": 0.31, "y": -0.07}
    for direction in ("Horizontal", "Vertical"):
        field, profile, title = _figures(modes=modes, cavity=study, number=0, quantity="Temperature", part="Magnitude", overlays=["Core"], geometry=settings, direction=direction, probe=probe)
        if direction == "Vertical":
            expected = field["z"][:, np.argmin(abs(field["x"] - probe["x"]))]
        else:
            expected = field["z"][np.argmin(abs(field["y"] - probe["y"]))]
        np.testing.assert_array_equal(profile["curves"][0]["y"], expected)
        assert title.startswith(direction) and profile["vertical"] == "K"
        assert field["outlines"][0]["height"] == settings["height"]
        np.testing.assert_allclose(np.array(field["bounds"])[:, 0], [-1.05, 1.05])
        np.testing.assert_allclose(np.array(field["bounds"])[:, 1], [-0.81, 0.81])


def test_studio_project():
    """Accept the full JSON schema and reject untrusted or incompatible inputs."""
    settings = dict.fromkeys(_INPUTS, 1)
    settings.update(preset="Pockels strip", symmetry="Full domain", gap=-5, r11=16.5)
    for invalid in ({"optifem": 1}, {"optifem": True, "settings": settings}, {"optifem": 0, "settings": settings}):
        with pytest.raises(ValueError):
            _validate_project(data=invalid)
    for changes in ({}, {"r11": float("inf")}, {"unknown": 2}, {"symmetry": "Ex parity"}, {"gap": True}, {"height": None}):
        data = {"optifem": 1, "settings": settings | changes}
        if changes:
            with pytest.raises(ValueError):
                _validate_project(data=data)
        else:
            assert _validate_project(data=data) == settings


@pytest.mark.parametrize(("preset", "coefficient"), [("Heated strip", "dndt"), ("Pockels strip", "r11")])
def test_studio_coupling(preset, coefficient):
    """Setting the material response to zero preserves the reference mode."""
    settings = dict(preset=preset, width=0.5, height=0.22, gap=2, core=3.48, cladding=1.44, target=2.5, resolution=12, count=1, wavelength=1550, order=2, symmetry="Full domain")
    _, active = _simulate(**settings)
    _, disabled = _simulate(**settings, **{coefficient: 0})
    assert abs(active.shift[0]) > 1e-8
    assert abs(disabled.shift[0]) < 1e-9


@pytest.mark.parametrize("preset", ["Pockels strip", "Heated strip"])
def test_studio_polarity(preset):
    """Joule heat is even in bias and the first-order Pockels shift is odd."""
    shifts = []
    for voltage in (-2, 2):
        _, study = _simulate(preset=preset, width=0.8, height=0.4, gap=voltage, core=2.2, cladding=1.44, target=1.95, resolution=14, count=1, wavelength=1550, order=1, symmetry="Full domain")
        shifts.append(study.shift[0])
    assert abs(shifts[0]) > 1e-6
    np.testing.assert_allclose(shifts[0], shifts[1] if preset == "Heated strip" else -shifts[1], rtol=0.002, atol=0)
