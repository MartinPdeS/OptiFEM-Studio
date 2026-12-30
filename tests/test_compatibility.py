"""Candidate 1.0 interfaces. Read original files independently of the current writers."""

import inspect
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys

import pytest

from optifem_studio import automation, batch, execution, jobs, materials, sensitivity, studio

BASE = Path(__file__).parent / "compatibility" / "v1.0"


def public_api():
    """Generate the reviewable call signatures of the supported Python entry points."""
    modules = {
        execution: ("Model", "Study", "Result"),
        automation: ("grid", "read_table", "run_design", "write_table", "read_solution", "mesh_arrays", "write_vtu"),
        batch: ("read_project", "solve_archive"),
        jobs: ("execute",),
        materials: (
            "catalog",
            "at_temperature",
            "material_csv",
            "multiphysics",
            "optical_range",
            "pyoptik_spectrum",
            "cubic_stiffness",
        ),
        sensitivity: ("SensitivityStudy", "Linearization"),
        studio: ("create_app",),
    }
    contract = {}
    for module, names in modules.items():
        for name in names:
            obj = getattr(module, name)
            exports = {name: obj}
            if inspect.isclass(obj):
                exports.update(
                    {
                        f"{name}.{key}": getattr(obj, key)
                        for key, value in vars(obj).items()
                        if not key.startswith("_")
                        and (inspect.isfunction(value) or isinstance(value, (staticmethod, classmethod, property)))
                    }
                )
            for key, member in exports.items():
                path = f"{module.__name__}.{key}"
                if isinstance(member, property):
                    contract[path] = "property" if member.fset else "read-only property"
                    continue
                params = [
                    p.replace(annotation=inspect.Parameter.empty) for p in inspect.signature(member).parameters.values()
                ]
                contract[path] = ("class " if inspect.isclass(member) else "") + str(inspect.Signature(params))
    return contract


def test_required_engine_interfaces():
    """Exercise the minimum engine contract even on CI workers without Gmsh."""
    from OptiFEM import MaxwellVolume, SchwarzSolver, material_response, plan_scattering_solver, turbulent_channel
    from OptiFEM.cad_conduction import solve_cad_conduction
    from OptiFEM.cad_selections import capture_selections
    from OptiFEM.cad_verification import checked_cad_mesh, fit_imported_cad
    from OptiFEM.device_physics import planar_apertures
    from OptiFEM.material_design import regulated_heater
    from OptiFEM.topology import DensityFilter

    controls = {"strict", "intersections", "witness_error_m", "profile_intervals", "rim_ratio", "trim_intervals"}
    required = {
        checked_cad_mesh: controls,
        fit_imported_cad: controls | {"retry", "selections"},
        solve_cad_conduction: {"mesh", "conductivity", "axis", "start", "end"},
        capture_selections: {"imported", "parts", "faces"},
        planar_apertures: {"mesh"},
        MaxwellVolume: {"port_faces"},
        SchwarzSolver: {"coarse"},
        turbulent_channel: {"wall_flux", "inlet_bulk", "turbulent_prandtl"},
        material_response: {"coefficient", "load", "space"},
        regulated_heater: {"response", "feedback"},
        DensityFilter: {"points", "radius"},
        plan_scattering_solver: {"unknowns", "order"},
    }
    for api, names in required.items():
        missing = names - inspect.signature(api).parameters.keys()
        assert not missing, f"{api.__name__} lacks {sorted(missing)}"


def test_public_api():
    expected = json.loads((BASE / "public_api.json").read_text(encoding="utf-8"))
    actual = public_api()
    assert {name: actual.get(name) for name in expected} == expected


@pytest.mark.parametrize("kind,observable", [("volume", "Joule power (W)"), ("section", "Joule power (W/m)")])
def test_saved_project(kind, observable, tmp_path):
    path = BASE / f"{kind}.ofem"
    model = execution.Model(project=batch.read_project(path=path))
    assert model.kind == kind
    original = automation.read_solution(path, run=1)
    result = model.solve()
    record = result.record()
    assert record["schema"] == "studio-run/1"
    assert record["study"] == {"operation": "solve", "quantity": None, "tolerance": None}
    assert [(f["name"], f["unit"]) for f in original["fields"]] == [
        (f["name"], f["unit"]) for f in result.data["fields"]
    ]
    reference = dict(original.get("observables", original["metrics"]))[observable]
    assert record["observables"][observable] == pytest.approx(reference, rel=1e-7, abs=0)
    if kind == "volume":
        # sigma * area / length * V², with micrometres converted to metres.
        assert reference == pytest.approx(2 * 6e-12 / 4e-6 * 2**2, rel=1e-10, abs=0)
    target = tmp_path / "run.json"
    target.write_text(json.dumps(record), encoding="utf-8")
    assert automation.read_solution(target)["cells"] == result.data["cells"]


def test_frozen_python_study(tmp_path, monkeypatch, capsys):
    monkeypatch.chdir(tmp_path)
    runpy.run_path(str(BASE / "replay.py"), run_name="__main__")
    readings = [list(map(float, line.split())) for line in capsys.readouterr().out.splitlines()]
    assert [v for v, _ in readings] == [1, 2]
    assert [p for _, p in readings] == pytest.approx([3e-6, 12e-6], rel=1e-8, abs=0)


def test_cli_contract(tmp_path):
    help_text = subprocess.check_output([sys.executable, "-m", "optifem_studio", "--help"], text=True)
    assert "--port" in help_text
    output = tmp_path / "jobs"
    command = [
        sys.executable,
        "-m",
        "optifem_studio.batch",
        str(BASE / "volume.ofem"),
        "--output",
        str(output),
        "--rank",
        "0",
        "--ranks",
        "1",
    ]
    subprocess.run(command, check=True, env={**os.environ, "PYTHONIOENCODING": "cp1252"})
    archive = output / "volume.ofem"
    saved = archive.stat().st_mtime_ns
    subprocess.run([*command, "--resume"], check=True)
    assert archive.stat().st_mtime_ns == saved
    assert batch.read_project(path=archive) == batch.read_project(path=BASE / "volume.ofem")


@pytest.mark.parametrize("version", [None, 0, 2, True, "1"])
def test_reject_unversioned_or_unknown_plans(tmp_path, version):
    path = tmp_path / "readings.json"
    plan = {"title": "Sweep"}
    if version is not None:
        plan["version"] = version
    path.write_text(json.dumps({"plan": plan, "rows": []}), encoding="utf-8")
    with pytest.raises(ValueError, match="versioned"):
        automation.read_table(path)


def test_design_validation_precedes_all_workers(tmp_path):
    design = automation.read_table(BASE / "design.json")
    del design["cases"][1]["point"]
    with pytest.raises(ValueError, match="coordinates"):
        list(jobs.execute(design, tmp_path, ranks=2))
    with pytest.raises(ValueError, match="coordinates"):
        automation.run_design(design, tmp_path)
    assert not list(tmp_path.iterdir())


if __name__ == "__main__":
    print(json.dumps(public_api(), indent=2, sort_keys=True))
