"""Exercise server-side ownership across tab and worker lifetimes."""

import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from optifem_studio.batch import read_project
from optifem_studio.studio import create_app

headers = {"x-studio-queue": "1"}


def test_background(tmp_path, monkeypatch):
    monkeypatch.setenv("OPTIFEM_JOB_DIR", str(tmp_path))
    monkeypatch.setenv("OPTIFEM_WARM_WORKER", "1")
    project = read_project(path=Path(__file__).parent / "compatibility/v1.0/volume.ofem")
    design = dict(
        schema="studio-design/1", title="Repeated load", cases=[dict(point={"i": i}, model=project) for i in range(2)]
    )
    with TestClient(create_app()) as client:
        assert client.get("/api/jobs").status_code == 403
        client.headers.update(headers)
        assert client.get("/api/jobs", headers={"sec-fetch-site": "cross-site"}).status_code == 403
        assert client.post("/api/jobs", json={}).status_code == 422
        assert (
            client.post(
                "/api/jobs", json=dict(design, cases=[dict(point={"i": 0}, model=dict(project, ramPercent=81))])
            ).status_code
            == 422
        )
        assert client.post("/api/jobs/unknown/delete").status_code == 404
        job = client.post("/api/jobs", json=design).json()["id"]
        url = f"/api/jobs/{job}"
        assert client.post(url + "/delete").status_code == 409
        assert client.post(url + "/pause").is_success
        assert client.get("/api/jobs").json()[0]["state"] == "Paused"
        assert client.post(url + "/resume").is_success
    with TestClient(create_app(), headers=headers) as client:
        assert client.get("/api/jobs").json()[0]["state"] == "Paused"
        assert client.post(url + "/resume").is_success
        for _ in range(600):
            row = client.get("/api/jobs").json()[0]
            if row["state"] not in ("Queued", "Running"):
                break
            time.sleep(0.05)
        assert row["state"] == "Completed", row
        assert row["done"] == 2
        table = client.get(url + "/results").json()
        assert table["cases"] == design["cases"]
        assert table["rows"][0]["metrics"]["Elements"] == table["rows"][1]["metrics"]["Elements"]
        assert client.post(url + "/delete").is_success
        assert not (tmp_path / job).exists()
        assert not client.get("/api/jobs").json()


def test_batch_cache(tmp_path):
    from optifem_studio.automation import run_design
    from optifem_studio.batch import _read_archive

    project = dict(
        format=3,
        physics="joule",
        size=[4, 3, 2],
        grid=[8, 6, 4],
        items=[],
        bg=dict(sigma=2, k=1, eps=1, n=1, loss=0, q=0),
        electrodes="x",
        sink="z_min",
        temperature=300,
    )
    cases = [dict(point=dict(voltage=v), model=dict(project, voltage=v)) for v in [1, 2]]
    result = run_design(dict(schema="studio-design/1", cases=cases), tmp_path)
    for row in result["rows"]:
        assert row["metrics"]["Joule power (W)"] == pytest.approx(3e-6 * row["point"]["voltage"] ** 2, rel=1e-7)
    data = _read_archive(path=tmp_path / "sample-00002.ofem")["state"]["runs"][0]["data"]
    assert data["reusedThermalSystem"] and data["reusedElectricField"]
