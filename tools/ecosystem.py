"""Audit sibling checkouts without building, installing or modifying them."""

import argparse
import ast
from collections import defaultdict
import hashlib
from importlib.metadata import PackageNotFoundError, version
import json
import os
from pathlib import Path
import subprocess
import sys
import tomllib

import yaml


loader = getattr(yaml, "CSafeLoader", yaml.SafeLoader)


def inspect_sources(folder, names, origins):
    """Collect explicit OptiFEM references and identical module-level function bodies."""
    uses = defaultdict(set)
    bodies = defaultdict(list)
    for path in sorted(folder.rglob("*.py")):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        relative = path.relative_to(folder.parent).as_posix()
        aliases = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                aliases.update(item.asname or item.name for item in node.names if item.name == "OptiFEM")
            if isinstance(node, ast.ImportFrom) and not node.level:
                for item in node.names:
                    if item.name in names and (node.module == "OptiFEM" or node.module == origins.get(item.name, "")):
                        uses[item.name].add(relative)
        for node in ast.walk(tree):
            if isinstance(node, ast.Attribute) and isinstance(node.value, ast.Name):
                if node.value.id in aliases and node.attr in names:
                    uses[node.attr].add(relative)
        for node in tree.body:
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.end_lineno - node.lineno >= 9:
                body = node.body[1:] if ast.get_docstring(node) is not None else node.body
                if body:
                    code = ast.dump(ast.Module(body=body, type_ignores=[]))
                    bodies[hashlib.sha256(code.encode()).hexdigest()].append(f"{relative}:{node.lineno} {node.name}")
    return {name: sorted(files) for name, files in sorted(uses.items())}, bodies


def inventory(folder):
    """Compare actual designs separately from plot choices, receipts or image encodings."""
    models = {}
    studies = {}
    for path in sorted(folder.glob("*/example.yml")):
        entry = yaml.load(path.read_text(encoding="utf-8"), Loader=loader)
        models[path.parent.name] = {key: entry[key] for key in ("model", "visualization", "validation")}
        for study in entry["studies"]:
            studies[study["id"]] = [entry["model"], study["plan"]]
    for path in sorted((folder / "studies").glob("*.yml")):
        entry = yaml.load(path.read_text(encoding="utf-8"), Loader=loader)
        studies[entry["id"]] = [entry["source"], entry["plan"]]
    return {"models": models, "studies": studies}


if __name__ == "__main__":
    studio = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path, help="Also qualify a full --all benchmark report")
    args = parser.parse_args()
    root = studio.parent
    engine = root / "OptiFEM"
    benchmarks = root / "OptiFEM-Benchmarks"
    examples = root / "OptiFEM-Examples"
    output = studio / "build/ecosystem"
    output.mkdir(parents=True, exist_ok=True)
    records = {}
    issues = []
    for project in (
        "Scientific-CAD",
        "Scientific-Mesh",
        "Scientific-Renderer",
        "Scientific-Studio",
        "Scientific-Plot",
        "Scientific-Studies",
        "OptiFEM",
        "OptiFEM-Studio",
        "OptiFEM-Benchmarks",
        "OptiFEM-Examples",
    ):
        repo = root / project
        git = ["git", "-C", str(repo)]
        revision = subprocess.check_output([*git, "rev-parse", "HEAD"], text=True).strip()
        dirty = bool(subprocess.check_output([*git, "status", "--porcelain"]))
        expected = installed = None
        if (repo / "pyproject.toml").exists():
            expected = tomllib.loads((repo / "pyproject.toml").read_text())["project"]["version"]
            try:
                installed = version(project)
            except PackageNotFoundError:
                pass
            if expected != installed and project != "OptiFEM-Benchmarks":
                issues.append(f"{project} distribution {installed} differs from source {expected}")
        elif (repo / "package.json").exists():
            expected = json.loads((repo / "package.json").read_text())["version"]
            pinned = json.loads((studio / "frontend/shared.json").read_text())[project]["version"]
            if expected != pinned:
                issues.append(f"{project} browser pin {pinned} differs from source {expected}")
        records[project] = dict(revision=revision, dirty=dirty, source=expected, distribution=installed)
    for folder in (studio / "examples", examples):
        subprocess.run(
            [sys.executable, str(studio / "tools/compile_examples.py"), "--validate-only"],
            check=True,
            env={**os.environ, "OPTIFEM_EXAMPLES": str(folder)},
        )
    subprocess.run([sys.executable, "catalog.py", "--check"], cwd=examples, check=True)
    bundled, standalone = inventory(studio / "examples"), inventory(examples)
    differences = {}
    for key in bundled:
        a, b = bundled[key], standalone[key]
        differences[key] = dict(
            studio=len(a),
            standalone=len(b),
            only_studio=sorted(a.keys() - b.keys()),
            only_standalone=sorted(b.keys() - a.keys()),
            changed=sorted(k for k in a.keys() & b.keys() if a[k] != b[k]),
        )
    api = ast.parse((engine / "OptiFEM/__init__.py").read_text())
    names = set(
        ast.literal_eval(
            next(
                n.value
                for n in api.body
                if isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == "__all__" for t in n.targets)
            )
        )
    )
    origins = {
        item.asname or item.name: "OptiFEM." + node.module
        for node in api.body
        if isinstance(node, ast.ImportFrom) and node.level == 1 and node.module
        for item in node.names
    }
    uses = {}
    bodies = {}
    for label, folder in (
        ("studio", studio / "optifem_studio"),
        ("benchmarks", benchmarks / "optifem_benchmarks"),
        ("tests", engine / "tests"),
        ("validation", engine / "validation"),
        ("engine", engine / "OptiFEM"),
    ):
        uses[label], bodies[label] = inspect_sources(folder, names, origins)
    duplicates = []
    for digest in sorted(set().union(*bodies.values())):
        matches = {
            label: table[digest]
            for label, table in bodies.items()
            if digest in table and label not in ("tests", "validation")
        }
        if len(matches) > 1:
            duplicates.append(matches)
    coverage = {
        name: {k: uses[k].get(name, []) for k in ("studio", "benchmarks", "tests", "validation")}
        for name in sorted(names)
    }
    data = dict(
        repositories=records, catalogs=differences, public_api=coverage, identical_bodies=duplicates, issues=issues
    )
    (output / "inventory.json").write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    lines = [
        "# OptiFEM ecosystem inventory",
        "",
        "| Project | Checkout | Distribution | Revision | Local edits |",
        "|---|---|---|---|---|",
    ]
    for project, r in records.items():
        lines.append(
            f"| {project} | {r['source'] or '—'} | {r['distribution'] or '—'} | {r['revision'][:10]} | {r['dirty']} |"
        )
    lines.extend(["", "## Catalog comparison", ""])
    for key, row in differences.items():
        lines.extend(
            [
                f"### {key.title()}",
                "",
                f"{row['studio']} bundled and {row['standalone']} standalone.",
                "",
                "Studio only · " + (", ".join(row["only_studio"]) or "none"),
                "",
                "Standalone only · " + (", ".join(row["only_standalone"]) or "none"),
                "",
                "Changed definitions · " + (", ".join(row["changed"]) or "none"),
                "",
            ]
        )
    lines.extend(
        [
            "## Engine references",
            "",
            "Counts show Python files with explicit imports or module attribute references. Dynamic access, indirect calls and actual UI availability require manual review.",
            "",
            "| Public name | Studio | Benchmarks | Engine tests | Engine validation |",
            "|---|---:|---:|---:|---:|",
        ]
    )
    for name, row in coverage.items():
        lines.append(
            f"| `{name}` | {len(row['studio'])} | {len(row['benchmarks'])} | {len(row['tests'])} | {len(row['validation'])} |"
        )
    lines.extend(
        [
            "",
            "## Duplicate candidates",
            "",
            "Identical top-level Python function bodies spanning at least ten source lines, ignoring docstrings. Embedded vendor copies and alternate implementations require manual review.",
            "",
        ]
    )
    lines.extend("- " + " · ".join(sum(row.values(), [])) for row in duplicates)
    if not duplicates:
        lines.append("No exact cross-project matches.")
    (output / "inventory.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(output / "inventory.md")
    if args.report:
        subprocess.run(
            [
                sys.executable,
                "-m",
                "tools.qualify",
                str(args.report.resolve()),
                "--output",
                str(output / "readiness.json"),
            ],
            cwd=benchmarks,
            check=True,
        )
    if issues:
        raise SystemExit("\n".join(issues))
