"""Full-mesh checks for thermal and electric transport."""

import numpy as np
from OptiFEM.space import SparseMatrix


def electrical_checks(bias, voltages, current):
    """Compare terminal reactions to the field integral for a source-free electrical domain."""
    lower, upper = min(voltages), max(voltages)
    if upper == lower:
        return {}
    values = bias.values
    error = np.maximum(lower - values, values - upper)
    node = int(error.argmax())
    limit = (upper - lower) * (1e-4 if bias.precision == "float32" else 1e-6)
    bound = dict(value=max(0.0, float(error[node])), limit=limit, unit="V")
    if bound["value"] > limit:
        bound["locationUm"] = (bias.space.points[node] * 1e6).tolist()
    report = {"Potential outside electrode range": bound}
    terminal = float((values - lower) @ bias.reactions)
    volume = float((bias.coefficient * bias.mean_square_gradient) @ bias.space.measures)
    # Both terms are twice the stored energy in electrostatics.
    scale = max(abs(terminal), abs(volume))
    if scale:
        label = "DC power mismatch" if current else "Electrostatic energy mismatch"
        report[label] = dict(value=100 * abs(volume - terminal) / scale, limit=1.0, unit="%")
    return report


def capacity_rate(mass, dt, lumped):
    """Use the consistent matrix or its conservative P1 row sums."""
    if type(lumped) is not bool:
        raise ValueError("Choose consistent or lumped heat capacity.")
    if not lumped:
        return mass * (1 / dt)
    nodes = np.arange(mass.shape[0])
    weights = mass @ np.ones(len(nodes))
    return SparseMatrix.from_coo(size=len(nodes), rows=nodes, columns=nodes, values=weights / dt)


class HeatChecks:
    """Track worst violations before streaming discards interior nodes and earlier steps."""

    def __init__(self, *, initial, source, electric):
        self.bounds = {}
        if np.all(source >= 0):
            self.bounds["Temperature undershoot"] = float(initial.min())
        if not electric and np.all(source <= 0):
            self.bounds["Temperature overshoot"] = float(initial.max())
        self.report = {"Transient heat balance": dict(value=0.0, limit=1.0, unit="%", step=1)}
        for name in self.bounds:
            self.report[name] = dict(value=0.0, limit=1e-6, unit="K", step=1)

    def update(self, *, step, state, previous, mass_rate, power, fixed, points):
        # The constrained residual is the signed heat supplied by the thermostats.
        stored = float(np.sum(mass_rate @ (state.values - previous)))
        supplied = float(power.sum())
        thermostat = float(state.residual[fixed].sum())
        scale = max(abs(stored), float(abs(power).sum()), float(abs(state.residual[fixed]).sum()))
        # Subtracting nearly equal temperatures loses precision for tiny time steps.
        noise = 64 * np.finfo(float).eps * float(abs(mass_rate @ previous).sum())
        error = abs(stored - supplied - thermostat)
        check = self.report["Transient heat balance"]
        percent = 100 * error / max(scale, noise, np.finfo(float).tiny) if max(error, scale) > noise else 0.0
        if step == 1 or percent > check["value"]:
            check.update(
                value=percent,
                step=step,
                powerUnit="W" if points.shape[1] == 3 else "W/m",
                stored=stored,
                source=supplied,
                thermostat=thermostat,
                absoluteError=error,
                roundoff=float(noise),
            )
        for name, bound in self.bounds.items():
            low = name == "Temperature undershoot"
            node = int(state.values.argmin() if low else state.values.argmax())
            violation = float(bound - state.values[node] if low else state.values[node] - bound)
            if violation > self.report[name]["value"]:
                self.report[name].update(
                    value=violation, step=step, bound=bound, locationUm=(points[node] * 1e6).tolist()
                )
