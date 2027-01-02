"""Profile a solved, high-DPI bowtie. Browser cadence and plot updates are distinct."""

import argparse
import json
import os
import platform
import subprocess
import sys
import time
from tempfile import TemporaryDirectory
from urllib.request import urlopen

from playwright.sync_api import sync_playwright


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--port", type=int, default=8194)
parser.add_argument("--channel", default="chrome")
parser.add_argument("--repeats", type=int, default=3)
args = parser.parse_args()
url = f"http://127.0.0.1:{args.port}/?volume&example=Plasmonic%20bowtie%20nanoantenna"
records = []
errors = []
with TemporaryDirectory() as jobs:
    server = subprocess.Popen(
        [sys.executable, "-m", "optifem_studio", "--port", str(args.port)],
        env={**os.environ, "OPTIFEM_JOB_DIR": jobs},
    )
    try:
        for attempt in range(90):
            if server.poll() is not None:
                raise RuntimeError("Studio exited before startup")
            try:
                urlopen(url, timeout=1).close()
                break
            except OSError:
                time.sleep(0.25)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel=args.channel, args=["--enable-unsafe-swiftshader"])
            page = browser.new_page(viewport={"width": 1444, "height": 875}, device_scale_factor=2)
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.add_init_script("""window.stats={};
              for (const [obj,method] of [[Worker,'postMessage'],[WebGL2RenderingContext,'texImage3D'],
                                          [WebGL2RenderingContext,'texSubImage3D']]) {
                const original=obj.prototype[method];
                obj.prototype[method]=function(...args){
                  stats[method]=(stats[method]||0)+1;
                  return original.apply(this,args);
                };
              }""")
            page.goto(url)
            page.locator(".bar .primary").click()
            canvas = page.get_by_label("3D wavefield", exact=True)
            canvas.wait_for(timeout=150000)
            page.get_by_role("tab", name="Plot", exact=True).click()
            grid = page.locator("[data-grid-quality]")
            grid.filter(has_text="interpolation").wait_for(timeout=90000)
            page.get_by_text("Volume & scale", exact=True).click()
            for name, value in [("Amplitude mask", "19"), ("Cycle speed", "55"), ("Cycle angle", "109")]:
                page.get_by_label(name, exact=True).fill(value)
            page.get_by_label("Amplitude range", exact=True).select_option("99.9")
            for name in ("WebGPU interpolation", "Presentation glow"):
                box = page.locator(f'label[data-field="{name}"]')
                if not box.locator("input").is_checked():
                    box.click()
            page.wait_for_function("""() => /WebGPU|fallback/.test(document.querySelector('[data-grid-quality]').innerText)""")
            quality = grid.inner_text()
            full = canvas.evaluate("c=>[c.width,c.height]")
            for mode in ("Propagation", "Signed field"):
                if mode == "Signed field":
                    page.locator("[data-wave-quantity] .field-picker-trigger").click()
                    page.locator(".field-picker").get_by_role("button", name="Signed field", exact=True).click()
                    page.keyboard.press("Escape")
                page.get_by_label("Play cycle", exact=True).click()
                page.wait_for_timeout(900)
                for _ in range(args.repeats):
                    record = page.evaluate("""async()=>{
                      window.stats={};
                      const start=performance.now(), angle=document.querySelector('.wave-cycle input');
                      let prior=start, last=angle.value, changes=0;
                      const times=[];
                      do {
                        await new Promise(requestAnimationFrame);
                        const now=performance.now();
                        times.push(now-prior);prior=now;
                        if(last!==angle.value){changes++;last=angle.value;}
                      } while(prior-start<2200);
                      const seconds=(prior-start)/1000;
                      times.sort((a,b)=>a-b);
                      return {browserHz:times.length/seconds, playbackHz:changes/seconds,
                              p95ms:times[Math.floor(times.length*.95)], transfers:stats};
                    }""")
                    records.append({"mode": mode, **record})
                    assert record["playbackHz"] > 0 and not record["transfers"], record
                page.get_by_label("Pause cycle", exact=True).click()
                page.get_by_label("Play cycle", exact=True).wait_for()
                assert canvas.evaluate("c=>[c.width,c.height]") == full
            print(json.dumps(dict(system=platform.platform(), browser=browser.version, grid=quality,
                                  canvas=full, samples=records, errors=errors)))
            browser.close()
            assert not errors, errors
    finally:
        server.terminate()
        server.wait(timeout=15)
