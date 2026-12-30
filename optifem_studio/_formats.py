"""Version identifiers shared by Studio readers, writers and job runners."""

import json
from pathlib import Path

CONTRACT = json.loads(Path(__file__).with_name("archive.json").read_text(encoding="utf-8"))
DESIGN = "studio-design/1"
TABLE = "studio-table/1"
RUN = "studio-run/1"
BINARY = "studio-binary/1"
PLAN_VERSION = 1
