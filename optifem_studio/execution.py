"""Reproducible, resolved model → study → result contract for Studio clients."""

from dataclasses import dataclass, field
from types import MappingProxyType
from collections.abc import Mapping
import json
from time import perf_counter

import OptiFEM

from .environment import runtime_manifest
from ._formats import CONTRACT, RUN
from .builder import calculate
from .refinement import refine_study


@dataclass(frozen=True, init=False)
class Model:
    """Immutable JSON snapshot. Coordinates and wavelength retain Studio units."""

    kind: str
    _snapshot: str

    def __init__(self, *, project, specimen=False):
        if not isinstance(project, dict):
            raise ValueError("Expected a Studio model")
        if specimen:
            if set(project) != {"kind"} or project.get("kind") not in ("thermal", "electric", "duct", "elastic"):
                raise ValueError("Choose a material specimen")
            kind = "specimen"
        else:
            dimension = project.get("format")
            if type(dimension) is not int or dimension not in CONTRACT["dimensions"].values():
                raise ValueError("Expected a section or volume model")
            kind = next(k for k, v in CONTRACT["dimensions"].items() if v == dimension)
        raw = json.dumps(project, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        if len(raw.encode()) > CONTRACT["modelBytes"]:
            raise ValueError("Model exceeds the Studio input limit")
        object.__setattr__(self, "kind", kind)
        object.__setattr__(self, "_snapshot", raw)

    def solve(self, *, output=None, resume=False, study=None, progress=None):
        """Use the same model for in-memory studies and resumable binary runs."""
        from .storage import run_to

        if output is not None and not hasattr(OptiFEM, "ResultStore"):
            raise RuntimeError("Binary runs require the matching OptiFEM checkout with ResultStore.")
        study = Study() if study is None else study
        if output is not None:
            return run_to(self, output, study=study, resume=resume, progress=progress)
        if resume:
            raise ValueError("Provide a binary checkpoint path to resume")
        return study.run(self, progress=progress)

    def physics_plan(self):
        """Inspect the execution order without meshing or running the native model."""
        from .field_system import compile_physics

        return compile_physics(self.inputs())

    def with_fields(self, *equations, refined=False, time=None, feedback=None):
        """Append a simultaneous stage without changing the original model.

        Refine only this stage when requested. A time dictionary (duration
        in seconds and steps) or steady feedback applies to the whole system.
        Later calls inherit these options unless explicitly replaced.
        """
        project = self.inputs()
        if self.kind == "specimen":
            raise ValueError("Field systems require a section or volume.")
        if "fieldSystem" in project:
            self.physics_plan()
        system = project.setdefault("fieldSystem", {"version": 1, "stages": []})
        if type(refined) is not bool:
            raise ValueError("Choose whether to refine this stage.")
        if refined:
            system.setdefault("refined", []).append(len(system["stages"]))
        system["stages"].append(list(equations))
        if time is not None:
            system["time"] = time
        if feedback is not None:
            system["feedback"] = feedback
        extended = Model(project=project)
        extended.physics_plan()
        return extended

    def inputs(self):
        """Return a fresh mutable copy for one execution."""
        return json.loads(self._snapshot)


@dataclass(frozen=True)
class Study:
    """A reusable operation independent of a particular model or run."""

    operation: str = "solve"
    quantity: str | None = None
    tolerance: float | None = None

    controls: Mapping = field(default_factory=dict)

    def __post_init__(self):
        if not isinstance(self.controls, Mapping) or (self.controls and self.operation != "inverse"):
            raise ValueError("Only inverse studies accept design controls.")
        keys = {"fill", "margin", "radius", "iterations", "target", "bias", "sharpness", "feedback", "partitions"}
        if self.controls and (
            set(self.controls) != {"csv"}
            and set(self.controls) - keys
            or any(type(v) not in (int, float, str) for v in self.controls.values())
        ):
            raise ValueError("Check design controls or supply measurements alone.")
        object.__setattr__(self, "controls", MappingProxyType(dict(self.controls)))
        if self.operation == "refine":
            if (
                not isinstance(self.quantity, str)
                or not self.quantity.strip()
                or type(self.tolerance) not in (int, float)
                or not 0 < self.tolerance <= 25
            ):
                raise ValueError("Refinement needs a monitor and a percentage tolerance in (0,25]")
        elif (
            self.operation not in ("solve", "mesh", "inverse")
            or self.quantity is not None
            or self.tolerance is not None
        ):
            raise ValueError("Invalid study operation or options")

    def definition(self):
        definition = dict(operation=self.operation, quantity=self.quantity, tolerance=self.tolerance)
        if self.controls:
            definition["controls"] = dict(self.controls)
        return definition

    def run(self, model: Model, *, progress=None, cache=None, branch=None, wavelength_sweep=False):
        """Run with process-local resources. Only the definition is serialized."""
        return self._run(model, progress=progress, cache=cache, branch=branch, wavelength_sweep=wavelength_sweep)

    def _run(self, model: Model, *, progress=None, cache=None, branch=None, wavelength_sweep=False, on_level=None, plan=None):
        """Allow the worker to stream completed levels without changing the public study API."""
        if (self.operation == "inverse") != (model.kind == "specimen"):
            raise ValueError("Incompatible model and study")
        start = perf_counter()
        project = model.inputs()
        # Browser workers and batch designs share one bounded solver cache per process.
        # Release incompatible operators before allocating the next mesh.
        if cache is not None and self.operation == "solve":
            physics = project.get("physics")
            if (
                project.get("format") != 3 or physics not in ("heat", "joule", "current", "static")
                or project.get("transient") or project.get("equations") or project.get("feedback") is not None
                or project.get("compute", "direct") not in ("cpu", "direct", "schwarz")
            ):
                cache.clear()
                cache = None
            elif physics == "heat":
                cache.pop("electricKey", None)
                cache.pop("unitBias", None)
            elif physics in ("current", "static"):
                cache.pop("key", None)
                cache.pop("heat", None)
        details = {}
        if self.operation == "inverse":
            from .inverse import inverse_report

            data = inverse_report(project={**project, **self.controls})
        elif self.operation == "refine":
            details = refine_study(
                project=project,
                quantity=self.quantity,
                tolerance=self.tolerance,
                levels=project.get("adaptiveLevels", 4),
                on_level=on_level, plan=plan,
                progress=progress,
            )
            project = details.pop("model")
            data = details.pop("data")
        else:
            data = calculate(
                project=project,
                solve=self.operation == "solve",
                progress=progress,
                cache=cache,
                branch=branch,
                wavelength_sweep=wavelength_sweep,
            )
        return Result(self, model, project, data, details, perf_counter() - start)


@dataclass(frozen=True)
class Result:
    """Original input and effective model stay separate after adaptation."""

    study: Study
    source: Model
    model: dict
    data: dict
    details: dict
    seconds: float
    runtime: dict = field(default_factory=runtime_manifest, init=False, repr=False)

    @property
    def observables(self):
        """Numerical readings in model units without formatted display strings."""
        if self.source.kind == "specimen":
            if "density" in self.data:
                return {key: self.data[key] for key in ("initial", "final", "refined", "materialFraction")}
            return {key: self.data[key] for key in ("coefficient", "standardError", "holdoutRMSE")}
        return {k: v for k, v in self.data.get("observables", self.data.get("metrics", ())) if type(v) in (float, int)}

    def verify(self, *, limits=None):
        """Check reported residuals, conservation in percent and adaptive convergence.

        Explicit missing evidence never passes. Boundary errors use their displayed unit.
        A successful report covers only the quantities listed.
        """
        values = {}
        defaults = {}
        for name, check in self.data.get("physicalChecks", {}).items():
            values[name] = check["value"]
            defaults[name] = check["limit"]
        for name, value in self.data.get("scaledResidual", {}).items():
            values[name + " residual"] = value
            defaults[name + " residual"] = 1e-6
        for key in ("currentImbalance", "heatImbalance", "chargeImbalance"):
            if key in self.data:
                values[key] = self.data[key]
                defaults[key] = 1.0
        for unit, value in self.data.get("boundaryError", {}).items():
            values["boundary " + unit] = value
            defaults["boundary " + unit] = 1e-8
        network = self.data.get("networkCheck")
        if network:
            for key in ("reciprocity", "defect" if network["lossless"] else "excess"):
                values[key] = network[key]
                defaults[key] = 1e-3
            if "reverseResidual" in network:
                values["reverseResidual"] = network["reverseResidual"]
                defaults["reverseResidual"] = 1e-6
        for key in ("Energy mismatch (%)", "Flux mismatch (%)"):
            reading = dict(self.data.get("metrics", ())).get(key)
            reading = self.observables.get(key, reading)
            if type(reading) in (float, int):
                values[key] = reading
                defaults[key] = 1.0
        residuals = self.data.get("diagnostics", {}).get("residuals", ())
        if len(residuals):
            values["relative residual"] = residuals[-1]
        for key, value in self.data.get("metrics", ()):
            if key == "Relative residual" and type(value) in (float, int):
                values["relative residual"] = value
        if "relative residual" in values:
            defaults["relative residual"] = 1e-6
        if "refinement" in self.data:
            values["unconverged"] = int(not self.data["refinement"].get("passed", False))
            defaults["unconverged"] = 0
        if self.data.get("linearSolve", {}).get("warnings"):
            values["solver warnings"] = len(self.data["linearSolve"]["warnings"])
            defaults["solver warnings"] = 0
        # A homogeneous box with full opposing electrodes has a linear
        # potential, exactly representable even on a coarse simplex mesh.
        project = self.model
        if (
            project.get("format") == 3 and project.get("physics") in ("current", "joule", "static")
            and project.get("items") == [] and project.get("voltage")
            and not any(project.get(key) for key in ("contacts", "equations", "transient", "ac", "topology"))
            and project.get("feedback") is None
        ):
            lengths = [x * 1e-6 for x in project["size"]]
            length = lengths["xyz".index(project["electrodes"])]
            field = project["voltage"] / length
            factor = lengths[0] * lengths[1] * lengths[2] * field**2
            if project["physics"] == "static":
                reference = 0.5 * 8.8541878128e-12 * project["bg"]["eps"] * factor
                quantity = "Stored energy (J)"
            else:
                reference = project["bg"]["sigma"] * factor
                quantity = "Joule power (W)"
            if quantity in self.observables and reference > 0:
                label = quantity + " relative error against uniform field"
                values[label] = abs(self.observables[quantity] / reference - 1)
                defaults[label] = 1e-6
        if limits is None and not defaults:
            return {"passed": False, "checks": {}, "reason": "No applicable numerical evidence"}
        report = OptiFEM.verify_checks(values=values, limits=defaults if limits is None else limits)
        report["meshChecked"] = "refinement" in self.data
        return report

    def export(self, path):
        """Write the accepted mesh and fields without duplicating them in JSON."""
        from .storage import save_result

        with OptiFEM.ResultStore(path, create=True) as store:
            save_result(self, store)

    def compare(self, reference, *, field, **options):
        """Compare a named scalar field against CSV rows in SI coordinates."""
        import numpy as np

        candidates = [row for row in self.data["fields"] if row["name"] == field]
        if len(candidates) != 1:
            raise ValueError("Choose one unambiguous scalar field")
        space = OptiFEM.FunctionSpace(points=np.asarray(self.data["points"]) * 1e-6, cells=self.data["cells"])
        return OptiFEM.compare(
            space=space,
            values=candidates[0]["values"],
            location="node" if self.source.kind == "volume" else "cell",
            reference=reference,
            **options,
        )

    def gradient(self, *, objective, steps, bounds=None):
        """Check named scalar readings against two perturbation sizes on fixed study inputs."""
        from .automation import grid

        parameters = {}
        for key in steps:
            current = self.source.inputs()
            for part in key.split("."):
                current = current[int(part)] if isinstance(current, list) else current[part]
            parameters[key] = current

        def evaluate(**inputs):
            project = grid(self.source, {key: [v] for key, v in inputs.items()})["cases"][0]["model"]
            readings = self.study.run(Model(project=project)).observables
            if objective not in readings:
                raise ValueError("Expected a numerical study observable")
            return {objective: readings[objective]}

        return OptiFEM.observable_sensitivity(evaluate=evaluate, parameters=parameters, steps=steps, bounds=bounds)

    def record(self):
        """Versioned run record. Large field arrays are referenced once."""
        return dict(
            schema=RUN,
            kind=self.source.kind,
            study=self.study.definition(),
            inputs=self.source.inputs(),
            model=self.model,
            data=self.data,
            details=self.details,
            observables=self.observables,
            seconds=self.seconds,
            runtime=self.runtime.copy(),
        )

    @staticmethod
    def replay(record, **resources):
        """Recompute from a saved request, ignoring stored numerical outputs."""
        if (
            not isinstance(record, dict)
            or record.get("schema") != RUN
            or not isinstance(record.get("study"), dict)
        ):
            raise ValueError(f"Expected a {RUN} record")
        study = Study(**record["study"])
        model = Model(project=record.get("inputs"), specimen=study.operation == "inverse")
        if record.get("kind") != model.kind:
            raise ValueError("Run model kind does not match the saved input")
        return study.run(model, **resources)

    def payload(self):
        """Return solver data, including the accepted mesh and convergence history for refinement."""
        return dict(self.details, model=self.model, data=self.data) if self.study.operation == "refine" else self.data
