"""Process newline-framed Studio jobs in an isolated cancellable worker."""

from collections import OrderedDict
import json
import sys
from time import perf_counter
from importlib.util import find_spec
from OptiFEM import ModeTracker, ModeSweepError
from optifem_studio.limits import SWEEP_MAX
from optifem_studio.execution import Model, Study
from optifem_studio.diagnostics import solver_failure
from optifem_studio.verification_plan import VerificationPlan


def emit(*, stage):
    """Report a stage before its numerical work begins."""
    print(json.dumps({"stage": stage}), flush=True)


def checkpoint(data):
    """Stream a completed measurement before the job finishes."""
    print(json.dumps({"sample": data}, allow_nan=False, separators=(",", ":")), flush=True)


def execute(*, request, cache, saved=None):
    """Emit one terminal result or error after any progress messages."""
    try:
        # Do not keep a sparse factorization resident alongside an
        # unrelated high-memory study on the same worker.
        model = request["project"]
        if request["action"] != "mesh" and (
            request["action"] != "solve" or not isinstance(model, dict) or model.get("format") != 3
            or model.get("physics") not in ("heat", "joule", "current", "static") or model.get("transient") or model.get("equations")
            or model.get("feedback") is not None or model.get("compute", "direct") not in ("cpu", "direct", "schwarz")
        ):
            cache.clear()
        elif request["action"] == "solve":
            if model["physics"] == "heat":
                cache.pop("electricKey", None)
                cache.pop("unitBias", None)
            elif model["physics"] in ("current", "static"):
                cache.pop("key", None)
                cache.pop("heat", None)
        if request["action"] == "flagship":
            from .flagships import export_study, run_flagship

            result=measured=run_flagship(project=model,progress=emit,sample=checkpoint)
            result["files"]=export_study(report=result)
        elif request["action"] == "track":
            models = request["project"]
            if not isinstance(models, list) or not 2 <= len(models) <= SWEEP_MAX:
                raise ValueError(f"Choose 2–{SWEEP_MAX} optical samples.")
            branch = ModeTracker(minimum_overlap=0.6)
            previous = None
            for index, model in enumerate(models):
                if not isinstance(model, dict) or model.get("format") != 2 or model.get("equations") or not model["physics"]["optical"]:
                    raise ValueError("Tracking requires a 2D optical study.")
                emit(stage=f"Tracking modes · {index + 1}/{len(models)}")
                fixed = dict(model, study={**model["study"], "wavelength": None})
                try:
                    sample = Study().run(Model(project=model), progress=emit, branch=branch, wavelength_sweep=fixed == previous).data
                except ModeSweepError as error:
                    raise RuntimeError(f"Sample {index + 1} of {len(models)} failed. {index} completed. {error}") from error
                previous = fixed
                checkpoint(sample)
                del sample
            result = measured = {"count": len(models)}
        elif request["action"] == "refine":
            options = request["project"]
            plan = VerificationPlan(saved=saved, uniform=options.get("uniform") is True) if options.get("automatic") is True else None
            refined = Study("refine", options["quantity"], options["tolerance"])._run(
                Model(project=options["model"]), progress=emit,
                on_level=checkpoint if options.get("streamLevels") is True else None, plan=plan,
            )
            result = refined.payload()
            if plan is not None:
                result["frames"] = plan.frames[:-1]
            result["data"]["verification"] = refined.verify()
            result["data"]["runtime"] = refined.runtime
            measured = result["data"]
        elif request["action"] in ("mesh", "solve"):
            run = Study(request["action"]).run(Model(project=model), progress=emit, cache=cache)
            result = run.data
            if saved is not None and request["action"] == "solve" and "refinement" not in result:
                VerificationPlan(saved=saved).remember(model, result)
            measured = result
        else:
            raise ValueError("Unknown study operation.")
        if find_spec("resource") is not None:
            import resource

            peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
            measured["peakBytes"] = peak if sys.platform == "darwin" else peak * 1024
        if request.get("delivery") and request["action"] == "solve":
            from .delivery import project_result, write_frame

            started = perf_counter()
            mode = request["delivery"]
            projection = project_result(run, mode, request.get("fields"))
            profile = dict(mode=mode, executionMs=1000 * run.seconds,
                           reductionMs=1000 * (perf_counter() - started),
                           elements=len(result["cells"]), workerPeak=measured.get("peakBytes"),
                           reused=bool(result.get("reusedThermalSystem") or result.get("reusedElectricField")))
            write_frame(sys.stdout.buffer, projection, profile, request.get("previousMesh"), compact=request.get("stream") is True)
            return
        print(
            json.dumps({"result": result}, allow_nan=False, separators=(",", ":")),
            flush=True,
        )
    except (
        ValueError,
        TypeError,
        KeyError,
        IndexError,
        RuntimeError,
        ArithmeticError,
        RecursionError,
    ) as error:
        cache.clear()
        response = solver_failure(error=error)
        print(json.dumps(response), flush=True)


if __name__ == "__main__":
    cache = {}
    saved = OrderedDict()
    for line in sys.stdin.buffer:
        execute(request=json.loads(line), cache=cache, saved=saved)
        del line
