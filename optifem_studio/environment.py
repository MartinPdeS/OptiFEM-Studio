"""Portable solver provenance shared by browser jobs, archives and checkpoints."""

from functools import lru_cache
import hashlib
from importlib.metadata import PackageNotFoundError, version
import json
import os
from pathlib import Path
import platform

import OptiFEM

from ._version import __version__


def source_digest(root):
    """Identify code and packaged data independently of the checkout path."""
    digest = hashlib.sha256()
    for path in sorted(root.rglob("*")):
        if path.suffix not in {".py", ".so", ".dylib", ".dll", ".pyd", ".json", ".js"} or not path.is_file():
            continue
        digest.update(path.relative_to(root).as_posix().encode() + b"\0")
        with path.open("rb") as stream:
            digest.update(hashlib.file_digest(stream, "sha256").digest())
    return digest.hexdigest()


@lru_cache(maxsize=1)
def _process_build():
    """Snapshot the loaded installation once per worker, including editable builds."""
    details = {
        "schema": "optifem-runtime/1",
        "engine": OptiFEM.__version__,
        "studio": __version__,
        "python": platform.python_version(),
        "implementation": platform.python_implementation(),
        "system": platform.system(),
        "machine": platform.machine(),
        "engineBuild": source_digest(Path(OptiFEM.__file__).resolve().parent),
        "studioBuild": source_digest(Path(__file__).resolve().parent),
    }
    for package in ("numpy", "scipy", "gmsh", "h5py", "threadpoolctl", "cupy", "pyamg", "petsc4py"):
        try:
            details[package] = version(package)
        except PackageNotFoundError:
            details[package] = "absent"
    return details


def runtime_manifest():
    """Identify the loaded installation and requested thread counts without local paths."""
    details = _process_build().copy()
    for key in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
        details[key] = os.environ.get(key, "default")
    details["fingerprint"] = hashlib.sha256(json.dumps(details, sort_keys=True).encode()).hexdigest()
    return details


if __name__ == "__main__":
    import argparse
    import sys

    parser = argparse.ArgumentParser(description="Print the current Studio environment or compare a saved manifest.")
    parser.add_argument("--check", type=Path, help="Compare with a saved optifem-environment.json before solving.")
    args = parser.parse_args()
    current = runtime_manifest()
    if args.check is None:
        print(json.dumps(current, indent=2, sort_keys=True))
    else:
        try:
            recorded = json.loads(args.check.read_text(encoding="utf-8"))
        except (OSError, ValueError) as error:
            parser.error(str(error))
        if not isinstance(recorded, dict) or recorded.get("schema") != current["schema"]:
            parser.error("Expected an optifem-runtime/1 environment file.")
        for key in sorted(current.keys() | recorded.keys()):
            if key not in recorded or key not in current or current[key] != recorded[key]:
                print(f"{key!r} changed from {recorded.get(key)!r} to {current.get(key)!r}", file=sys.stderr)
        if current != recorded:
            sys.exit(1)
        print("Environment matches", current["fingerprint"])
