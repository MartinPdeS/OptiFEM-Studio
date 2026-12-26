"""Solve resolved Studio projects without starting a browser."""

from argparse import ArgumentParser
from datetime import datetime, timezone
import gzip
import os
import platform
from time import perf_counter
from uuid import uuid4
import json
from pathlib import Path
import OptiFEM
from . import __version__
from .builder import calculate
from .refinement import refine_study

_CONTRACT = json.loads(Path(__file__).with_name("archive.json").read_text(encoding="utf-8"))


def _validate_model(*, model: object) -> dict:
    """Check the dimensional discriminator and encoded project size before solving."""
    if (
        not isinstance(model, dict)
        or type(model.get("format")) is not int
        or model["format"] not in _CONTRACT["dimensions"].values()
    ):
        raise ValueError("Expected a section or volume model")
    if (
        len(json.dumps(model, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode())
        > _CONTRACT["modelBytes"]
    ):
        raise ValueError("Model exceeds the Studio input limit")
    return model


def _read_archive(*, path: Path) -> dict:
    """Read the same bounded envelope for batch input and resumption."""
    with gzip.open(path, "rb") as stream:
        raw = stream.read(_CONTRACT["archiveBytes"] + 1)
    if len(raw) > _CONTRACT["archiveBytes"]:
        raise ValueError("Archive exceeds 256 MiB")
    document = json.loads(raw.decode("utf-8"))
    if not isinstance(document, dict) or document.get("schema") != _CONTRACT["schema"]:
        raise ValueError("Unsupported archive. Open an ofem/2 project.")
    model = _validate_model(model=document.get("model"))
    runtime = document.get("runtime")
    if (
        not isinstance(runtime, dict)
        or not all(isinstance(runtime.get(key), str) and runtime[key] for key in ("engine", "studio"))
        or not isinstance(document.get("state"), dict)
        or not isinstance(document.get("saved"), str)
        or not isinstance(document.get("kind"), str)
        or _CONTRACT["dimensions"].get(document["kind"]) != model["format"]
    ):
        raise ValueError("Invalid archive metadata or mismatched project dimension")
    return document


def read_project(*, path: Path) -> dict:
    """Read resolved section or volume inputs from JSON or a Studio archive.

    Parameters
    ----------
    path : Path
        File containing a saved model. Archived results are ignored.

    Returns
    -------
    dict
        Planar or volume project, with geometry in µm.
    """
    if path.suffix.lower() == ".ofem":
        return _read_archive(path=path)["model"]
    return _validate_model(model=json.loads(path.read_text(encoding="utf-8")))


def solve_archive(*, project: dict, output: Path, quantity: str | None = None, resume: bool = False) -> dict:
    """Run a single study and save a new, reopenable Studio project.

    Parameters
    ----------
    project : dict
        Resolved Studio inputs, including material properties and units.
    output : Path
        New .ofem path. Existing studies are never overwritten.
    quantity : str, optional
        Monitor this observable during adaptive refinement. Omit for a fixed mesh.
    resume : bool
        Reuse a completed archive only when the submitted model, observable,
        Python, engine and Studio versions match.

    Returns
    -------
    dict
        Numerical results including mesh, fields and metrics.
    """
    _validate_model(model=project)
    if output.suffix.lower() != ".ofem":
        raise ValueError("Expected a section or volume and an .ofem destination")
    job = dict(
        inputs=json.loads(json.dumps(project, allow_nan=False)),
        quantity=quantity,
        engine=OptiFEM.__version__,
        studio=__version__,
        python=platform.python_version(),
    )
    if output.exists():
        if not resume:
            raise FileExistsError(output)
        document = _read_archive(path=output)
        if document.get("job") != job:
            raise ValueError("Inputs or runtime changed. Choose a new revision directory.")
        runs = document["state"].get("runs")
        if (
            not isinstance(runs, list)
            or len(runs) != 1
            or not isinstance(runs[0], dict)
            or runs[0].get("project") != document["model"]
        ):
            raise ValueError("Invalid batch result. Choose a new revision directory.")
        data = runs[0].get("data")
        if (
            not isinstance(data, dict)
            or not isinstance(data.get("fields"), list)
            or not data["fields"]
            or not isinstance(data.get("metrics"), list)
        ):
            raise ValueError("Missing batch fields or metrics. Choose a new revision directory.")
        return data
    start = perf_counter()
    if quantity is None:
        data = calculate(project=project, solve=True)
    else:
        study = refine_study(project=project, quantity=quantity, tolerance=project.get("adaptiveTarget", 1))
        project, data = study["model"], study["data"]
    _validate_model(model=project)
    now = datetime.now(timezone.utc).isoformat()
    volume = project["format"] == 3
    run = dict(project=project, data=data)
    state = dict(runId=1, runs=[run], log=False, mesh=None)
    if volume:
        run.update(id=1, time=now)
        options = dict(
            ghost=True,
            overlay=False,
            cross=False,
            arrows=0,
            grid=True,
            frame=False,
            paths=True,
            local=True,
            camera="iso",
            palette="Auto",
            revision=0,
        )
        state.update(
            jobs=[],
            logs=[],
            view="Surface",
            options=options,
            refId=0,
            fieldIndex=0,
            axis=2,
            position=0,
            level=0.5,
            probes=[],
            hidden=[],
            quality="wire",
            meshView="Full mesh",
            configs=[],
            report=[],
            study=dict(kind="single", key="", start=0, end=1, count=4),
            pair=False,
            sampling="quadratic",
            manual=False,
            low=0,
            high=1,
        )
    else:
        run.update(run=1)
        state.update(
            view="result",
            field=0,
            jobs=[],
            logs=[],
            scan=None,
            point=None,
            pin=None,
            vertical=False,
            paired=False,
            outlines=True,
            palette="Auto",
            reference=None,
            overlay=False,
        )
    payload = dict(
        job=job,
        seconds=perf_counter() - start,
        schema=_CONTRACT["schema"],
        saved=now,
        runtime=dict(engine=OptiFEM.__version__, studio=__version__),
        kind="volume" if volume else "section",
        model=project,
        state=state,
    )
    raw = json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()
    if len(raw) > _CONTRACT["archiveBytes"]:
        raise ValueError("Results exceed the Studio archive limit")
    temporary = output.with_suffix("." + uuid4().hex + ".tmp")
    try:
        with gzip.open(temporary, "xb", compresslevel=3) as stream:
            stream.write(raw)
        os.link(temporary, output)
    finally:
        temporary.unlink(missing_ok=True)
    return data


def main() -> None:
    """Solve each input sequentially and retain completed archives."""
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("inputs", nargs="+", type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--quantity", help="Observable to monitor during mesh refinement")
    parser.add_argument("--rank", type=int, default=0, help="Worker index starting at zero")
    parser.add_argument("--ranks", type=int, default=1, help="Number of workers sharing this output directory")
    parser.add_argument("--resume", action="store_true", help="Verify and reuse completed results")
    args = parser.parse_args()
    if not 0 <= args.rank < args.ranks or len({v.stem.casefold() for v in args.inputs}) != len(args.inputs):
        parser.error("Use a valid rank and distinct input file stems.")
    args.output.mkdir(parents=True, exist_ok=True)
    for path in args.inputs[args.rank :: args.ranks]:
        output = args.output / (path.stem + ".ofem")
        result = solve_archive(
            project=read_project(path=path), output=output, quantity=args.quantity, resume=args.resume
        )
        print(output, dict(result["metrics"]))


if __name__ == "__main__":
    main()
