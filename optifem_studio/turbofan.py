"""Steady gas and coolant films on the bonded turbofan demonstration."""

from dataclasses import dataclass


from ._inputs import _number


@dataclass(frozen=True)
class TurbofanFilms:
    """Map bulk temperatures and film coefficients to named CAD surfaces."""

    films: dict[str, tuple[str, float, float]]

    @classmethod
    def from_inputs(cls, inputs):
        if not isinstance(inputs, dict):
            raise ValueError("Provide the compressor, combustor, turbine and coolant settings.")
        inlet, outlet, flame, first, last, coolant = (
            _number(value=inputs.get(key), low=1, high=3000)
            for key in ("inlet", "discharge", "combustor", "turbine", "exhaust", "coolant")
        )
        air, gas, cooling = (
            _number(value=inputs.get(key), low=0.1, high=1e5) for key in ("airFilm", "gasFilm", "coolantFilm")
        )
        if outlet < inlet or flame < max(outlet, first) or last > first:
            raise ValueError(
                "Increase air temperature through compression and combustion, then decrease it through the turbine."
            )
        # Three equal temperature rises, with each blade row exposed to its mean air temperature.
        films = {f"stage{i}": (f"Compressor {i}", inlet + (outlet - inlet) * (i - 0.5) / 3, air) for i in range(1, 4)}
        films.update(
            liner=("Combustor liner", flame, gas),
            stage4=("Turbine 1", first, gas),
            stage5=("Turbine 2", last, gas),
            coolant=("Blade coolant", coolant, cooling),
        )
        return cls(films)

    def apply(self, solver):
        for face, (_, temperature, coefficient) in self.films.items():
            solver.set_robin(boundary=face, coefficient=coefficient, ambient=temperature)

    def balance(self, mesh, thermal, metrics):
        """Integrate heat entering the solid in W using each P1 face mean."""
        powers = []
        for face, (label, temperature, coefficient) in self.films.items():
            ids = mesh.face_indices(name=face)
            surface = thermal.values[mesh.boundary_facets[ids]].mean(axis=1)
            power = float(coefficient * (temperature - surface) @ mesh.boundary_measures[ids])
            powers.append(power)
            metrics.append([label + " into solid (W)", power])
        shaft = float(thermal.reactions.sum())
        metrics.append(["Shaft into solid (W)", shaft])
        return 100 * abs(sum(powers) + shaft) / max(sum(max(0, p) for p in [*powers, shaft]), 1e-10)
