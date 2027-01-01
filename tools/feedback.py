"""Plan local checks, cap parallelism, and report measured command timings."""

import argparse
import json
import os
from pathlib import Path
import shlex
import subprocess
import sys
import time

import psutil

ROOT = Path(__file__).resolve().parents[1]
HISTORY = ROOT / "build" / "feedback.jsonl"
FRONTEND = ["npm", "--prefix", "frontend", "run", "typecheck"]
PYTHON = sys.executable


def changed_files(base):
    commands = [["diff", "--name-only", "-z", base], ["ls-files", "-z", "--others", "--exclude-standard"]]
    return sorted(
        {
            path
            for args in commands
            for path in subprocess.check_output(["git", *args], cwd=ROOT, text=True).split("\0")
            if path
        }
    )


def worker_count(browser=False):
    # Budget per worker includes the native solver and, when needed, Chromium.
    memory = psutil.virtual_memory().available
    limit = Path("/sys/fs/cgroup/memory.max")
    if limit.exists() and (cap := limit.read_text().strip()).isdigit():
        memory = min(memory, int(cap) - int(limit.with_name("memory.current").read_text()))
    return max(
        1,
        min(
            int(os.getenv("WORKERS", "2")), os.cpu_count() or 1, (memory - 1024**3) // ((3 if browser else 2) * 1024**3)
        ),
    )


def parallel(browser=False):
    count = worker_count(browser)
    return ["-n", str(count), "--dist=load"] if count > 1 else []


def plan(files, quick):
    checks = set()
    for path in files:
        name = Path(path).stem.lower()
        if path.startswith("docs/"):
            checks.add("docs")
        elif path.endswith(".md"):
            continue
        elif path.startswith("frontend/src/"):
            checks.add("ui")
            if "wavefield" in name:
                checks.add("wavefield")
            elif "material" in path.lower():
                checks.add("materials")
            elif any(part in name for part in ("render", "wavefield", "visual", "view", "drawing", "streamline")):
                checks.add("render")
            elif path.endswith(".css") or any(part in name for part in ("plot", "result", "tools", "motion", "export")):
                checks.add("plot")
            else:
                checks.add("shared")
        elif path.startswith("optifem_studio/assets/"):
            checks.add("ui")
        elif path.startswith("optifem_studio/") and "material" in name:
            checks.add("materials")
        elif path.startswith("optifem_studio/"):
            checks.add("solver")
        elif path.startswith("tests/test_") and path.endswith(".py") and (ROOT / path).exists():
            checks.add(path)
        else:
            checks.add("shared")
    if not checks:
        return [["make", "quality"]]
    commands = []
    if "docs" in checks and not quick:
        commands.append(["make", "docs"])
    if "shared" in checks and not quick:
        return commands + [["make", "frontend-fast"], ["make", "check"], ["make", "browser-parallel"]]
    if checks & {"ui", "shared", "materials"}:
        commands.extend([FRONTEND, ["make", "frontend-fast"]])
    suites = sorted(c for c in checks if c.startswith("tests/"))
    if "materials" in checks:
        suites.extend(["tests/test_material_catalog.py", "tests/test_compatibility.py"])
    if checks & {"shared", "solver"}:
        if not quick:
            return commands + [["make", "test-parallel"], ["make", "browser-parallel"]]
        suites += ["tests/test_volume.py::test_feedback_and_heat_balance", "tests/test_routes.py::test_builder_routes"]
    if suites:
        commands.append([PYTHON, "-m", "pytest", *dict.fromkeys(suites)])
    if checks & {"shared", "ui", "materials"}:
        scenarios = {"test_field_tools"}
        if "wavefield" in checks:
            scenarios.add("test_split_ring_wavefield")
        if checks & {"materials", "shared"}:
            scenarios.add("test_material_drop")
        if checks & {"render", "shared"}:
            scenarios.add("test_streamline_sources")
        if not quick:
            scenarios.update(["test_physics_plot_defaults", "test_machine_playback", "test_section_positions"])
            commands.append(["node", "check.mjs"])
        commands.append([PYTHON, "tests/browser_smoke.py", *parallel(True), "-k", " or ".join(sorted(scenarios))])
        commands.append([PYTHON, "tools/visual.py", *(["heat"] if quick else [])])
    return commands or [["make", "quality"]]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["quick", "affected", "benchmark", "dashboard", "test", "browser"])
    parser.add_argument("--base", default=os.environ.get("BASE", "HEAD"))
    parser.add_argument("--plan", action="store_true")
    args, extra = parser.parse_known_args()
    if args.mode in ("quick", "affected"):
        files = extra or changed_files(args.base)
        print(f"Considering {len(files)} paths relative to {args.base}")
        commands = plan(files, args.mode == "quick")
    elif args.mode == "benchmark":
        commands = [["make", "frontend-fast"], FRONTEND, FRONTEND, [PYTHON, "tools/visual.py", "heat"]]
    elif args.mode == "test":
        commands = [[PYTHON, "-m", "pytest", *parallel(), *(extra or ["tests", "frontend/tests/test_catalog.py"])]]
    elif args.mode == "browser":
        commands = [[PYTHON, "tests/browser_smoke.py", *parallel(True), *extra]]
    else:
        commands = []
    for command in commands:
        label = shlex.join(["python" if token == PYTHON else token for token in command])
        print("+", label, flush=True)
        if args.plan:
            continue
        start = time.monotonic()
        result = subprocess.run(
            command, cwd=ROOT / "frontend" if command[0] == "node" else ROOT, env={**os.environ, "PYTHON": PYTHON}
        )
        HISTORY.parent.mkdir(exist_ok=True)
        with HISTORY.open("a") as log:
            print(json.dumps([label, round(time.monotonic() - start, 3), result.returncode]), file=log)
        if result.returncode:
            sys.exit(result.returncode)
    if args.mode in ("benchmark", "dashboard") and not args.plan:
        print("Studio feedback times in seconds")
        print(" Latest  Previous  Status  Command")
        entries = {}
        for line in HISTORY.read_text().splitlines() if HISTORY.exists() else []:
            label, duration, code = json.loads(line)
            entries.setdefault(label, []).append((duration, code))
        for label, records in entries.items():
            previous = f"{records[-2][0]:.2f}" if len(records) > 1 else "-"
            status = "FAIL" if records[-1][1] else "OK"
            print(f"{records[-1][0]:7.2f} {previous:>9}  {status:6}  {label}")
        print(f"Worker limits: Python {worker_count()}, browser {worker_count(True)}")
