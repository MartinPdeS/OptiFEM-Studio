"""Measure single-thread optical mode solves in isolated processes with an RSS watchdog."""

import argparse
import json
import os
import platform
import subprocess
import sys
from time import perf_counter, sleep
import numpy as np
import psutil
import OptiFEM
from OptiFEM.waveguide import Waveguide
from optifem_studio._resources import available_memory

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--targets", type=int, nargs="+", default=[50000, 100000, 250000, 500000])
parser.add_argument("--order", type=int, choices=[1, 2], default=1)
parser.add_argument("--modes", type=int, choices=range(1, 7), default=1)
parser.add_argument("--seconds", type=float, default=180)
parser.add_argument("--worker", type=int, help=argparse.SUPPRESS)
args = parser.parse_args()
if args.worker:
    guide = Waveguide(size=[4e-6, 4e-6], background=1.44, resolution=round(np.sqrt(args.worker / 2)))
    guide.add_rectangle(name="core", width=0.5e-6, height=0.22e-6, material=3.48)
    mesh = guide.mesh(fit_interfaces=True)
    start = perf_counter()
    modes = mesh.solve(wavelength=1550e-9, target_index=2.5, order=args.order, count=args.modes)
    print(
        json.dumps(
            dict(
                triangles=len(mesh.space.cells),
                unknowns=modes.system_size,
                seconds=perf_counter() - start,
                residual=float(max(modes.residuals)),
                index=float(modes.effective_indices[0].real),
            )
        )
    )
else:
    environment = dict(
        os.environ, OMP_NUM_THREADS="1", OPENBLAS_NUM_THREADS="1", MKL_NUM_THREADS="1", VECLIB_MAXIMUM_THREADS="1"
    )
    print(
        json.dumps(dict(host=platform.platform(), engine=OptiFEM.__version__, order=args.order, modes=args.modes)),
        flush=True,
    )
    for target in args.targets:
        limit = int(available_memory()[0] * 0.65)
        start = perf_counter()
        with subprocess.Popen(
            [sys.executable, __file__, "--worker", str(target), "--order", str(args.order), "--modes", str(args.modes)],
            env=environment,
            stdout=subprocess.PIPE,
            text=True,
        ) as process:
            child = psutil.Process(process.pid)
            peak = 0
            status = "completed"
            while process.poll() is None:
                try:
                    peak = max(peak, child.memory_info().rss // 1024**2)
                except psutil.NoSuchProcess:
                    break
                if peak > limit or available_memory()[0] < 768:
                    status = "memory guard"
                elif perf_counter() - start > args.seconds:
                    status = "timeout"
                if status != "completed":
                    process.kill()
                    break
                sleep(0.05)
            output, _ = process.communicate()
            if process.returncode and status == "completed":
                status = "failed"
            print(
                json.dumps(
                    dict(
                        target=target,
                        peak_mib=peak,
                        limit_mib=limit,
                        status=status,
                        **(json.loads(output) if status == "completed" else {}),
                    )
                ),
                flush=True,
            )
