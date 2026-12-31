"""Time a steady voltage sweep with and without process-local operator reuse."""

import json
import os
from statistics import median
from time import perf_counter

import numpy as np

from optifem_studio.environment import runtime_manifest
from optifem_studio.execution import Model, Study


if __name__ == "__main__":
    # Homogeneous 4 x 3 x 2 µm conductor. Voltage applied across the long axis.
    voltages = [1, 1.5, 2, 2.5, 3]
    models = [
        Model(
            project=dict(
                format=3,
                physics="joule",
                compute="direct",
                grid=[14, 10, 6],
                size=[4, 3, 2],
                items=[],
                bg=dict(sigma=2, k=1, eps=1, n=1, loss=0, q=0),
                voltage=voltage,
                electrodes="x",
                sink="z_min",
                temperature=300,
            )
        )
        for voltage in voltages
    ]
    study = Study()
    study.run(models[0])
    timings = {"cold": [], "reuse": []}
    for repeat in range(7):
        results = {}
        for mode in ["cold", "reuse"] if repeat % 2 == 0 else ["reuse", "cold"]:
            cache = {} if mode == "reuse" else None
            start = perf_counter()
            samples = [study.run(model, cache=cache).data for model in models]
            timings[mode].append((perf_counter() - start) * 1000)
            results[mode] = samples
        for i, (voltage, before, after) in enumerate(zip(voltages, results["cold"], results["reuse"], strict=True)):
            for flag in ("reusedThermalSystem", "reusedElectricField"):
                if bool(after.get(flag)) != (i > 0) or before.get(flag):
                    raise RuntimeError(f"Unexpected {flag} at {voltage} V")
            # P = sigma A V² / L for parallel terminals on opposite faces.
            np.testing.assert_allclose(dict(after["metrics"])["Joule power (W)"], 3e-6 * voltage**2, rtol=1e-7)
            for a, b in zip(before["fields"], after["fields"], strict=True):
                if (a["name"], a["unit"]) != (b["name"], b["unit"]):
                    raise RuntimeError("The field name or unit changed during reuse")
                np.testing.assert_allclose(a["values"], b["values"], rtol=1e-7, atol=1e-7)
    print(
        json.dumps(
            {
                "runtime": runtime_manifest(),
                "threads": {k: os.getenv(k) for k in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS")},
                "volts": voltages,
                "milliseconds": {
                    mode: dict(median=median(times), minimum=min(times), maximum=max(times))
                    for mode, times in timings.items()
                },
            },
            indent=2,
        )
    )
