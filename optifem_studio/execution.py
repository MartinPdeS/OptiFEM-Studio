"""Reproducible, resolved model → study → result contract for Studio clients."""

from dataclasses import dataclass, field
from types import MappingProxyType
from collections.abc import Mapping
import json
from pathlib import Path
from time import perf_counter

import OptiFEM

from ._version import __version__
from .builder import calculate
from .refinement import refine_study


CONTRACT = json.loads(Path(__file__).with_name("archive.json").read_text(encoding="utf-8"))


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
        if (self.operation == "inverse") != (model.kind == "specimen"):
            raise ValueError("Incompatible model and study")
        start = perf_counter()
        project = model.inputs()
        details = {}
        if self.operation == "inverse":
            from .inverse import inverse_report

            data = inverse_report(project={**project, **self.controls})
        elif self.operation == "refine":
            details = refine_study(project=project, quantity=self.quantity, tolerance=self.tolerance, progress=progress)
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

    @property
    def observables(self):
        """Numerical readings in model units without formatted display strings."""
        if self.source.kind == "specimen":
            if "density" in self.data:
                return {key: self.data[key] for key in ("initial", "final", "refined", "materialFraction")}
            return {key: self.data[key] for key in ("coefficient", "standardError", "holdoutRMSE")}
        return {k: v for k, v in self.data.get("observables", self.data.get("metrics", ())) if type(v) in (float, int)}

    def record(self):
        """Versioned run record. Large field arrays are referenced once."""
        return dict(
            schema="studio-run/1",
            kind=self.source.kind,
            study=self.study.definition(),
            inputs=self.source.inputs(),
            model=self.model,
            data=self.data,
            details=self.details,
            observables=self.observables,
            seconds=self.seconds,
            runtime=dict(engine=OptiFEM.__version__, studio=__version__),
        )

    @staticmethod
    def replay(record, **resources):
        """Recompute from a saved request, ignoring stored numerical outputs."""
        if (
            not isinstance(record, dict)
            or record.get("schema") != "studio-run/1"
            or not isinstance(record.get("study"), dict)
        ):
            raise ValueError("Expected a studio-run/1 record")
        study = Study(**record["study"])
        model = Model(project=record.get("inputs"), specimen=study.operation == "inverse")
        if record.get("kind") != model.kind:
            raise ValueError("Run model kind does not match the saved input")
        return study.run(model, **resources)

    def payload(self):
        """Keep older editor and streaming clients wire-compatible."""
        return dict(self.details, model=self.model, data=self.data) if self.study.operation == "refine" else self.data
