"""Portable Studio material records. All values use SI except spectral wavelengths in nm."""

from copy import deepcopy
from importlib.resources import files
import json
from math import isfinite, sqrt, ulp
from pathlib import Path
from urllib.parse import urlsplit

import numpy as np
import OptiFEM

_DATA = json.loads(files(__package__).joinpath("materials.json").read_text(encoding="utf-8"))
_PROPERTIES = set("n k rho cp capacity sigma alpha eps expansion young poisson c11 c12 c44".split())


def _finite(value):
    return type(value) in (float, int) and abs(value) < 1e100 and isfinite(value)


def _spectrum(table):
    if (
        not isinstance(table, dict)
        or set(table) != {"rows", "source"}
        or not isinstance(table["source"], str)
        or not 1 <= len(table["source"]) <= 240
    ):
        raise ValueError("Provide a spectrum source and rows.")
    rows = table["rows"]
    if not isinstance(rows, list) or not 2 <= len(rows) <= 256:
        raise ValueError("Provide 2–256 spectral samples.")
    last = 0
    for row in rows:
        if (
            not isinstance(row, list)
            or len(row) != 3
            or not all(map(_finite, row))
            or not (row[0] > last and 0.0001 <= row[1] <= 100 and 0 <= row[2] <= 100)
        ):
            raise ValueError("Expected increasing wavelengths in nm, positive n and passive extinction.")
        last = row[0]
    return table


def pyoptik_spectrum(model, wavelengths_nm, *, source):
    """Sample a local PyOptik model into a portable Studio spectrum with strict bounds."""
    nm = np.asarray(wavelengths_nm, dtype=float)
    if nm.ndim != 1 or not 2 <= len(nm) <= 256:
        raise ValueError("Provide 2–256 wavelengths.")
    material = OptiFEM.Material(index=model)
    rows = []
    for wavelength in nm:
        index = material(wavelength=wavelength * 1e-9)
        rows.append([float(wavelength), index.real, index.imag])
    return _spectrum(dict(source=source, rows=rows))


def at_temperature(record, kelvin):
    """Evaluate the specified thermal tables only, leaving other properties nominal."""
    item = deepcopy(record)
    if not _finite(kelvin) or kelvin <= 0:
        raise ValueError("Expected a positive temperature in K.")
    tables = item.get("tables", {})
    if not isinstance(tables, dict) or tables.keys() - {"k", "cp", "rho", "sigma", "eps", "young", "expansion"}:
        raise ValueError("Unsupported temperature table.")
    for key, rows in tables.items():
        if not isinstance(rows, list) or not 2 <= len(rows) <= 1024:
            raise ValueError("Provide 2–1024 temperature samples.")
        last = 0
        for row in rows:
            if (
                not isinstance(row, list)
                or len(row) != 2
                or not all(map(_finite, row))
                or row[0] <= last
                or (key != "expansion" and row[1] <= 0)
            ):
                raise ValueError("Invalid temperature samples.")
            last = row[0]
        if not rows[0][0] <= kelvin <= last:
            raise ValueError(f"{key} requires {rows[0][0]}–{last} K.")
        item[key] = float(np.interp(kelvin, *zip(*rows, strict=True)))
    if "rho" in item and "cp" in item:
        item["capacity"] = item["rho"] * item["cp"]
    item["temperature"] = kelvin
    return item


def catalog(path=None):
    """Return independent records, optionally extended with a trusted institution's JSON array."""
    items = deepcopy(_DATA["catalog"])
    if path is None:
        return items
    with Path(path).open("rb") as stream:
        raw = stream.read(8 * 1024**2 + 1)
    if len(raw) > 8 * 1024**2:
        raise ValueError("Material library exceeds 8 MiB.")
    extra = json.loads(raw)
    if not isinstance(extra, list):
        raise ValueError("Expected an array of material records.")
    names = {item["name"].casefold() for item in items}
    for item in extra:
        if not isinstance(item, dict) or item.keys() - _PROPERTIES - {
            "name",
            "formula",
            "family",
            "sources",
            "note",
            "spectrum",
            "model",
            "tensor",
            "uncertainty",
            "tables",
            "temperature",
        }:
            raise ValueError("Unknown material fields.")
        item.setdefault("family", "Institutional")
        item.setdefault("formula", "")
        for key in ("name", "formula", "family", "note"):
            if not isinstance(item.get(key, ""), str) or len(item.get(key, "")) > (512 if key == "note" else 60):
                raise ValueError(f"Invalid {key}.")
        name = item.get("name", "").strip().casefold()
        if not name or name in names:
            raise ValueError("Use unique material names.")
        names.add(name)
        sources = item.setdefault("sources", {})
        if not isinstance(sources, dict) or any(
            not isinstance(url, str) or not url.startswith("https://") or not urlsplit(url).hostname
            for url in sources.values()
        ):
            raise ValueError("Use HTTPS source links.")
        if len({"model", "spectrum", "n", "tensor"} & item.keys()) > 1 or (
            "model" in item and (not isinstance(item["model"], str) or item["model"] not in _DATA["solids"])
        ):
            raise ValueError("Choose one supported optical model.")
        if "tensor" in item:
            rows = item["tensor"]
            if (
                not isinstance(rows, list)
                or len(rows) != 3
                or any(not isinstance(row, list) or len(row) != 3 or not all(map(_finite, row)) for row in rows)
            ):
                raise ValueError("Provide a 3 by 3 optical permittivity tensor.")
            tensor = np.array(rows, dtype=float)
            if not np.array_equal(tensor, tensor.T) or np.linalg.eigvalsh(tensor).min() <= 0:
                raise ValueError("Use symmetric positive definite optical permittivity.")
        if "spectrum" in item:
            _spectrum(item["spectrum"])
        for key in item.keys() & _PROPERTIES:
            value = item[key]
            if not _finite(value) or (key not in {"poisson", "alpha", "expansion", "c12"} and value <= 0):
                raise ValueError(f"Invalid {key}.")
        if "n" in item and not 0.0001 <= item["n"] <= 100 or "poisson" in item and not -1 < item["poisson"] < 0.5:
            raise ValueError("Invalid refractive index or Poisson ratio.")
        if {"c11", "c12", "c44"} & item.keys():
            cubic_stiffness(item)
        if "tables" in item or "temperature" in item:
            if not isinstance(item.get("tables", {}), dict):
                raise ValueError("Invalid temperature tables.")
            if (
                "capacity" in item
                and ("cp" in item or "cp" in item.get("tables", {}))
                and ("rho" in item or "rho" in item.get("tables", {}))
            ):
                raise ValueError("Omit derived capacity when supplying density and specific heat at temperature.")
            if "sigma" in item.get("tables", {}) and "alpha" in item:
                raise ValueError("Choose either a conductivity table or a resistivity slope.")
            item = at_temperature(item, item.get("temperature"))
        if "rho" in item and "cp" in item:
            capacity = item["rho"] * item["cp"]
            if "capacity" in item and not np.isclose(capacity, item["capacity"], rtol=1e-9, atol=0):
                raise ValueError("Volumetric capacity must equal density times specific heat.")
            item["capacity"] = capacity
        for key, lower, upper in (
            ("alpha", -1, 1),
            ("k", 1e-12, 1e18),
            ("sigma", 1e-18, 1e18),
            ("eps", 1e-12, 1e18),
            ("capacity", 1, 1e18),
            ("young", 1e3, 1e14),
            ("expansion", -0.01, 0.01),
        ):
            if key in item and not lower <= item[key] <= upper:
                raise ValueError(f"{key} is outside Studio input bounds.")
        uncertainty = item.get("uncertainty", {})
        if not isinstance(uncertainty, dict) or any(
            k not in _PROPERTIES or k not in item or not _finite(v) or v < 0 for k, v in uncertainty.items()
        ):
            raise ValueError("Expected nonnegative absolute measurement uncertainty for supplied properties.")
        if not item.keys() & (_PROPERTIES | {"spectrum", "model", "tensor"}):
            raise ValueError("Provide material properties.")
        items.append(item)
    return items


def cubic_stiffness(record, *, kelvin=None):
    """Crystal-axis Voigt stiffness in Pa, with engineering shear strains."""
    if not {"c11", "c12", "c44"} <= record.keys():
        raise ValueError("Supply all three cubic stiffness coefficients.")
    a, b, c = (record[k] for k in ("c11", "c12", "c44"))
    if kelvin is not None and kelvin != (300 if "stiffnessFit" in record else record.get("temperature", 300)):
        fit = record.get("stiffnessFit")
        if not fit or not _finite(kelvin) or not fit["openRange"][0] < kelvin < fit["openRange"][1]:
            raise ValueError("No stiffness fit at this temperature.")
        a, b, c = (offset + slope * kelvin for offset, slope in fit["pa"])
    if not (a > b and a + 2 * b > 0 and c > 0):
        raise ValueError("Unstable cubic stiffness.")
    matrix = np.diag([a, a, a, c, c, c]).astype(float)
    matrix[:3, :3] += b * (1 - np.eye(3))
    return matrix


def optical_range(record):
    """Return inclusive spectral bounds in nm, or None for a constant or missing model."""
    if "spectrum" in record:
        rows = record["spectrum"]["rows"]
        return rows[0][0], rows[-1][0]
    if "model" in record:
        return tuple(_DATA["solids"][record["model"]][1:3])
    return None


def _bounded_nm(wavelength, low, high):
    # Allow two rounding steps for nm -> m -> nm, then clamp to the endpoint.
    nm = wavelength * 1e9
    if not low - 2 * ulp(low) <= nm <= high + 2 * ulp(high):
        raise ValueError(f"Optical model requires {low}–{high} nm.")
    return min(high, max(low, nm))


def multiphysics(record):
    """Build OptiFEM optical, thermal and electrical properties from a catalog record."""
    if "spectrum" in record:
        nm, n, loss = np.asarray(_spectrum(record["spectrum"])["rows"]).T

        def index(wavelength):
            x = _bounded_nm(wavelength, nm[0], nm[-1])
            return np.interp(x, nm, n + 1j * loss)
    elif "model" in record:
        _, low, high, base, terms, _ = _DATA["solids"][record["model"]]

        def index(wavelength):
            x = (_bounded_nm(wavelength, low, high) / 1000) ** 2
            return sqrt(1 + base + sum(b * x / (x - lam**2) for b, lam in terms))
    elif "tensor" in record:
        index = OptiFEM.AnisotropicMaterial(permittivity=record["tensor"])
    elif "n" in record:
        index = record["n"]
    else:
        raise ValueError("OptiFEM multiphysics requires optical data.")
    return OptiFEM.MultiphysicsMaterial(
        optical=index if "tensor" in record else OptiFEM.Material(index=index),
        thermal=OptiFEM.ThermalProperties(conductivity=record["k"]) if "k" in record else None,
        electrical=OptiFEM.ElectricalProperties(
            relative_permittivity=record.get("eps"), conductivity=record.get("sigma")
        )
        if "eps" in record or "sigma" in record
        else None,
    )


def material_csv(text, *, columns, source, temperature=None):
    """Import numeric CSV with optional % comments into a Studio material fragment.

    Use ('nm', 'n', 'extinction') or ('K', ...) with SI property names.
    The returned fragment can be merged with a unique name before catalog import.
    """
    from io import StringIO

    if not isinstance(text, str) or len(text) > 1024**2 or not isinstance(source, str) or not source.strip():
        raise ValueError("Provide CSV text up to one MiB and a source.")
    keys = tuple(columns)
    if len(keys) < 2 or len(set(keys)) != len(keys):
        raise ValueError("Expected distinct column names.")
    data = np.loadtxt(StringIO(text), delimiter=",", comments="%", ndmin=2)
    if data.shape[1] != len(keys):
        raise ValueError("Column count mismatch.")
    if keys == ("nm", "n", "extinction"):
        return dict(spectrum=_spectrum(dict(rows=data.tolist(), source=source)))
    if keys[0] != "K" or not source.startswith("https://") or not urlsplit(source).hostname:
        raise ValueError("Temperature tables require kelvin and an HTTPS source.")
    tables = {key: data[:, [0, i]].tolist() for i, key in enumerate(keys[1:], 1)}
    record = dict(tables=tables, temperature=temperature, sources=dict(thermal=source))
    at_temperature(record, temperature)
    return record
