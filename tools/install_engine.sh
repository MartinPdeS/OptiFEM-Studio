#!/usr/bin/env bash
# A different runner may still see a stale PyPI index after the first wheel appears.
set -euo pipefail
engine=$(python -c 'import tomllib; print(next(dep for dep in tomllib.load(open("pyproject.toml", "rb"))["project"]["dependencies"] if dep.startswith("OptiFEM>")))')
for attempt in {1..46}; do
    if python -m pip install --no-deps --only-binary=:all: --no-cache-dir "$engine"; then
        exit 0
    fi
    if (( attempt < 46 )); then
        echo "Waiting for $engine on $(python --version) (attempt $attempt of 46)"
        sleep 60
    fi
done
echo "::error::Failed to install a compatible binary for $engine on $(python --version)"
exit 1
