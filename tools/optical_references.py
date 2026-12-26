"""Cross-package optical comparisons. Run from the Studio checkout."""

from importlib.metadata import version
import json
import platform

import numpy as np
from PyMieSim import Measure, PlaneWave, PolarizationState, Simulation, Sphere, ureg as units
from SuPyMode import Boundaries, CrossSection, ModeSolver, ureg
from SuPyMode.cross_section import GenericFiber
from SuPyMode.grid import FiniteDifference
import OptiFEM as fem

print(
    json.dumps(
        {
            "python": platform.python_version(),
            "engine_source": fem.__version__,
            **{p: version(p) for p in ("OptiFEM", "PyMieSim", "SuPyMode", "numpy")},
        }
    )
)
wavelength = 1550e-9
bounds = ureg.Quantity([-16, 16], "micrometer")
for index in (1.45, 1.47):
    for resolution in (61, 121):
        # Restart at each scale. A coarse taper sweep can lose the guided branch.
        for ratio in np.linspace(1, 0.8, 5):
            fiber = GenericFiber(position=(0.0, 0.0))
            fiber.create_and_add_new_structure(name="core", radius=4.5e-6 * ratio, refractive_index=index)
            modes = ModeSolver(
                cross_section=CrossSection(
                    fibers=[fiber], background_index=1.444, x_bounds=bounds * ratio, y_bounds=bounds * ratio
                ),
                wavelength=wavelength * ureg.meter,
                boundaries=[Boundaries()],
                grid=FiniteDifference(resolution=resolution),
                n_modes=1,
                n_extra_candidates=6,
                auto_label=False,
                slice_algorithm="linear",
                n_slices=2,
                inverse_taper_ratio_end=0.999,
            ).solve()
            parameters = modes.model_parameters
            ref = modes[0].index.data[0]
            if not 1.444 < ref < index:
                raise ValueError(f"Unexpected reference mode at scale {ratio}: {ref}")
            size = np.array(
                [(np.ptp(axis) + 2 * abs(axis[1] - axis[0])) for axis in (parameters.x_vector, parameters.y_vector)]
            )
            section = fem.rectangle_mesh(size=tuple(size), shape=(resolution + 1,) * 2)
            centers = section.points[section.cells].mean(axis=1)
            core = np.linalg.norm(centers - size / 2, axis=1) < 4.5e-6 * ratio
            value = fem.solve_modes(
                space=section, wavelength=wavelength, refractive_index=np.where(core, index, 1.444)
            )[0][0]
            print(
                json.dumps(
                    dict(index=index, resolution=resolution, ratio=float(ratio), fem=float(value), supymode=float(ref)),
                    allow_nan=False,
                )
            )

wavelength = 1e-6
source = PlaneWave(
    wavelength=wavelength * units.meter,
    polarization=PolarizationState(angle=0 * units.degree),
    amplitude=1 * units.volt / units.meter,
)
for radius_nm, index in [(120, 1.2), (200, 1.5 + 0.05j), (300, 1.2 + 0.01j)]:
    radius = radius_nm * 1e-9
    mie = Simulation(scatterer=Sphere(diameter=2 * radius * units.meter, material=index, medium=1.0), source=source)
    reference = np.pi * radius**2 * np.array([float(mie.run(m).magnitude) for m in (Measure.QSCA, Measure.QABS)])
    for divisions, spacing_nm in ((3, 240), (4, 200)):
        sample = fem.Sample(size=[2.16e-6] * 3, origin=[-1.08e-6] * 3)
        sample.add_box(name="inner", origin=[-0.6e-6] * 3, size=[1.2e-6] * 3)
        sample.add_sphere(name="particle", center=[0] * 3, radius=radius)
        sample.refine_region(name="particle", resolution=radius / divisions)
        mesh = sample.mesh(resolution=spacing_nm * 1e-9)
        result = fem.solve_scattering_3d(
            mesh=mesh,
            wavelength=wavelength,
            permittivity=np.where(mesh.cell_labels == 2, index**2, 1),
            pml_depth=0.48e-6,
            workers=4,
            solver="fgmres",
            rtol=1e-6,
            max_iterations=6000,
        )
        print(
            json.dumps(
                dict(
                    radius_nm=radius_nm,
                    index=str(index),
                    divisions=divisions,
                    spacing_nm=spacing_nm,
                    cells=len(mesh.cells),
                    residual=result.residual,
                    fem_m2=[result.scattering, result.absorption],
                    mie_m2=reference.tolist(),
                ),
                allow_nan=False,
            ),
            flush=True,
        )
