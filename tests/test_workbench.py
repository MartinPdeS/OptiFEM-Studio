"""Planar design runs on the resolved Studio geometry."""

import json
import pytest
from optifem_studio.builder import calculate


@pytest.fixture
def router():
    material = dict(n=1.0, k=1.0, eps=1.0, sigma=1.0, dn=0.0, r=0.0, q=0.0)
    return dict(
        format=2,
        name="Port study",
        w=2.0,
        h=1.2,
        bg=material,
        items=[
            dict(
                name="Insert",
                op="layer",
                kind="rectangle",
                x=0.0,
                y=0.0,
                w=1.28,
                h=1.2,
                points=[],
                mat={**material, "n": 3**0.5},
            )
        ],
        study=dict(res=14, count=1, order=1, wavelength=920, target=0),
        physics=dict(optical=True, electric="off", heat=False),
        bc=dict(left=None, bottom=None),
        workbench=dict(
            kind="ports",
            region="Insert",
            incident=1,
            modeA=1,
            modeB=2,
            first=100,
            last=0,
            samples=2,
            end=1100,
            steps=4,
            offset=0.03,
            fill=60,
            radius=130,
            meshLimit=0.001,
            accuracy=0.001,
        ),
    )


def test_drawn_ports(router):
    report = calculate(project=router, solve=True)
    json.dumps(report, allow_nan=False)
    obs = dict(report["observables"])
    assert obs["Seed gradient max absolute error"] < 1e-5
    assert obs["Final loss"] < obs["Initial loss"]
    assert obs["Mean fill (%)"] <= 60 + 1e-8
    assert report["metrics"][0][1].startswith("FAIL")
    for wave in (920, 1100):
        assert obs[f"{wave} nm power defect"] < 1e-8
    assert 0 < obs["Frozen mesh change (pp)"] <= 100
    assert 0 < obs["Refined target miss (pp)"] <= 100
    assert len(report["fields"]) == 4
    for label, value in zip(report["labels"], report["fields"][0]["values"], strict=True):
        assert 0 <= value <= 100 and (label == 1 or value == 0)
    router["items"][0].update(kind="ellipse", h=0.85)
    router["workbench"].update(samples=1, first=70, steps=2)
    second = calculate(project=router, solve=True)
    assert len(second["fields"]) == 3 and second["cells"] != report["cells"]


@pytest.mark.parametrize(
    "key,value", [("modeB", 12), ("steps", -1), ("region", "deleted"), ("samples", 8), ("fill", 0), ("modeA", 2)]
)
def test_invalid_port_plan(router, key, value):
    router["workbench"][key] = value
    with pytest.raises(ValueError):
        calculate(project=router, solve=True)


def test_ports_forward_and_study_seed(router, monkeypatch):
    """The drawn layout uses one wavelength and the study owns the design seed."""
    import OptiFEM as fem

    router["workbench"]["steps"] = 0
    with monkeypatch.context() as patch:
        patch.setattr(fem, "PortOptimizer", None)
        patch.setitem(router["workbench"], "end", 900)
        patch.setitem(router["workbench"], "region", "deleted")
        data = calculate(project=router, solve=True)
    assert [f["name"] for f in data["fields"]] == ["|Ez|", "Relative permittivity"]
    assert dict(data["observables"])["Power defect"] < 1e-8
    router["workbench"]["designSample"] = True
    seed = calculate(project=router, solve=True)
    metrics = dict(seed["observables"])
    assert metrics["Initial loss"] == metrics["Final loss"]
    assert metrics["Mean fill (%)"] == pytest.approx(37)
