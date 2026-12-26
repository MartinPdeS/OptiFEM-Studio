"""Profile isolated Maxwell runs on macOS/Linux. Emit one JSON record per case."""

import cProfile
import json
import platform
import resource
import subprocess
import sys
from time import perf_counter

import numpy as np
import OptiFEM as fem
from OptiFEM import scattering

if len(sys.argv) == 1:
    for nodes in (7, 10, 13):
        for solver in ("direct", "fgmres"):
            raw = subprocess.check_output([sys.executable, __file__, str(nodes), solver], text=True)
            record = json.loads(raw)
            if solver == "direct":
                reference = record["scattering_m2"]
            else:
                np.testing.assert_allclose(record["scattering_m2"], reference, rtol=1e-5, atol=0)
            print(raw.strip(), flush=True)
else:
    nodes = int(sys.argv[1])
    solver = sys.argv[2]
    mesh = fem.box_mesh(size=[2e-6] * 3, shape=[nodes] * 3)
    inside = np.max(abs(mesh.points[mesh.cells].mean(1) - 1e-6), axis=1) < 1e-6 / 3
    settings = dict(
        mesh=mesh,
        wavelength=1.5e-6,
        pml_depth=2e-6 / 3,
        permittivity=np.where(inside, (1.2 + 0.02j) ** 2, 1),
        angular_order=6,
        solver=solver,
        workers=1,
    )
    times = []
    for trial in range(4):
        profile = cProfile.Profile()
        start = perf_counter()
        result = profile.runcall(fem.solve_scattering_3d, **settings)
        elapsed = perf_counter() - start
        durations = {entry.code: entry.totaltime for entry in profile.getstats()}
        if trial:
            times.append(
                [durations[scattering.assemble_elements.__code__], durations[scattering.solve_edges.__code__], elapsed]
            )
    assembly, solve, total = np.median(times, axis=0) * 1000
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / (1024**2 if sys.platform == "darwin" else 1024)
    print(
        json.dumps(
            dict(
                platform=platform.platform(),
                engine=fem.__version__,
                nodes=nodes,
                solver=solver,
                cells=len(mesh.cells),
                unknowns=result.unknowns,
                assembly_ms=assembly,
                solve_ms=solve,
                total_ms=total,
                peak_mib=peak,
                residual=result.residual,
                scattering_m2=result.scattering,
            ),
            allow_nan=False,
        )
    )
