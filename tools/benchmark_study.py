"""Measure browser checkpoint playback independently of solver and rendering time."""

import argparse
import json
from pathlib import Path
import platform
import subprocess

from playwright.sync_api import sync_playwright


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--side", type=int, default=101, help="Nodes per side of a triangular grid")
    parser.add_argument("--samples", type=int, default=12)
    parser.add_argument("--repeats", type=int, default=7)
    args = parser.parse_args()
    if args.side < 2 or args.samples < 2 or args.repeats < 2:
        parser.error("Use at least two nodes per side, two samples and two repetitions.")
    frontend = Path(__file__).resolve().parents[1] / "frontend"
    bundle = subprocess.check_output(
        [
            "node",
            "-e",
            """require("esbuild").buildSync({
          entryPoints:["src/studyRepository.ts"],bundle:true,format:"iife",globalName:"repository"
        })""",
        ],
        cwd=frontend,
        text=True,
    )
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        page = browser.new_page()
        page.route(
            "https://study.invalid/**",
            lambda route: route.fulfill(content_type="text/html", body="<title>Isolated study</title>"),
        )
        page.goto("https://study.invalid/")
        page.add_script_tag(content=bundle)
        result = page.evaluate((frontend / "tests" / "benchmark-study.js").read_text(), vars(args))
        print(
            json.dumps(
                {
                    "platform": platform.platform(),
                    "architecture": platform.machine(),
                    "chromium": browser.version,
                    "node": subprocess.check_output(["node", "--version"], text=True).strip(),
                    "workload": vars(args),
                    **result,
                },
                indent=2,
            )
        )
        browser.close()
