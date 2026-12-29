"""Reproduce the two homogeneous-block power measurements with the Studio API."""

from pathlib import Path
from optifem_studio.automation import read_table, run_design


if __name__ == "__main__":
    design = read_table(Path(__file__).with_name("design.json"))
    table = run_design(design, Path("checkpoints"))
    for row in table["rows"]:
        print(row["point"]["voltage"], row["metrics"]["Joule power (W)"])
