#!/usr/bin/env bash
set -euo pipefail

engine=$(python -c 'import tomllib; print(next(dep for dep in tomllib.load(open("pyproject.toml", "rb"))["project"]["dependencies"] if dep.startswith("OptiFEM>")))')
[[ "$engine" =~ ^OptiFEM\>=([0-9]+\.[0-9]+\.[0-9]+)(,|$) ]] || { echo "Invalid engine minimum: $engine"; exit 1; }
minimum=${BASH_REMATCH[1]}

# Branch builds can exercise a paired engine tag before PyPI finishes publishing.
if [[ "${GITHUB_REF:-}" != refs/tags/v* && "${GITHUB_ACTIONS:-}" == true ]]; then
    if [[ -n "${ENGINE_COMMIT:-}" ]]; then
        [[ "$ENGINE_COMMIT" =~ ^[0-9a-f]{40}$ ]] || { echo "Use a full lowercase commit SHA"; exit 1; }
    elif python -m pip install --no-deps --only-binary=:all: "OptiFEM==$minimum"; then
        exit 0
    fi
    python -m pip wheel --no-deps --wheel-dir "$RUNNER_TEMP/engine" \
        "git+https://github.com/MartinPdeS/OptiFEM.git@${ENGINE_COMMIT:-v$minimum}"
    python -m pip install --no-deps --no-index --find-links "$RUNNER_TEMP/engine" "$engine"
    exit 0
fi

# Release jobs require an actual published wheel for the declared minimum.
for attempt in {1..46}; do
    if python -m pip install --no-deps --only-binary=:all: --no-cache-dir "OptiFEM==$minimum"; then
        exit 0
    fi
    if (( attempt < 46 )); then sleep 60; fi
done
echo "::error::Failed to install OptiFEM==$minimum on $(python --version)"
exit 1
