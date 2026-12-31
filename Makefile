.DEFAULT_GOAL := check
PYTHON ?= python3
INTERPRETER := $(shell $(PYTHON) -c 'import sys; print(sys.executable)')
RELEASE_KIND := $(filter major minor patch,$(MAKECMDGOALS))
PORT ?= 8050

.PHONY: frontend-fast browser-studies benchmark-study help coverage clean readme-check editable frontend frontend-check test browser check quality docs screenshots previews catalog flagships build serve readme release-check tag release major minor patch

help:
	@echo "Development: editable quality test coverage check docs build clean frontend-fast browser-studies benchmark-study"
	@echo "Maintenance: readme readme-check release-check tag release"
	@echo "Studio: frontend frontend-check browser serve screenshots previews catalog flagships"

coverage:
	$(PYTHON) -m pytest tests frontend/tests/test_catalog.py --cov=optifem_studio --cov-report=term-missing --cov-report=xml:coverage.xml

clean:
	$(RM) -r build dist htmlcov .pytest_cache .ruff_cache .coverage coverage.xml

editable:
	$(PYTHON) -m pip install --group dev -e ".[testing,documentation,previews]"
	npm ci --prefix frontend

frontend:
	$(PYTHON) tools/compile_examples.py
	npm --prefix frontend test
	cd frontend && node build.mjs

# Quick rebuild for UI iterations. Use frontend for checked, packaged assets.
frontend-fast:
	cd frontend && node build.mjs

browser-studies: frontend-fast
	$(PYTHON) tests/browser_smoke.py -k 'test_study_ or test_small_study_variations' --tb=short

frontend-check:
	@set -eu; output=$$(mktemp -d); trap 'rm -rf "$$output"' EXIT; \
	STUDIO_OUT="$$output" $(MAKE) frontend; \
	for asset in "$$output"/*; do cmp "$$asset" "optifem_studio/assets/$${asset##*/}" || { echo "Run make frontend to refresh the bundle"; exit 1; }; done

test:
	$(PYTHON) -m pytest tests frontend/tests/test_catalog.py

browser:
	$(PYTHON) tests/browser_smoke.py

benchmark-study:
	$(PYTHON) tools/benchmark_study.py

check: frontend-check quality test release-check
	$(PYTHON) tools/check_examples.py

quality: readme-check
	$(PYTHON) tools/compile_examples.py --check
	$(PYTHON) -m ruff check optifem_studio tests tools frontend/tests/test_catalog.py
	$(PYTHON) -m ruff format --check optifem_studio/builder.py optifem_studio/volume.py optifem_studio/refinement.py optifem_studio/limits.py tools/mesh_benchmark.py

readme-check:
	$(PYTHON) -m martinpdes_maintenance.cli readme --check

docs:
	$(PYTHON) -m sphinx -W --keep-going -b html docs/source build/docs

serve:
	$(PYTHON) -m optifem_studio --port $(PORT)

screenshots:
	$(PYTHON) tools/screenshots.py --port $(PORT)

flagships:
	$(PYTHON) tools/check_flagships.py --refine

previews:
	$(PYTHON) tools/compile_examples.py --previews
	$(MAKE) frontend-fast
	$(PYTHON) tools/render_gallery.py $(if $(CHANGED),--changed) $(if $(EXAMPLE),--example "$(EXAMPLE)") $(if $(STUDY),--study "$(STUDY)")
	$(MAKE) catalog
	$(MAKE) frontend

build: frontend
	$(PYTHON) -m build
	$(PYTHON) -m twine check --strict dist/*

readme:
	$(PYTHON) -m martinpdes_maintenance.cli readme

release-check:
	$(PYTHON) -m martinpdes_maintenance.cli check $(if $(VERSION),--version $(VERSION),)

tag:
	$(PYTHON) -m martinpdes_maintenance.cli tag "$(VERSION)"

release:
	@test "$(words $(RELEASE_KIND))" -eq 1 || { echo "usage: make release [patch|minor|major]" >&2; exit 2; }
	@set -eu; release_tag="$$($(PYTHON) -m martinpdes_maintenance.cli next $(RELEASE_KIND))"; \
	$(PYTHON) -m martinpdes_maintenance.cli tag "$$release_tag"; \
	git push origin HEAD "refs/tags/$$release_tag"

major minor patch:
	@:

catalog:
	$(PYTHON) tools/check_catalog.py
