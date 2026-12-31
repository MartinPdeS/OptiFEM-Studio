"""Scattering preflight and resource limits for Studio."""

from unittest.mock import patch
import pytest
from optifem_studio._resources import ScatteringBudget
from optifem_studio.builder import calculate


@pytest.fixture
def sphere():
    """Return a free-space sphere in a 1.2 µm cubic domain."""
    return dict(format=3, physics="scattering", grid=[6] * 3, size=[1.2] * 3, wavelength=1, bg=dict(n=1, loss=0), items=[dict(kind="sphere", op="layer", center=[0] * 3, size=[0.4] * 3, mat=dict(n=1.2, loss=0.01))])


def test_dynamic_budget(sphere):
    """Fit a large mesh and reject the same solve with less available memory."""
    sphere["grid"] = [15] * 3
    with patch("optifem_studio._resources.available_memory", return_value=(8192, False)):
        result = calculate(project=sphere, solve=False)
    assert result["quality"]["total"] > 54000
    stats = result["resources"]
    assert stats["method"] == "GMRES" and stats["unknowns"] > 54000
    assert stats["warning"] is None
    with patch("optifem_studio._resources.available_memory", return_value=(2048, False)):
        preview = calculate(project=sphere, solve=False)
        assert "RAM estimate" in preview["resources"]["warning"]
        with pytest.raises(ValueError, match="RAM estimate"):
            calculate(project=sphere, solve=True)
        allowed = calculate(project={**sphere, "ramPercent": 80}, solve=False)
        assert allowed["resources"]["warning"] is None
        assert allowed["meshId"] == result["meshId"]


@pytest.mark.parametrize("order", [1, 2])
def test_exact_numbering(sphere, order):
    """Check that preflight includes fitted boundaries, PML and local enrichment."""
    sphere.update(order=order, grid=[4] * 3, linearSolver="iterative")
    with patch("optifem_studio._resources.available_memory", return_value=(8192, False)):
        preview = calculate(project=sphere, solve=False)
        data = calculate(project=sphere, solve=True)
    assert preview["resources"]["unknowns"] == dict(data["metrics"])["Free unknowns"]
    assert data["resources"]["elapsedSeconds"] > 0
    assert data["resources"]["seconds"] > 0


def test_preflight_guards(sphere):
    """Ensure budget checks precede native refinement and the sparse solve."""
    with patch("optifem_studio._resources.available_memory", return_value=(4096, False)):
        with pytest.raises(ValueError, match="Mesh preview needs"):
            calculate(project={**sphere, "grid": [100000] * 3}, solve=False)
        with pytest.raises(ValueError, match="Estimated solve"):
            calculate(project={**sphere, "maxMinutes": 0.001}, solve=True)
        for settings in (dict(ramPercent=81), dict(ramPercent=0), dict(maxMinutes=-1)):
            with pytest.raises(ValueError):
                calculate(project={**sphere, **settings}, solve=False)


def test_solver_costs():
    """Check nonlinear direct fill, enrichment overhead and the memory override."""
    budget = ScatteringBudget(available=4096, limit=1638, minutes=0, order=1, fallback=False)
    auto = budget.estimate(cells=40000, unknowns=45000, solver="auto")
    direct = budget.estimate(cells=40000, unknowns=45000, solver="direct")
    assert auto["peakMiB"] < direct["peakMiB"]
    assert not auto["warning"] and "GMRES" in direct["warning"]
    enriched = ScatteringBudget(available=4096, limit=1638, minutes=0, order=2, fallback=False)
    assert enriched.estimate(cells=40000, unknowns=45000, solver="auto")["peakMiB"] > auto["peakMiB"]


def test_workstation_budgets(monkeypatch):
    """Simulate different available memory without allocating a large factorization."""
    from optifem_studio._resources import OpticalBudget, scalar_capacity, working_memory
    memory = working_memory(128*1024, 60)
    assert memory == 78643
    assert scalar_capacity(memory, 4) > 40000
    assert scalar_capacity(memory, 4, 3) < scalar_capacity(memory, 4)
    assert scalar_capacity(memory, 4) < scalar_capacity(memory, 1)
    monkeypatch.setenv("OPTIFEM_MAX_MEMORY_MIB", "512")
    assert working_memory(128*1024, 60) == 512
    assert working_memory(512, 40) == 204
    assert OpticalBudget(available=128*1024, fallback=False, percent=60, order=1, count=8).limit == 512
    monkeypatch.setenv("OPTIFEM_MAX_MEMORY_MIB", "0")
    with pytest.raises(ValueError):
        working_memory(4096, 40)


def test_grid_budget(monkeypatch):
    """Allow explicit larger designs and truncate unbounded axis generators."""
    from itertools import count
    from optifem_studio.automation import grid
    from optifem_studio.execution import Model
    model = Model(project={"format":2, "w":1})
    with pytest.raises(ValueError,match="10000"):
        grid(model,{"w":count()})
    monkeypatch.setenv("OPTIFEM_MAX_CASES","10001")
    assert len(grid(model,{"w":range(10001)})["cases"]) == 10001


@pytest.mark.parametrize("scale, cost", [(16000, 131072), (40000, 65536)])
@pytest.mark.parametrize("memory", [512, 4096, 32768])
def test_direct_volume_budget(scale, cost, memory):
    """Check both sides of the sparse fill transition without a large allocation."""
    from optifem_studio._resources import VolumeBudget

    plan = VolumeBudget(memory=memory, bytes_per_cell=cost, direct_scale=scale)
    assert plan.estimate(plan.capacity) <= memory < plan.estimate(plan.capacity + 1)
