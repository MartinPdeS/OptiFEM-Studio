"""Coherent SI dimension checks for optional weak-form coefficient declarations."""

import re

# Exponents in kg, m, s, A, K, mol, cd. Scaled symbols are deliberately
# excluded because the solver consumes coefficients without unit conversion.
SI = {symbol: tuple(int(i == j) for j in range(7)) for i, symbol in enumerate("kg m s A K mol cd".split())}
SI.update(
    {
        "1": (0, 0, 0, 0, 0, 0, 0),
        "Hz": (0, 0, -1, 0, 0, 0, 0),
        "N": (1, 1, -2, 0, 0, 0, 0),
        "Pa": (1, -1, -2, 0, 0, 0, 0),
        "J": (1, 2, -2, 0, 0, 0, 0),
        "W": (1, 2, -3, 0, 0, 0, 0),
        "C": (0, 0, 1, 1, 0, 0, 0),
        "V": (1, 2, -3, -1, 0, 0, 0),
        "S": (-1, -2, 3, 2, 0, 0, 0),
        "T": (1, 0, -2, -1, 0, 0, 0),
        "Ω": (1, 2, -3, -2, 0, 0, 0),
    }
)


def dimensions(unit):
    """Read products and repeated divisions with integer powers in coherent SI."""
    if not isinstance(unit, str) or not 1 <= len(unit) <= 80:
        raise ValueError("Enter a coherent SI unit.")
    text = unit.replace("²", "^2").replace("³", "^3").replace("·", "*")
    result = [0] * 7
    for part in re.split(r"(?=[*/])", text):
        match = re.fullmatch(r"([*/]?)([a-zA-ZΩ]+|1)(?:\^(-?[0-9]{1,2}))?", part)
        if not match or match[2] not in SI or (part == text and match[1]):
            raise ValueError(f"Use coherent SI units such as W/m^3/K. Check {unit}.")
        power = int(match[3] or 1) * (-1 if match[1] == "/" else 1)
        for i, exponent in enumerate(SI[match[2]]):
            result[i] += power * exponent
    return result
