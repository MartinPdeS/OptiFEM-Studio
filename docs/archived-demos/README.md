# Archived Studio demos

The specialized gallery, guided lessons and their original instructions
are retained for development. The public guide builds from `docs/source`.
The original figure paths in these notes are relative to that directory.

The normal Studio build disables the demo entry points. To exercise the
original screens, run `make browser`. The `demo_assets` fixture builds the
frontend with `--demo-tests` in a temporary directory and serves it to
isolated Playwright contexts. It leaves the installed assets unchanged.

Saved preset studies remain under their existing browser storage keys.
Public Studio displays studies created from 2D and 3D editor models.
