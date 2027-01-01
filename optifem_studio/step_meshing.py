"""STEP geometry budgets, pair diagnostics and bounded mesh settings."""

from ._inputs import _number


def minimum_spacing(model):
    """Lower bound in metres from the volume, surface and edge budgets."""
    volume = sum(p["volume_m3"] for p in model.after)
    area = sum(f["area_m2"] for p in model.after for f in p["faces"])
    length = sum(sum(p["edge_lengths_m"]) for p in model.after)
    return max((volume / 15000) ** (1 / 3), (area / 50000) ** 0.5, length / 100000)


def preflight(model):
    """Report one-based part pairs in micrometres before assigning any bonds."""
    scale = model.cad.unit * 1e6
    floor = minimum_spacing(model) * 1e6
    report = dict(minSpacing=floor, contacts=[], gaps=[], touching=[])
    edges = [(length, i) for i, part in enumerate(model.after, 1) for length in part["edge_lengths_m"] if length > 0]
    if edges:
        length, solid = min(edges)
        report.update(shortestEdge=length * 1e6, edgeSolid=solid)
    if len(model.tags) == 1:
        return report
    groups = [[tag] for tag in model.tags]
    # Restrict proximity queries to the neighbourhood of the default mesh.
    cutoff = sum(part["volume_m3"] for part in model.after) ** (1 / 3) / 6 / model.cad.unit
    report["cutoff"] = cutoff * scale
    try:
        nearby = model.cad.clearances(regions=dict(enumerate(groups, 1)), cutoff=cutoff)
        if not any(item["distance"] <= 1e-7 for item in nearby):
            contacts = []
        else:
            contacts = model.cad.contact_areas(groups=groups)
        report["contacts"] = [[i + 1, j + 1, area * scale**2] for i, j, area in contacts]
        known = {(i, j) for i, j, _ in report["contacts"]}
        for item in nearby:
            i, j = item["regions"]
            if (i, j) in known:
                continue
            if item["distance"] > 0:
                report["gaps"].append([i, j, item["distance"] * scale])
            else:
                report["touching"].append([i, j])
    except Exception:
        # A failed optional OCC query must not discard the original solid list.
        report["warning"] = "Could not classify all STEP pairs. Verify interfaces manually."
    return report


def _fit_controls(options, spacing_m):
    """Translate the optional STEP study controls into bounded engine arguments."""
    if options is None:
        return {}, 1
    if not isinstance(options, dict) or set(options) - {"gap", "optimize"} != {
        "profile",
        "rim",
        "trim",
        "passes",
        "verification",
        "witness",
    }:
        raise ValueError("Check STEP sizing and verification options.")
    limits = {"gap": (0, 6), "optimize": (0, 5), "profile": (0, 12), "rim": (0, 100), "trim": (0, 24), "passes": (1, 3)}
    for name, (low, high) in limits.items():
        value = options.get(name, 0)
        if type(value) is not int or not low <= value <= high:
            raise ValueError(f"Use an integer from {low} to {high} for {name}.")
    mode = options["verification"]
    if mode not in ("sampled", "intersections", "strict"):
        raise ValueError("Choose sampled, intersections or strict verification.")
    witness = _number(value=options["witness"], low=0, high=1e10) * 1e-9
    args = {}
    if mode == "strict":
        if not 0 < witness < spacing_m / 4:
            raise ValueError(f"Set a justified positive CAD error allowance below {spacing_m * 2.5e8:.6g} nm.")
        args.update(strict=True, witness_error_m=witness)
    elif mode == "intersections":
        args.update(intersections=True)
    for key, name in (("profile", "profile_intervals"), ("rim", "rim_ratio"), ("trim", "trim_intervals")):
        if options[key]:
            args[name] = options[key]
    if options.get("gap"):
        args.update(gap_intervals=options["gap"], local_gaps=True)
    if options.get("optimize"):
        args["optimize_passes"] = options["optimize"]
    return args, options["passes"]


def _mesh_request(model, settings):
    """Validate identities and sizing before the native generation stage."""
    if not isinstance(settings, dict) or set(settings) - {"fit"} != {"spacing", "curvature", "tolerance", "bonds"}:
        raise ValueError("Check STEP mesh settings.")
    if not 1 <= len(model.tags) <= 24:
        raise ValueError("Mesh between 1 and 24 STEP solids at a time.")
    h = _number(value=settings["spacing"], low=1e-6, high=1e8)
    tolerance = _number(value=settings["tolerance"], low=0.001, high=25)
    curvature = settings["curvature"]
    if type(curvature) is not int or not 8 <= curvature <= 96:
        raise ValueError("Use 8–96 segments per circle.")
    names = [f"Solid {i}" for i in range(1, len(model.tags) + 1)]
    pairs = settings["bonds"]
    if not isinstance(pairs, list) or len(pairs) > 276:
        raise ValueError("List the intended bonded faces as pairs of solids.")
    bonds = set()
    for pair in pairs:
        if (
            not isinstance(pair, list)
            or len(pair) != 2
            or any(type(i) is not int or not 1 <= i <= len(names) for i in pair)
            or pair[0] == pair[1]
        ):
            raise ValueError("Each bond needs two different solid numbers from the report.")
        bond = tuple(sorted(names[i - 1] for i in pair))
        if bond in bonds:
            raise ValueError("List each bond only once.")
        bonds.add(bond)
    # Gmsh's final count is only available after generation. Guard pathological
    # spacing before native allocation, even for long, narrow or hollow solids.
    spacing_m = h * 1e-6
    floor = minimum_spacing(model)
    if spacing_m < floor:
        raise ValueError(f"Spacing is too fine for this assembly. Try at least {floor * 1.01e6:.5g} µm.")
    if "fit" in settings and not isinstance(settings["fit"], dict):
        raise ValueError("Check STEP fit options.")
    controls, passes = _fit_controls(settings.get("fit"), spacing_m)
    tags = dict(zip(names, model.tags, strict=True))
    intervals = controls.get("gap_intervals")
    if intervals:
        cutoff = spacing_m * intervals / model.cad.unit
        for pair in model.cad.clearances(regions={n: [tag] for n, tag in tags.items()}, cutoff=cutoff):
            if 0 < pair["distance"] < cutoff / 32:
                raise ValueError("Gap target below 1/32 of global spacing. Reduce gap intervals or disable gap sizing.")
    args = dict(
        contacts=sorted(bonds),
        curvature=curvature,
        volume_rtol=tolerance / 100,
        face_rtol=tolerance / 100,
        max_deviation=spacing_m / 4,
        max_cells=75000,
        **controls,
    )
    return tags, args, passes
