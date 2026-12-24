"""Check an insulated conductor and a parallel-plate capacitor against exact solutions."""

from time import perf_counter
import numpy as np
from optifem_studio.builder import calculate

# SI inputs except for the Studio geometry in micrometers.
length, width, thickness = 4e-6, 3e-6, 2e-6
voltage = 2.0
conductivity = 2.0
thermal_conductivity = 1.0
permittivity = 8.8541878128e-12
electric_field = voltage / length
power_density = conductivity * electric_field**2
volume = length * width * thickness
references = {
    "Joule power (W)": power_density * volume,
    "Resistance (Ω)": length / (conductivity * width * thickness),
    "Peak above sink (K)": power_density * thickness**2 / (2 * thermal_conductivity),
    "Stored energy (J)": permittivity * electric_field**2 * volume / 2,
}
project = dict(
    format=3,
    size=[length * 1e6, width * 1e6, thickness * 1e6],
    items=[],
    bg=dict(sigma=conductivity, k=thermal_conductivity, eps=1, n=1, loss=0, q=0),
    voltage=voltage,
    electrodes="x",
    sink="z_min",
    temperature=300,
)
previous_error = np.inf
print("engine,physics,tetrahedra,quantity,reference,computed,relative_error,seconds")
for factor in (1, 2, 3):
    for physics in ("joule", "static"):
        model = dict(project, physics=physics, grid=[factor * count for count in (8, 6, 4)])
        start = perf_counter()
        data = calculate(project=model, solve=True)
        seconds = perf_counter() - start
        metrics = dict(data["metrics"])
        quantities = ("Stored energy (J)",) if physics == "static" else ("Joule power (W)", "Resistance (Ω)", "Peak above sink (K)")
        for quantity in quantities:
            reference = references[quantity]
            value = metrics[quantity]
            error = abs(value / reference - 1)
            print(f"{data['engine']},{physics},{len(data['cells'])},{quantity},{reference:.10g},{value:.10g},{error:.6g},{seconds:.4f}")
            if quantity == "Peak above sink (K)":
                if not error < previous_error:
                    raise RuntimeError("Temperature error did not decrease under refinement.")
                previous_error = error
            else:
                np.testing.assert_allclose(value, reference, rtol=1e-7, atol=0)
if previous_error >= 0.006:
    raise RuntimeError("Final relative error in peak rise exceeds the 0.6% acceptance threshold.")
