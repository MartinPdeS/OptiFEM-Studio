import type { Project } from "./model";

// Emit data as a quoted JSON string. User labels never become Python identifiers or source.
export function nativePython(project:Project) {
  return `"""Steady planar fields with OptiFEM and NumPy. Edit the resolved inputs below."""
import json
import numpy as np
from OptiFEM.waveguide import Waveguide
from OptiFEM.multiphysics import (
    MultiphysicsMaterial, ThermalProperties, ElectricalProperties,
    CurrentSolver, ElectrostaticSolver, ThermalSolver,
)

model = json.loads(${JSON.stringify(JSON.stringify(project))})

# Dimensions in micrometres, conductivity in S/m and W/(m K), heating in W/m³.
regions = [model["bg"]] + [item["mat"] for item in model["items"]]
materials = [
    MultiphysicsMaterial(
        optical=m["n"],
        thermal=ThermalProperties(conductivity=m["k"], thermo_optic_coefficient=m["dn"]),
        electrical=ElectricalProperties(relative_permittivity=m["eps"], conductivity=m["sigma"]),
    )
    for m in regions
]
resolution = model["study"]["res"]
domain = Waveguide(size=np.array([model["w"], model["h"]]) * 1e-6,
                   background=materials[0], resolution=resolution)
operations, refinement = [], {}
for i, item in enumerate(model["items"], 1):
    center = np.array([item["x"], item["y"]]) * 1e-6
    extent = np.array([item["w"], item["h"]]) * 1e-6
    name = f"region{i}"
    options = dict(name=name, material=materials[i])
    if item["kind"] == "rectangle":
        domain.add_rectangle(position=center, width=extent[0], height=extent[1], **options)
    elif item["kind"] in ("circle", "ellipse"):
        domain.add_ellipse(position=center, radii=extent / 2, **options)
    elif item["kind"] == "polygon":
        domain.add_polygon(vertices=center + np.array(item["points"]) * extent, **options)
    else:
        raise ValueError(item["kind"])
    operations.append(item["op"])
    if "refinement" in item:
        refinement[name] = item["refinement"]
sizing = {"quality_passes": 2} if operations else {}
if refinement:
    sizing["region_refinement"] = refinement
if model.get("featureResolution", 1) > 1:
    sizing["feature_resolution"] = model["featureResolution"]
mesh = domain.mesh(resolution=resolution, region_operations=operations, fit_interfaces=True, **sizing)

physics = model["physics"]
solvers = {}
if physics["electric"] != "off":
    solver_type = CurrentSolver if physics["electric"] == "current" else ElectrostaticSolver
    solvers["electric"] = solver_type(mesh=mesh)
if physics["heat"]:
    solvers["heat"] = ThermalSolver(mesh=mesh)

# Dirichlet values in V or K. Flux and film inputs retain their SI units.
for key, solver in solvers.items():
    for face, bc in zip(("x_min", "x_max", "y_min", "y_max"), model["bc"][key], strict=True):
        if bc["type"] == "fixed":
            solver.set_dirichlet(boundary=face, value=bc["value"])
        elif bc["type"] == "flux":
            solver.set_neumann(boundary=face, flux=bc["value"])
        elif bc["type"] == "film":
            solver.set_robin(boundary=face, coefficient=bc["value"], ambient=bc["ambient"])
        elif bc["type"] != "free":
            raise ValueError(bc["type"])

if "electric" in solvers:
    bias = solvers["electric"].solve()
    print("Peak electric field (V/m)", np.linalg.norm(bias.electric_field, axis=1).max())
    if physics["electric"] == "current":
        print("Joule power (W/m)", bias.dissipated_power)
if "heat" in solvers:
    thermal = solvers["heat"]
    thermal.add_heat_source(power_density=np.array([m["q"] for m in regions])[mesh.labels])
    if physics["electric"] == "current" and model.get("coupling", {}).get("joule", True):
        thermal.add_joule_heating(current=bias)
    temperature = thermal.solve()
    print("Peak temperature (K)", temperature.values.max())
`;
}
