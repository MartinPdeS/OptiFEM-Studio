.DEFAULT_GOAL := check
PYTHON ?= python3
INTERPRETER := $(shell $(PYTHON) -c 'import sys; print(sys.executable)')
PORT ?= 8050

.PHONY: ecosystem frontend-fast browser-studies benchmark-study help coverage clean readme-check editable frontend frontend-check test browser check quality docs screenshots previews catalog flagships build serve readme release-check tag release major minor patch

help:
	@echo "Feedback: dev dev-cache dev-{heat,motor,optics,rotor,waveguide,mixer,metamaterial} typecheck quick affected visual benchmark dashboard test-parallel browser-parallel"
	@echo "Development: ecosystem editable quality test coverage check docs build clean frontend-fast browser-studies benchmark-study benchmark-renderer"
	@echo "Maintenance: readme readme-check release-check"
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

ecosystem:
	$(PYTHON) tools/ecosystem.py $(if $(REPORT),--report "$(REPORT)")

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

tag release:
	@echo "Public Studio releases are disabled. See LICENSING.md." >&2
	@exit 1

major minor patch:
	@:

catalog:
	$(PYTHON) tools/check_catalog.py

.PHONY: benchmark-renderer
benchmark-renderer:
	cd frontend && node tests/lattice.mjs --benchmark
	$(PYTHON) tools/benchmark_wavefield.py

DEV_PORT ?= 5173
DEV_CASES := heat motor optics rotor waveguide mixer metamaterial
.PHONY: dev dev-cache $(addprefix dev-,$(DEV_CASES)) quick affected benchmark dashboard visual test-parallel browser-parallel typecheck
dev $(addprefix dev-,$(DEV_CASES)):
	$(PYTHON) tools/studio_dev.py --port $(DEV_PORT) $(if $(filter dev-%,$@),--case $(subst dev-,,$@))

dev-cache:
	$(PYTHON) tools/studio_dev.py --port $(DEV_PORT) --warm $(CASES)

typecheck:
	npm --prefix frontend run typecheck

quick affected benchmark dashboard:
	$(PYTHON) tools/feedback.py $@ $(if $(PLAN),--plan) $(FILES)

test-parallel browser-parallel:
	$(PYTHON) tools/feedback.py $(subst -parallel,,$@) $(ARGS)

visual: frontend-fast
	$(PYTHON) tools/visual.py $(CASES) $(if $(filter 1,$(UPDATE)),--update)
