.DEFAULT_GOAL := check
PYTHON ?= python3
INTERPRETER := $(shell $(PYTHON) -c 'import sys; print(sys.executable)')
RELEASE_KIND := $(filter major minor patch,$(MAKECMDGOALS))
PORT ?= 8050

.PHONY: editable frontend test browser check quality docs screenshots previews build serve readme release-check tag release major minor patch

editable:
	$(PYTHON) -m pip install --group dev -e ".[testing,documentation,previews]"
	npm ci --prefix frontend

frontend:
	npm --prefix frontend test
	npm --prefix frontend run build

test:
	$(PYTHON) -m pytest

browser:
	$(PYTHON) tests/browser_smoke.py

check: frontend quality test release-check
	$(PYTHON) tools/check_examples.py

quality:
	$(PYTHON) -m martinpdes_maintenance.cli readme --check

docs:
	$(PYTHON) -m sphinx -W --keep-going -b html docs/source build/docs

serve:
	$(PYTHON) -m optifem_studio --port $(PORT)

screenshots:
	$(PYTHON) tools/screenshots.py --port $(PORT)

previews:
	cd frontend && $(INTERPRETER) previews.py

build: frontend
	$(PYTHON) -m build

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
