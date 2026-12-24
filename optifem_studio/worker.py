"""Run one cancellable Studio job using a JSON message stream."""

import json
import sys
from importlib.util import find_spec
from optifem_studio.builder import calculate
from optifem_studio.refinement import refine_study


def emit(*, stage):
    """Report a stage before its numerical work begins."""
    print(json.dumps({"stage": stage}), flush=True)


if __name__ == "__main__":
    try:
        request = json.load(sys.stdin.buffer)
        if request["action"] == "track":
            models = request["project"]
            if not isinstance(models, list) or not 2 <= len(models) <= 41:
                raise ValueError("Choose 2–41 optical samples.")
            branch = []
            for index, model in enumerate(models):
                if not isinstance(model, dict) or model.get("format") != 2 or model.get("equations") or not model["physics"]["optical"]:
                    raise ValueError("Tracking requires a 2D optical study.")
                emit(stage=f"Tracking modes · {index + 1}/{len(models)}")
                sample = calculate(project=model, solve=True, progress=emit, branch=branch)
                print(json.dumps({"sample": sample}, allow_nan=False, separators=(",", ":")), flush=True)
                del sample
            result = measured = {"count": len(models)}
        elif request["action"] == "refine":
            options = request["project"]
            result = refine_study(project=options["model"], quantity=options["quantity"], tolerance=options["tolerance"], progress=emit)
            measured = result["data"]
        elif request["action"] in ("mesh", "solve"):
            result = calculate(project=request["project"], solve=request["action"] == "solve", progress=emit)
            measured = result
        else:
            raise ValueError("Unknown study operation.")
        if find_spec("resource") is not None:
            import resource

            peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
            measured["peakBytes"] = peak if sys.platform == "darwin" else peak * 1024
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
        print(json.dumps({"error": str(error)}), flush=True)
