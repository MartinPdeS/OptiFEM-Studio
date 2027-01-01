"""Build bounded, data-only feature sequences in the isolated STEP worker."""

import json
import math
from pathlib import Path

PROFILES = json.loads(Path(__file__).with_name("features.json").read_text())
PLACEMENT = dict(x=0, y=0, z=0, count=1, pitch=0, orbit=0)


def build_step(recipe, destination):
    import gmsh

    if (
        not isinstance(recipe, dict)
        or set(recipe) != {"version", "features"}
        or type(recipe["version"]) is not int
        or recipe["version"] != 1
    ):
        raise ValueError("Choose a version 1 design.")
    features = recipe["features"]
    if not isinstance(features, list) or not 1 <= len(features) <= 24:
        raise ValueError("Use 1 to 24 features.")
    gmsh.initialize([], readConfigFiles=False)
    try:
        gmsh.option.setNumber("General.Terminal", 0)
        gmsh.model.add("Design")
        occ = gmsh.model.occ
        result = []
        copies = 0
        for index, feature in enumerate(features, 1):
            if not isinstance(feature, dict):
                raise ValueError("Expected a feature object.")
            f = feature.copy()
            kind = f.pop("profile", None)
            operation = f.pop("operation", None)
            if (
                not isinstance(kind, str)
                or kind not in PROFILES
                or operation not in ("part", "add", "cut", "intersect")
            ):
                raise ValueError(f"Feature {index} needs a supported profile and operation.")
            if not result and operation != "part":
                raise ValueError("Start with a new part.")
            defaults = PLACEMENT | PROFILES[kind]
            if f.keys() != defaults.keys():
                raise ValueError(f"Feature {index} has missing or unknown dimensions.")
            for key, value in f.items():
                minimum = (
                    -10000
                    if key in ("x", "y", "z", "pitch")
                    else 0
                    if key == "orbit" or (kind == "plate" and key == "radius")
                    else 0.001
                )
                if type(value) not in (int, float) or not minimum <= value <= 10000:
                    raise ValueError(f"Feature {index} has an invalid {key}.")
            count = f["count"]
            if type(count) is not int or not 1 <= count <= 32 or (count > 1 and bool(f["pitch"]) == bool(f["orbit"])):
                raise ValueError("Use 1–32 instances. For patterns choose either X pitch or orbit radius.")
            if count == 1 and (f["orbit"] or f["pitch"]):
                raise ValueError("A single instance needs zero pitch and orbit radius.")
            copies += count
            if copies > 64 or f.get("angle", 0) > 360:
                raise ValueError("Limit designs to 64 instances and angles to 360 degrees.")
            radius = f.get("radius")
            height = f.get("height")
            angle = math.radians(f.get("angle", 0))
            try:
                if kind == "plate":
                    w, d = f["width"], f["depth"]
                    if 2 * radius >= min(w, d):
                        raise ValueError("Corner radius must be less than half the shorter side.")
                    face = occ.addRectangle(-w / 2, -d / 2, 0, w, d, roundedRadius=radius)
                    shapes = occ.extrude([(2, face)], 0, 0, height)
                elif kind in ("polygon", "chamfer"):
                    if kind == "chamfer":
                        x, y = f["width"] / 2, f["depth"] / 2
                        offset = f["offset"]
                        if offset >= min(x, y):
                            raise ValueError("Chamfer offset must be less than half the shorter side.")
                        corners = [
                            (-x + offset, -y),
                            (x - offset, -y),
                            (x, -y + offset),
                            (x, y - offset),
                            (x - offset, y),
                            (-x + offset, y),
                            (-x, y - offset),
                            (-x, -y + offset),
                        ]
                    else:
                        n = f["sides"]
                        if type(n) is not int or not 3 <= n <= 32:
                            raise ValueError("Choose 3 to 32 polygon sides.")
                        corners = [
                            (radius * math.cos(math.tau * i / n), radius * math.sin(math.tau * i / n)) for i in range(n)
                        ]
                    vertices = [occ.addPoint(x, y, 0) for x, y in corners]
                    n = len(vertices)
                    edges = [occ.addLine(vertices[i - 1], vertices[i]) for i in range(n)]
                    face = occ.addPlaneSurface([occ.addCurveLoop(edges)])
                    shapes = occ.extrude([(2, face)], 0, 0, height)
                elif kind == "cylinder":
                    shapes = [(3, occ.addCylinder(0, 0, 0, 0, 0, height, radius))]
                elif kind == "loft":
                    wires = [
                        occ.addWire([occ.addCircle(0, 0, z, r)]) for z, r in [(0, radius), (height, f["topRadius"])]
                    ]
                    shapes = occ.addThruSections(wires, makeSolid=True)
                elif kind == "revolve":
                    face = occ.addRectangle(radius, 0, 0, f["width"], height)
                    occ.rotate([(2, face)], 0, 0, 0, 1, 0, 0, math.pi / 2)
                    shapes = occ.revolve([(2, face)], 0, 0, 0, 0, 0, 1, angle)
                else:
                    if f["bend"] <= radius:
                        raise ValueError("Bend radius must exceed the section radius.")
                    face = occ.addDisk(f["bend"], 0, 0, radius, radius)
                    occ.rotate([(2, face)], 0, 0, 0, 1, 0, 0, math.pi / 2)
                    wire = occ.addWire([occ.addCircle(0, 0, 0, f["bend"], angle2=angle)])
                    shapes = occ.addPipe([(2, face)], wire)
                base = [pair for pair in shapes if pair[0] == 3]
                if len(base) != 1:
                    raise ValueError("Profile did not produce one solid.")
                tools = []
                for i in range(count):
                    instance = base if i == count - 1 else occ.copy(base)
                    occ.translate(instance, f["orbit"] + i * f["pitch"], 0, 0)
                    if i and f["orbit"]:
                        occ.rotate(instance, 0, 0, 0, 0, 0, 1, math.tau * i / count)
                    occ.translate(instance, f["x"], f["y"], f["z"])
                    tools.extend(instance)
                if operation == "part":
                    result.extend(tools)
                else:
                    before = sum(occ.getMass(*pair) for pair in result)
                    combine = {"add": occ.fuse, "cut": occ.cut, "intersect": occ.intersect}[operation]
                    result, _ = combine(result, tools)
                    after = sum(occ.getMass(*pair) for pair in result)
                    if math.isclose(before, after, rel_tol=1e-12):
                        raise ValueError("Operation left the volume unchanged. Check placement.")
                if not result or len(result) > 64 or any(dim != 3 or occ.getMass(dim, tag) <= 0 for dim, tag in result):
                    raise ValueError("Expected 1 to 64 closed solids.")
            except ValueError as exc:
                raise ValueError(f"Feature {index} — {exc}") from exc
            except Exception as exc:
                raise ValueError(f"Cannot build feature {index}. Check profile and placement.") from exc
        # Discard construction faces and wires before exchanging the model.
        occ.synchronize()
        for dimension in (2, 1, 0):
            unused = [
                entity for entity in gmsh.model.getEntities(dimension) if not len(gmsh.model.getAdjacencies(*entity)[0])
            ]
            if unused:
                occ.remove(unused)
                occ.synchronize()
        gmsh.write(str(destination))
    finally:
        gmsh.finalize()
