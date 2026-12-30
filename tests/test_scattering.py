"""Independent optical and geometric controls for plane-wave scattering."""

import numpy as np
import pytest
from optifem_studio.builder import calculate
from optifem_studio.refinement import refine_study


special = pytest.importorskip("scipy.special")


def test_sphere_mie():
    """Compare three independently computed areas with the Mie partial waves."""
    # Radius 0.2 µm, vacuum wavelength 1 µm, passive exp(-iωt) convention.
    orders = np.arange(1, 14)
    index = 1.2 + 0.01j
    size = 0.4 * np.pi
    internal = size * index
    regular = size * special.spherical_jn(orders, size)
    derivative = special.spherical_jn(orders, size) + size * special.spherical_jn(orders, size, True)
    outgoing = regular + 1j * size * special.spherical_yn(orders, size)
    outgoing_prime = derivative + 1j * (special.spherical_yn(orders, size) + size * special.spherical_yn(orders, size, True))
    inner = internal * special.spherical_jn(orders, internal)
    inner_prime = special.spherical_jn(orders, internal) + internal * special.spherical_jn(orders, internal, True)
    electric = (index * inner * derivative - regular * inner_prime) / (index * inner * outgoing_prime - outgoing * inner_prime)
    magnetic = (inner * derivative - index * regular * inner_prime) / (inner * outgoing_prime - index * outgoing * inner_prime)
    scattering = (2 * orders + 1) @ (abs(electric) ** 2 + abs(magnetic) ** 2) / (2 * np.pi)
    extinction = (2 * orders + 1) @ (electric + magnetic).real / (2 * np.pi)
    reference = np.array([scattering, extinction - scattering, extinction])
    errors = []
    for intervals in (3, 5):
        project = dict(format=3, physics="scattering", grid=[intervals] * 3, size=[1.2] * 3, wavelength=1, bg=dict(n=1, loss=0), items=[dict(kind="sphere", op="layer", center=[0] * 3, size=[0.4] * 3, mat=dict(n=index.real, loss=index.imag))])
        result = calculate(project=project, solve=True)
        areas = np.array([value for _, value in result["metrics"][:3]])
        errors.append(abs(areas / reference - 1))
        angular = np.asarray(result["farField"])
        assert angular[:, 3] @ angular[:, 4] == pytest.approx(areas[0])
        assert max(abs(np.asarray(result["points"])).ravel()) == pytest.approx(0.6)
        assert np.sum(result["volumes"]) == pytest.approx(1.2**3)
        assert len(result["fields"]) == 6
        incident = result["fields"][5]
        np.testing.assert_allclose(np.hypot(incident["cellValues"],incident["imaginary"]["cellValues"]),1,atol=1e-9)
        np.testing.assert_allclose(result["fields"][4]["cellValues"], 1)
    assert np.all(errors[1] < errors[0])
    assert np.max(errors[1]) < 0.06


def test_photothermal_power():
    """Deposited heat integrates to optical absorption times irradiance."""
    project = dict(
        format=3,
        physics="scattering",
        grid=[4] * 3,
        size=[1.2] * 3,
        wavelength=1,
        temperature=295,
        bg=dict(n=1, loss=0, k=1.4),
        items=[dict(kind="sphere", op="layer", center=[0] * 3, size=[0.4] * 3, mat=dict(n=1.2, loss=0.01, k=3))],
    )
    peaks = []
    for irradiance in (1e8, 2e8):
        result = calculate(project=dict(project, irradiance=irradiance), solve=True)
        metrics = dict(result["metrics"])
        fields = {field["name"]: field for field in result["fields"]}
        density = fields["Absorbed power density"]["cellValues"]
        assert np.dot(result["volumes"], density) * 1e-18 == pytest.approx(metrics["Absorption (µm²)"] * 1e-12 * irradiance, rel=1e-9, abs=1e-18)
        assert result["heatImbalance"] < 1e-4
        peaks.append(metrics["Peak temperature (K)"] - 295)
    assert peaks[0] > 0
    assert peaks[1] == pytest.approx(2 * peaks[0], rel=1e-5)


def test_expansion_feedback():
    """Feedback includes the strain response and closes the heat balance."""
    project = dict(format=3, physics="scattering", grid=[4]*3, size=[1.2]*3, wavelength=1,
                   temperature=295, irradiance=2e9, bg=dict(n=1,loss=0,k=1.4),
                   items=[dict(kind="sphere",op="layer",center=[0]*3,size=[.4]*3,mat=dict(n=1.2,loss=.02,k=3))],
                   opticalFeedback=dict(slope=120, expansion=10, strain=-.5, young=70, poisson=.2))
    result=calculate(project=project,solve=True)
    metrics=dict(result["metrics"])
    assert metrics["Peak displacement (nm)"] > 0
    vectors = np.asarray(result["displacementNm"])
    assert vectors.shape == (len(result["points"]), 3)
    displacement = next(field for field in result["fields"] if field["name"] == "Displacement")
    np.testing.assert_allclose(np.linalg.norm(vectors, axis=1), displacement["values"], rtol=1e-6)
    assert metrics["Largest |Δn|"] > 1e-6
    assert metrics["Feedback iterations"] > 1
    assert result["couplingDefects"][-1] < 1e-7
    assert result["heatImbalance"] < 1e-4
    assert {"Temperature", "Index shift", "Displacement"} <= {field["name"] for field in result["fields"]}
    project["opticalFeedback"]["moving"]=True
    moved=calculate(project=project,solve=True)
    assert dict(moved["metrics"])["Peak mesh motion (nm)"]>0
    assert moved["heatImbalance"]<1e-4



def test_scattering_refinement():
    """Monitor optical balance without moving the physical absorbing boundary."""
    project = dict(format=3,physics="scattering",grid=[4]*3,size=[1.2]*3,wavelength=1,bg=dict(n=1,loss=0),items=[dict(kind="sphere",op="layer",center=[0]*3,size=[0.4]*3,mat=dict(n=1.2,loss=0.01))])
    study=refine_study(project=project,quantity="Scattering (µm²)",tolerance=0.001,levels=3)
    report=study["data"]["refinement"]
    assert project["grid"]==[4]*3
    assert not report["passed"]
    assert len(report["history"])==3
    for row in report["history"]:
        assert row["shell"]*2==row["grid"][0]
        scatter,absorb,extinct=row["areas"]
        assert row["mismatch"]==pytest.approx(100*abs(extinct-scatter-absorb)/max(extinct,scatter+absorb))

    for prior, row in zip(report["history"], report["history"][1:]):
        expected = [100 * abs(a-b)/max(abs(a),abs(b)) for a,b in zip(prior["areas"], row["areas"])]
        assert list(row["changes"].values()) == pytest.approx(expected)
        assert row["change"] == max(expected)

    adaptive=refine_study(project=dict(project,hp=True),quantity="Scattering (µm²)",tolerance=0.001,levels=3)
    history=adaptive["data"]["refinement"]["history"]
    assert [row["order"] for row in history]==[1,2,2]
    assert history[0]["grid"]==history[1]["grid"]
    assert not adaptive["data"]["refinement"]["passed"]


def test_separated_forces():
    """Each disjoint material group has three force components."""
    items=[dict(name=name,kind="box",op="layer",center=[x,0,0],size=[.25,.5,.5],mat=dict(n=1.2,loss=.02)) for x,name in [(-.375,"Left"),(.375,"Right")]]
    project=dict(format=3,physics="scattering",grid=[8]*3,size=[2]*3,wavelength=1.5,bg=dict(n=1,loss=0),items=items,particleForces=True,linearSolver="fgmres")
    metrics=dict(calculate(project=project,solve=True)["metrics"])
    for item in items:
        assert all(np.isfinite(metrics[f"{item['name']} · {axis} force (pN per W/m²)"]) for axis in "xyz")
