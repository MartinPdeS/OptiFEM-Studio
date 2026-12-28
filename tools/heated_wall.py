"""One-way shear and AC thermal loading of a clamped wall, in SI units."""

from pathlib import Path

import numpy as np
import OptiFEM as fem
from OptiFEM.field_loads import ac_conduction, thermal_stress, wall_load
from optifem_studio.automation import write_vtu

# Adjacent 1 mm × 100 µm × 200 µm domains, sharing the top fluid face.
fluid = fem.box_mesh(size=(1e-3, 1e-4, 2e-4), shape=(17, 7, 5))
wall = fem.FunctionSpace(points=fluid.points + [0, 1e-4, 0], cells=fluid.cells)

# Couette flow in water. The lower plate moves at 1 mm/s.
boundary = np.unique(fluid.boundary_facets)
velocity = np.zeros((len(boundary), 3))
velocity[:, 0] = 1e-3 * (1 - fluid.points[boundary, 1] / 1e-4)
flow = fem.laminar_flow(mesh=fluid, density=1000, viscosity=1e-3, boundary_velocity=velocity)
load = wall_load(mesh=fluid, flow=flow, face="y_max", viscosity=1e-3)

# A 10 V peak drive along the length and an isothermal upper surface.
ac = ac_conduction(
    mesh=wall,
    frequency=1e6,
    conductivity=10,
    permittivity=4 * 8.8541878128e-12,
    loss_tangent=0.02,
    terminals={"x_min": 10, "x_max": 0},
)
thermal = ac.heat(conductivity=2, temperatures={"y_max": 300})
solid = fem.ElasticSolid(space=wall, young=3e9, poisson=0.35, clamp="x_min")
motion = thermal_stress(
    solid=solid,
    thermal=thermal,
    reference=300,
    expansion=4e-5,
    wall=load,
    face="y_min",
)

print("Wall shear force (N)", load.force.sum(0)[0])
print("Active electrical power (W)", ac.complex_power.real)
print("Peak temperature (K)", thermal.temperature.max())
print("Peak von Mises stress (Pa)", motion.von_mises.max())
print("Peak displacement (nm)", np.linalg.norm(motion.displacement, axis=1).max() * 1e9)

# Studio VTU coordinates use µm.
write_vtu(
    dict(
        points=wall.points * 1e6,
        cells=wall.cells,
        fields=[
            dict(name="Temperature", unit="K", values=thermal.temperature),
            dict(name="Displacement", unit="nm", values=motion.displacement * 1e9),
            dict(name="Peak voltage", unit="V", values=abs(ac.potential)),
        ],
    ),
    Path("heated-wall.vtu"),
)
