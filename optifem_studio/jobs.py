"""Portable, non-executable Studio designs for local, MPI launcher and Slurm array workers."""

import argparse
import json
import os
from pathlib import Path
from .automation import read_table
from .execution import Model, Study
from .limits import setting


def execute(design, directory, *, rank=0, ranks=1, resume=True, study=None):
    """Run a deterministic subset of an existing Studio design on shared storage."""
    cases = design.get("cases")
    if (
        design.get("schema") != "studio-design/1"
        or not isinstance(cases, list)
        or not 1 <= len(cases) <= setting("MAX_CASES", 10000, 1000000)
    ):
        raise ValueError("Expected a bounded Studio design")
    if type(rank) != int or type(ranks) != int or not 0 <= rank < ranks:
        raise ValueError("Invalid rank or world size")
    directory = Path(directory)
    directory.mkdir(exist_ok=True, parents=True)
    for i in range(rank, len(cases), ranks):
        model = Model(project=cases[i]["model"])
        path = directory / f"case-{i:07d}.h5"
        record = model.solve(output=path, resume=resume, study=study)
        yield dict(
            index=i,
            file=path.name,
            point=cases[i].get("point", {}),
            observables=record["observables"],
            verification=record["verification"],
        )


def main():
    """Distribute independent cases by process rank. Never run shell commands from a design."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("design", type=Path)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--rank", type=int)
    parser.add_argument("--ranks", type=int)
    parser.add_argument("--refine", help="Exact observable for adaptive verification")
    parser.add_argument("--tolerance", type=float, default=1.0)
    args = parser.parse_args()
    rank, ranks = args.rank, args.ranks
    if (rank is None) != (ranks is None):
        parser.error("Provide both --rank and --ranks")
    if rank is None:
        rank, ranks = 0, 1
        for key, count in (
            ("SLURM_ARRAY_TASK_ID", "SLURM_ARRAY_TASK_COUNT"),
            ("OMPI_COMM_WORLD_RANK", "OMPI_COMM_WORLD_SIZE"),
            ("PMI_RANK", "PMI_SIZE"),
            ("SLURM_PROCID", "SLURM_NTASKS"),
        ):
            if key in os.environ:
                if key == "SLURM_ARRAY_TASK_ID" and (
                    int(os.environ["SLURM_ARRAY_TASK_MIN"]) != 0
                    or int(os.environ["SLURM_ARRAY_TASK_MAX"]) + 1 != int(os.environ[count])
                ):
                    parser.error("Use a consecutive zero-based Slurm array")
                rank, ranks = int(os.environ[key]), int(os.environ[count])
                break
    design = read_table(args.design)
    study = Study("refine", args.refine, args.tolerance) if args.refine else Study()
    for row in execute(design, args.directory, rank=rank, ranks=ranks, study=study):
        print(json.dumps(row, allow_nan=False), flush=True)


if __name__ == "__main__":
    main()
