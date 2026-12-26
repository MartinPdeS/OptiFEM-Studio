"""Build a local application directory with an optional PyInstaller installation."""

import argparse
import OptiFEM
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory


def main():
    """Package one .ofapp and a platform-specific runtime without altering the model."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", type=Path)
    parser.add_argument("--output", type=Path, default=Path("dist"))
    args = parser.parse_args()
    if args.project.suffix.lower() != ".ofapp" or args.project.stat().st_size > 2000000:
        parser.error("Provide a Studio .ofapp up to 2 MB.")
    content = args.project.read_bytes()
    model = json.loads(content)
    if not isinstance(model, dict) or model.get("version") != 1 or not model.get("inputs") or not model.get("model"):
        parser.error("Expected a version 1 Studio application.")
    if (args.output / "Simulation").exists():
        parser.error("Choose an output directory without an existing Simulation folder.")
    with TemporaryDirectory() as work:
        root = Path(work)
        (root / "model.ofapp").write_bytes(content)
        command = [
            sys.executable,
            "-m",
            "PyInstaller",
            "--paths",
            str(Path(OptiFEM.__file__).resolve().parents[1]),
            "--paths",
            str(Path(__file__).resolve().parents[1]),
            "--hidden-import",
            "OptiFEM._native",
            "--onedir",
            "--name",
            "Simulation",
            "--distpath",
            str(args.output.resolve()),
            "--specpath",
            work,
            "--workpath",
            str(root / "build"),
            "--add-data",
            str(root / "model.ofapp") + ":.",
            "--collect-data",
            "optifem_studio",
            "--collect-binaries",
            "OptiFEM",
            "--collect-data",
            "OptiFEM",
            "--hidden-import",
            "optifem_studio.worker",
            "--hidden-import",
            "optifem_studio.assembly",
            "--hidden-import",
            "uvicorn.protocols.websockets.websockets_sansio_impl",
        ]
        for package in (
            "matplotlib",
            "plotly",
            "kaleido",
            "gmsh",
            "OCP",
            "cadquery",
            "mlx",
            "bokeh",
            "vtk",
            "sklearn",
            "pandas",
            "IPython",
            "PyQt6",
            "tkinter",
            "torch",
            "cupy",
            "pytest",
            "notebook",
            "playwright",
        ):
            command.extend(["--exclude-module", package])
        subprocess.run([*command, str(Path(__file__).with_name("_launcher.py"))], check=True)


if __name__ == "__main__":
    main()
