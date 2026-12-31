"""Generate the two finest fitted meshes from the distributed fine envelopes.

Run from the checkout with OptiFEM Studio installed. OptiFEM splits shared
edges conformingly. Preserve the existing faceted boundary and inherit load
patches by parent facet, without reclassifying the new face centroids.
"""
from pathlib import Path

import numpy as np

from optifem_studio.mesh import HARDWARE, HardwareSpace

assets = Path(__file__).resolve().parents[1] / "optifem_studio" / "assets"
for name, spec in HARDWARE.items():
    with np.load(assets / f"{name}-13.npz") as original:
        # The parametric CAD family has its own local sizing and patch transfer.
        if any(key.startswith("patch_") for key in original.files):
            continue
        mesh = HardwareSpace(design=name, stretch=np.ones(3), **original)
        tags = {key: original[key] for key in ("heated", "regions") if key in original}
    patches = {}
    for face in spec["faces"]:
        mask = np.zeros(len(mesh.boundary_facets), dtype=bool)
        mask[mesh.face_indices(name=face)] = True
        patches[f"patch_{face}"] = mask
    for level in (17, 22):
        fine = mesh.refine(marked=np.ones(len(mesh.cells), dtype=bool))
        if not np.all(fine.cell_quality > 0) or not np.isclose(fine.measures.sum(), mesh.measures.sum(), atol=0):
            raise ValueError(f"{name}: invalid child mesh")
        if np.any(fine.parent_facets < 0):
            raise ValueError(f"{name}: missing boundary ancestry")
        tags = {key: values[fine.parent_cells] for key, values in tags.items()}
        patches = {key: values[fine.parent_facets] for key, values in patches.items()}
        np.savez_compressed(assets / f"{name}-{level}.npz", points=fine.points, cells=fine.cells.astype("int32"),
                            **tags, **patches)
        print(name, level, len(fine.cells), flush=True)
        mesh = fine
