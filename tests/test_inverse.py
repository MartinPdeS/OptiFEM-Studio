"""Audit material allocation and calibration on the fixed Studio specimens."""

from fastapi.testclient import TestClient
import numpy as np
import pytest
import OptiFEM as fem
from optifem_studio.inverse import inverse_report
from optifem_studio.studio import create_app

pytestmark = pytest.mark.skipif(not hasattr(fem, "material_response"), reason="Requires material adjoints")
design = dict(fill=40, margin=1, radius=1, bias=10, iterations=5, target=3)


@pytest.mark.parametrize("kind", ["thermal", "electric", "elastic", "duct"])
def test_allocation(kind):
    with TestClient(create_app()) as client:
        response = client.post("/api/section/inverse", json=dict(design, kind=kind))
    assert response.status_code == 200, response.text
    r = response.json()
    rho = np.array(r["density"])
    np.testing.assert_allclose(rho[:, [0, -1]], 0.4)
    assert rho.mean() == pytest.approx(0.4)
    assert np.all(np.diff(r["history"]) <= 0)
    assert len(r["scenarios"]) == 3
    assert max(r["scenarios"]) == pytest.approx(r["history"][-1])
    assert r["final"] < r["initial"]
    assert all(c["passed"] for c in r["checks"])
    assert r["passed"] == (r["change"] <= 3)
    samples = np.array(r["meshValues"])
    assert len(samples) == (2 if kind == "elastic" else 4)
    assert r["change"] == pytest.approx(100 * max(abs(np.diff(samples) / samples[1:])[-2:]))
    if r["estimate"]["limit"] is not None:
        assert r["estimate"]["correction"] == pytest.approx(abs(r["estimate"]["limit"] - samples[-1]))


def test_calibration():
    data = "load,response,sigma,set\n0,300,0.01,fit\n1,300.2,0.01,fit\n2,300.4,0.01,fit\n"
    for y in (300.6, 340):
        r = inverse_report(project=dict(kind="thermal", csv=data + f"3,{y},0.01,test"))
        assert r["coefficient"] == pytest.approx(10)
        assert r["offset"] == pytest.approx(300)
        assert r["standardError"] == pytest.approx(10 * 0.01 / 0.2 / np.sqrt(2))
        assert r["holdoutRMSE"] == pytest.approx(y - 300.6, abs=1e-10)
    for invalid in [
        data,
        data.replace("0.01", "0") + "3,300,1,test",
        data.replace("1,300", "0,300").replace("2,300", "0,300") + "3,300,1,test",
    ]:
        with pytest.raises(ValueError):
            inverse_report(project=dict(kind="thermal", csv=invalid))


@pytest.mark.parametrize(
    "key,value", [("margin", 6), ("iterations", 26), ("radius", True), ("target", 0), ("fill", np.nan)]
)
def test_bad_inputs(key, value):
    with pytest.raises(ValueError):
        inverse_report(project={**design, "kind": "elastic", key: value})


def test_regulated_design():
    pytest.importorskip("OptiFEM.topology")
    options = dict(design, kind="thermal", sharpness=2, feedback=50, partitions=4)
    result = inverse_report(project=options)
    assert result["materialFraction"] == pytest.approx(0.4)
    assert result["controller"]["power"] * (1 + 0.5 * result["refined"]) == pytest.approx(1)
    assert result["final"] < result["initial"]
    assert all(c["passed"] for c in result["checks"])
    direct = inverse_report(project=dict(options, partitions=0))
    assert result["refined"] == pytest.approx(direct["refined"], rel=1e-7)
    for invalid in [dict(feedback=-1), dict(partitions=1), dict(sharpness=0), dict(kind="electric")]:
        with pytest.raises(ValueError):
            inverse_report(project=options | invalid)


def test_replay_design():
    from optifem_studio.execution import Model, Result, Study

    controls = dict(design)
    study = Study("inverse", controls=controls)
    controls["fill"] = 20
    record = study.run(Model(project={"kind":"thermal"}, specimen=True)).record()
    assert record["observables"]["materialFraction"] == pytest.approx(0.4)
    record["data"]["final"] = -100
    assert Result.replay(record).data["final"] == pytest.approx(record["observables"]["final"])
    record["kind"] = "section"
    with pytest.raises(ValueError):
        Result.replay(record)
