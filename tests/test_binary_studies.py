"""Binary runs and numerical evidence compared with the standard Studio solve."""

from io import BytesIO
import numpy as np
from fastapi.testclient import TestClient
import pytest
import OptiFEM
from optifem_studio.automation import grid
from optifem_studio.execution import Model, Study
from optifem_studio.jobs import execute
from optifem_studio.studio import create_app

pytest.importorskip("h5py")
pytestmark = pytest.mark.skipif(not hasattr(OptiFEM, "ResultStore"), reason="Requires OptiFEM studies API")


@pytest.fixture
def conductor():
    """Homogeneous 3D conductor with a closed-form Joule power."""
    return dict(
        format=3,
        physics="joule",
        size=[4, 3, 2],
        grid=[6, 4, 4],
        items=[],
        bg=dict(sigma=2, k=1, eps=1, n=1, loss=0, q=0),
        voltage=2,
        electrodes="x",
        sink="z_min",
        temperature=300,
    )


@pytest.fixture
def slab():
    """Uniform 2D conductor, also used with an insulated thermal pulse."""
    fixed = dict(type="fixed", value=0)
    free = dict(type="free", value=0)
    return dict(
        format=2,
        w=2,
        h=1,
        bg=dict(n=1.5, k=2, sigma=4, eps=3, dn=0, r=0, q=0),
        items=[],
        study=dict(res=12, order=1, count=1, wavelength=1550, target=1.45),
        physics=dict(electric="current", heat=False, optical=False),
        bc=dict(electric=[dict(type="fixed", value=2), fixed, free, free], heat=[free] * 4, left=None, bottom=None),
    )


def test_evidence_and_sensitivity(conductor, tmp_path):
    model = Model(project=conductor)
    result = model.solve()
    report = result.verify()
    assert report["passed"] and not report["meshChecked"]
    assert not result.verify(limits={"missing": 1})["passed"]
    assert not result.verify(limits={"Electric residual": 0})["passed"]
    key = "Joule power (W)"
    gradient = result.gradient(objective=key, steps={"voltage": 0.01})
    assert gradient.derivatives["voltage"][key] == pytest.approx(1.2e-5, rel=1e-8)
    path = tmp_path / "vol.h5"
    result.export(path)
    with OptiFEM.ResultStore(path) as file:
        assert file.validate()["observables"][key] == pytest.approx(1.2e-5)
        np.testing.assert_allclose(file.file["points"][:], np.array(result.data["points"]) * 1e-6)
        np.testing.assert_allclose(file["field-0-values"][:], result.data["fields"][0]["values"])
    values = result.data["fields"][0]
    assert result.compare(
        [[*result.data["points"][4], values["values"][4]]], field=values["name"], coordinate_scale=1e-6
    )["passed"]


@pytest.mark.parametrize("kind", ["planar", "volume", "optical", "transient2", "transient3", "refine"])
def test_streamed_fields(slab, conductor, tmp_path, kind):
    study = Study()
    if kind == "transient2":
        slab["bg"].update(q=2e15, capacity=4e6)
        slab.update(
            physics=dict(heat=True, optical=False, electric="off"),
            transient=dict(duration=20, steps=4, initial=300, profile="uniform"),
        )
    elif kind == "transient3":
        conductor.update(transient=dict(initial=300, duration=2000, steps=4))
    elif kind == "optical":
        slab.update(physics=dict(heat=False, optical=True, electric="off"))
    elif kind == "refine":
        study = Study("refine", "Joule power (W/m)", 1.0)
    model = Model(project=conductor if kind in ("volume", "transient3") else slab)
    ordinary = model.solve(study=study)
    path = tmp_path / "run.h5"
    record = model.solve(output=path, study=study)
    assert record["observables"] == pytest.approx(ordinary.observables)
    with OptiFEM.ResultStore(path) as file:
        assert file.validate() == record
        for i, field in enumerate(ordinary.data["fields"]):
            np.testing.assert_allclose(file[f"field-{i}-values"][:], field["values"], atol=1e-8)
        if "timeline" in ordinary.data:
            for i, frames in enumerate(ordinary.data["timeline"]["samples"]):
                np.testing.assert_allclose(file.file[f"frames/history-{i}/values"][:], frames, atol=1e-7)
        if kind == "refine":
            assert record["verification"]["meshChecked"]
    assert model.solve(output=path, resume=True, study=study) == record
    assert isinstance(model.solve().data["points"], list)


def test_jobs_and_windows(conductor, tmp_path, monkeypatch):
    design = grid(Model(project=conductor), {"voltage": [1.0, 2.0, 3.0, 4.0]})
    directory = tmp_path / "jobs"
    for rank in range(2):
        rows = list(execute(design, directory, rank=rank, ranks=2))
        assert [row["index"] for row in rows] == [rank, rank + 2]
    first = directory / "case-0000000.h5"
    modified = first.stat().st_mtime_ns
    assert len(list(execute(design, directory))) == 4
    assert first.stat().st_mtime_ns == modified
    design["cases"][0]["model"]["voltage"] = 9.0
    with pytest.raises(ValueError, match="Checkpoint"):
        list(execute(design, directory))
    monkeypatch.setenv("OPTIFEM_RESULT_FILE", str(first))
    with TestClient(create_app()) as client, OptiFEM.ResultStore(first) as store:
        meta = client.get("/api/result").json()
        assert "inputs" not in meta and "field-0-values" in meta["fields"]
        rows = client.get("/api/result/nodes/field-0-values?start=1&count=4&stride=3")
        assert rows.status_code == 200
        packed = np.frombuffer(rows.content, dtype="<f8").reshape(4, 4)
        np.testing.assert_array_equal(packed[:, :3], store.file["points"][1:13:3])
        np.testing.assert_array_equal(packed[:, 3], store["field-0-values"][1:13:3])
        assert client.get("/api/result/nodes/field-0-values?count=16384&stride=128").status_code == 413
        assert client.get("/api/result/nodes/metadata").status_code == 404
        data = client.get("/api/result/fields/field-0-values?start=1&count=4&stride=3")
        np.testing.assert_array_equal(
            np.load(BytesIO(data.content), allow_pickle=False), store["field-0-values"][1:13:3]
        )
        assert client.get("/api/result/mesh/points?count=65536&stride=1024").status_code == 413
        assert client.get("/api/result/fields/metadata").status_code == 404


def test_cancellation(conductor, tmp_path):
    path = tmp_path / "new.h5"

    def interrupt(**_):
        raise RuntimeError("cancelled")

    with pytest.raises(RuntimeError, match="cancelled"):
        Model(project=conductor).solve(output=path, progress=interrupt)
    assert not list(tmp_path.iterdir())


def test_material_exchange():
    from optifem_studio.materials import at_temperature, material_csv

    options = dict(columns=("K", "k", "cp"), source="https://example.org/data", temperature=350)
    record = material_csv("% test\n300,12,600\n400,10,700", **options)
    assert at_temperature(record, 350)["cp"] == 650
    with pytest.raises(ValueError):
        material_csv("300,12,600\n300,10,700", **options)
    optical = material_csv("400,1.5,0\n600,1.4,0.1", columns=("nm", "n", "extinction"), source="fixture")
    assert optical["spectrum"]["rows"][1] == [600, 1.4, 0.1]


def test_checkpoint_corruption_and_racing_publishers(conductor, tmp_path):
    path = tmp_path / "shared.h5"
    model = Model(project=conductor)
    with pytest.raises(FileExistsError), OptiFEM.ResultStore(path, create=True):
        expected = model.solve(output=path)
    assert model.solve(output=path, resume=True) == expected
    assert list(tmp_path.iterdir()) == [path]
    with OptiFEM.ResultStore(path) as store:
        offset = store["field-0-values"].id.get_chunk_info(0).byte_offset
    with path.open("r+b") as stream:
        stream.seek(offset)
        byte = stream.read(1)[0]
        stream.seek(offset)
        stream.write(bytes([byte ^ 1]))
    with pytest.raises(OSError):
        model.solve(output=path, resume=True)


def test_coupled_checkpoint(conductor, tmp_path):
    """A field graph and its input association survive binary export."""
    port = {"from": "model", "field": "Potential", "unit": "V", "gain": 1, "reference": 0}
    row = dict(name="sensor", unit="V", diffusion=1e-12, reaction=1, source=0, regions={},
               faces=[dict(kind="flux", value=0)] * 6, drift=[0] * 3, coupling=[0], inputs=[port])
    model = Model(project=conductor).with_fields(row)
    path = tmp_path / "coupled.h5"
    model.solve(output=path)
    with OptiFEM.ResultStore(path) as store:
        meta = store.validate()
        assert meta["data"]["physicsPlan"]["stages"][0]["inputs"][0]["location"] == "node"
        assert meta["observables"]["Mean sensor (V)"] == pytest.approx(1.0)
        assert meta["fields"][-1]["name"] == "sensor"


def test_refined_stage_history(conductor, tmp_path):
    """The space mean follows 0, 0.5, 0.75 V under a constant unit-mean drive."""
    port = {"from": "model", "field": "Potential", "unit": "V", "gain": 1, "reference": 0}
    row = dict(name="sensor", unit="V", diffusion=1e-12, reaction=1, source=0, regions={},
               faces=[dict(kind="flux", value=0)] * 6, drift=[0] * 3, coupling=[0], inputs=[port])
    model = Model(project=conductor).with_fields(row, refined=True, time=dict(duration=2, steps=2))
    path = tmp_path / "clock.h5"
    model.solve(output=path)
    with OptiFEM.ResultStore(path) as store:
        meta = store.validate()
        assert meta["observables"]["Mean sensor (V)"] == pytest.approx(0.75)
        index = len(meta["fields"]) - 1
        series = store.file[f"frames/history-{index}/values"][:]
        assert series.shape[0] == 3
        np.testing.assert_allclose(series[0], 0)
        np.testing.assert_allclose(series[-1], store[f"field-{index}-values"][:])
