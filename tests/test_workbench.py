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


def test_port_mesh_budget(router, monkeypatch):
    """The demultiplexer uses the same machine budget for preview and the CPU solve."""
    monkeypatch.setattr("optifem_studio._resources.available_memory", lambda: (2048, False))
    router["study"]["res"] = 80
    router["workbench"]["steps"] = 0
    preview = calculate(project=router, solve=False)
    assert len(preview["points"]) == 4067
    solved = calculate(project=router, solve=True)
    assert solved["opticalBudget"] == preview["opticalBudget"]
    assert solved["opticalBudget"]["method"] == "CPU · sparse LU"
    assert dict(solved["observables"])["Power defect"] < 1e-8
    router["ramPercent"] = 10
    for solve in (False, True):
        with pytest.raises(ValueError, match="MiB"):
            calculate(project=router, solve=solve)
    reduced = calculate(project={**router, "fitDensity": True}, solve=False)
    assert reduced["resolution"] < 80
    assert reduced["triangleLimit"] < preview["triangleLimit"]
    assert reduced["opticalBudget"]["estimatedMiB"] <= reduced["opticalBudget"]["limitMiB"]
    router["ramPercent"] = 80
    monkeypatch.setenv("OPTIFEM_MAX_MEMORY_MIB", "204")
    assert calculate(project={**router, "fitDensity": True}, solve=False)["triangleLimit"] == reduced["triangleLimit"]


def test_port_refined_sparse_design(router, monkeypatch):
    """Check a two-grid adjoint with a refined grid beyond the former dense limit."""
    monkeypatch.setattr("optifem_studio._resources.available_memory", lambda: (4096, False))
    router["workbench"].update(dualGrid=True, designSample=True, samples=1, steps=0, offset=0)
    router["study"]["res"] = 56
    result = calculate(project=router, solve=True)
    assert len(result["points"]) > 1600
    assert dict(result["observables"])["Seed gradient max absolute error"] < 1e-5
    assert "Frozen mesh change (pp)" in dict(result["observables"])
