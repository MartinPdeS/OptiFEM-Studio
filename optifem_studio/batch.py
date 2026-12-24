"""Solve resolved Studio projects without starting a browser."""

from argparse import ArgumentParser
from datetime import datetime, timezone
import gzip
import json
from pathlib import Path
import OptiFEM
from . import __version__
from .builder import calculate
from .refinement import refine_study


def read_project(*, path: Path) -> dict:
    """Read resolved section or volume inputs from JSON or a Studio archive.

    Parameters
    ----------
    path : Path
        File containing a saved model. Archived results are ignored.

    Returns
    -------
    dict
        Version 2 or 3 project, with geometry in µm.
    """
    if path.suffix.lower() == ".ofem":
        with gzip.open(path, "rb") as stream:
            raw = stream.read(256 * 1024**2 + 1)
        if len(raw) > 256 * 1024**2:
            raise ValueError("Archive exceeds 256 MiB")
        document = json.loads(raw)
        if document.get("schema") != "ofem/1" or document.get("kind") not in ("section", "volume"):
            raise ValueError("Expected a Studio section or volume")
        model = document["model"]
    else:
        model = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(model, dict) or model.get("format") not in (2, 3):
        raise ValueError("Expected a section or volume model")
    return model


def solve_archive(*, project: dict, output: Path, quantity: str | None = None) -> dict:
    """Run a single study and save a new, reopenable Studio project.

    Parameters
    ----------
    project : dict
        Resolved Studio inputs, including material properties and units.
    output : Path
        New .ofem path. Existing studies are never overwritten.
    quantity : str, optional
        Monitor this observable during adaptive refinement. Omit for a fixed mesh.

    Returns
    -------
    dict
        Numerical results including mesh, fields and metrics.
    """
    if output.suffix.lower() != ".ofem" or project.get("format") not in (2, 3):
        raise ValueError("Expected a section or volume and an .ofem destination")
    if output.exists():
        raise FileExistsError(output)
    if quantity is None:
        data = calculate(project=project, solve=True)
    else:
        study = refine_study(project=project, quantity=quantity, tolerance=project.get("adaptiveTarget", 1))
        project, data = study["model"], study["data"]
    if len(json.dumps(project).encode()) > 131072:
        raise ValueError("Model exceeds the Studio input limit")
    now = datetime.now(timezone.utc).isoformat()
    volume = project["format"] == 3
    run = dict(project=project, data=data)
    state = dict(runId=1, runs=[run], log=False, mesh=None)
    if volume:
        run.update(id=1, time=now)
        options = dict(ghost=True, overlay=False, cross=False, arrows=0, grid=True, frame=False, paths=True, local=True, camera="iso", palette="Auto", revision=0)
        state.update(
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
        state.update(view="result", field=0, jobs=[], logs=[], scan=None, point=None, pin=None, vertical=False, paired=False, outlines=True, palette="Auto", reference=None, overlay=False)
    payload = dict(schema="ofem/1", saved=now, runtime=dict(engine=OptiFEM.__version__, studio=__version__), kind="volume" if volume else "section", model=project, state=state)
    raw = json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()
    if len(raw) > 256 * 1024**2:
        raise ValueError("Results exceed the Studio archive limit")
    with gzip.open(output, "xb", compresslevel=3) as stream:
        stream.write(raw)
    return data


def main() -> None:
    """Solve each input sequentially and retain completed archives."""
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("inputs", nargs="+", type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--quantity", help="Observable to monitor during mesh refinement")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    for path in args.inputs:
        output = args.output / (path.stem + ".ofem")
        result = solve_archive(project=read_project(path=path), output=output, quantity=args.quantity)
        print(output, dict(result["metrics"]))


if __name__ == "__main__":
    main()
