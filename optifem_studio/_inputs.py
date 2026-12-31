"""Scalar input validation shared by Studio model readers and solver adapters."""


def _number(*, value, low=-1e18, high=1e18):
    """Check a finite JSON scalar within the editor's inclusive range."""
    if type(value) not in (int, float) or not low <= value <= high:
        raise ValueError(f"Enter a number from {low:g} to {high:g}.")
    return value
