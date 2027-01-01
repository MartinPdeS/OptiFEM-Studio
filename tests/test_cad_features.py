"""Measure actual STEP exchange geometry independently of the builder."""

import math

import pytest

from optifem_studio.cad_features import PLACEMENT, PROFILES, build_step

pytest.importorskip("gmsh")
pytest.importorskip("OptiFEM.cad_import")
from optifem_studio.assembly import inspect_step


@pytest.mark.parametrize(
    "profile,volume",
    [
        ("plate", (40 * 30 - (4 - math.pi) * 4) * 5),
        ("chamfer", (40 * 30 - 2 * 2**2) * 5),
        ("cylinder", math.pi * 9 * 8),
        ("polygon", 3 * math.sqrt(3) / 2 * 36 * 8),
        ("loft", math.pi * 10 / 3 * (64 + 32 + 16)),
        ("sweep", math.pi * 4 * math.pi * 6),
        ("revolve", math.pi * (144 - 81) * 6 * 0.75),
    ],
)
def test_exchange_volume(tmp_path, profile, volume):
    path = tmp_path / "model.step"
    feature = dict(PLACEMENT, profile=profile, operation="part", **PROFILES[profile])
    build_step(dict(version=1, features=[feature]), path)
    (solid,) = inspect_step(source=path)["solids"]
    assert solid["volume"] == pytest.approx(volume * 1e9, rel=1e-6)


@pytest.mark.parametrize("placement", [dict(orbit=10), dict(x=-10, pitch=10)])
def test_holes(tmp_path, placement):
    path = tmp_path / "model.step"
    plate = dict(PLACEMENT, profile="plate", operation="part", width=40, depth=30, radius=0, height=5)
    holes = dict(PLACEMENT, profile="cylinder", operation="cut", radius=2, height=8, z=-1, count=3, **placement)
    build_step(dict(version=1, features=[plate, holes]), path)
    (solid,) = inspect_step(source=path)["solids"]
    assert solid["volume"] == pytest.approx((1200 - 12 * math.pi) * 5e9, rel=1e-7)
    for invalid in [dict(count=99), dict(radius=float("nan")), dict(x=200), dict(path="/tmp")]:
        with pytest.raises(ValueError):
            build_step(dict(version=1, features=[plate, holes | invalid]), path)


@pytest.mark.parametrize("operation, width", [("add", 9), ("intersect", 3)])
def test_overlapping_plates(tmp_path, operation, width):
    path = tmp_path / "overlap.step"
    plate = dict(PLACEMENT, profile="plate", operation="part", width=6, depth=4, height=2, radius=0)
    build_step(dict(version=1, features=[plate, plate | dict(operation=operation, x=3)]), path)
    result = inspect_step(source=path)
    solid, = result["solids"]
    assert solid["volume"] == pytest.approx(width * 4 * 2e9, rel=1e-8)
    assert result["preflight"]["shortestEdge"] == pytest.approx(2000)


@pytest.mark.parametrize("kind", ["tet10", "hex8"])
def test_checked_mesh_exports(tmp_path, kind):
    import numpy as np

    path = tmp_path / "mesh.step"
    plate = dict(PLACEMENT, profile="plate", operation="part", width=4, depth=3, height=2, radius=0)
    build_step(dict(version=1, features=[plate]), path)
    options = dict(kind=kind)
    if kind == "hex8":
        options.update(zRatio=.5, rows=2, first=100, growth=1.2)
    settings = dict(spacing=500, curvature=24, tolerance=2, bonds=[], export=options)
    mesh = inspect_step(source=path, settings=settings)["export"]
    assert mesh["minimum"] > 0 and set(mesh["labels"]) == {1}
    points = np.asarray(mesh["points"])
    assert np.ptp(points, axis=0) == pytest.approx([.004,.003,.002])
    cells = np.asarray(mesh["cells"])
    if kind == "hex8":
        assert mesh["element"] == 5 and cells.shape[1] == 8
        assert np.diff(np.unique(points[:,2]))[:2] == pytest.approx([1e-4,1.2e-4])
    else:
        assert mesh["element"] == 11 and cells.shape[1] == 10
        for offset, (a,b) in enumerate([(0,1),(1,2),(2,0),(0,3),(2,3),(1,3)], 4):
            assert np.allclose(points[cells[:,offset]], (points[cells[:,a]]+points[cells[:,b]])/2)
