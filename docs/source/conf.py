"""Build the Studio guide using the shared scientific documentation theme."""

from pathlib import Path
import tomllib
from martinpdes_docs import configure

source = Path(__file__).resolve().parent
metadata = tomllib.loads((source.parents[1] / "pyproject.toml").read_text())["project"]
globals().update(
    configure(
        project="OptiFEM Studio",
        package="optifem_studio",
        version=metadata["version"],
        repository="MartinPdeS/OptiFEM-Studio",
        docs_root=source,
        profile="tutorial-first",
        include_gallery=False,
        logo="../images/logo-light.svg",
        logo_text="Studio",
        logo_alt_text="OptiFEM",
        favicon="_static/mesh.svg",
        projects={"OptiFEM": "https://martinpdes.github.io/OptiFEM/"},
        homepage={
            "eyebrow": "Finite element simulation",
            "description": "Build a 2D cross section or 3D volume, inspect the mesh and compare fields in your browser.",
            "links": {"First study": "getting_started", "Explore examples": "examples"},
            "install": "python -m pip install OptiFEM-Studio",
            "image": "_static/jet-turbine.gif",
            "image_alt": "Orange inlet flow passes through stationary vanes toward a spinning turbine rotor with cyan exhaust traces.",
        },
        html_css_files=["paths.css"],
        html_theme_options={"check_switcher": False, "logo": {"image_dark": "../images/logo-dark.svg"}},
    )
)
html_static_path = [*globals()["html_static_path"], "../images"]
