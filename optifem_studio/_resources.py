"""Per-job memory and runtime estimates for Studio studies."""

from dataclasses import dataclass
from math import ceil, sqrt
from pathlib import Path
import sys
import OptiFEM
from ._inputs import _number
from .limits import setting

_MIB = 1024**2


def available_memory():
    """Return available MiB and whether a conservative fallback was needed.

    Returns
    -------
    tuple[int, bool]
        Studio depends on psutil. Standalone builder users without
        psutil get a fixed 2 GiB planning allowance before applying limits.
    """
    try:
        import psutil

        available = psutil.virtual_memory().available
    except (ImportError, OSError, NotImplementedError):
        available = 2048 * _MIB
        fallback = True
    else:
        fallback = False
    if sys.platform.startswith("linux"):
        # Container limits may be smaller than the host's available pages.
        for folder, limit, usage in (("/sys/fs/cgroup", "memory.max", "memory.current"), ("/sys/fs/cgroup/memory", "memory.limit_in_bytes", "memory.usage_in_bytes")):
            try:
                remaining = int((Path(folder) / limit).read_text()) - int((Path(folder) / usage).read_text())
                available = min(available, max(0, remaining))
            except (OSError, ValueError):
                continue
    return int(available // _MIB), fallback


def working_memory(available, percent):
    """Per-job MiB, limited by both the share and the administrator ceiling."""
    share = _number(value=percent, low=5, high=80)
    return min(int(available * share / 100), setting("MAX_MEMORY_MIB", 2**31-1, 2**31-1))


_SCALAR_COST = {2: (400, 1.15), 3: (1600, 1.4)}


def scalar_memory(nodes, fields=1, dimension=2):
    """Estimate sparse solve working memory in MiB for a fitted scalar mesh."""
    baseline, exponent = _SCALAR_COST[dimension]
    return ceil(96 + baseline * fields**2 * (nodes/50000)**exponent)


def scalar_capacity(memory, fields=1, dimension=2):
    """Estimated node capacity for scalar sparse LU, with denser 3D fill and coupled blocks."""
    # Reserve 96 MiB. At 50k nodes allow 8 KiB/node in 2D and 32 KiB/node
    # in 3D for assembly, fill, field arrays and serialization. Scale dense blocks quadratically.
    baseline, exponent = _SCALAR_COST[dimension]
    return int(50000 * (max(0, memory - 96) / (baseline * fields**2)) ** (1 / exponent))


@dataclass(frozen=True, kw_only=True)
class VolumeBudget:
    """Use the same working-set estimate for mesh capacity and fitted mesh cost.

    Reserve 128 MiB for Studio. For direct solves extrapolate sparse fill
    beyond the original planning range with the 3D scalar growth exponent.
    These are planning estimates, not measured device memory or guarantees.
    """

    memory: int
    bytes_per_cell: int
    direct_scale: int | None = None

    @property
    def capacity(self):
        cells = max(0, self.memory - 128) * _MIB // self.bytes_per_cell
        scale = self.direct_scale
        if scale and cells > scale:
            cells = int(scale * (cells / scale) ** (1 / _SCALAR_COST[3][1]))
        return cells

    def estimate(self, cells):
        scale = self.direct_scale
        if scale and cells > scale:
            cells = scale * (cells / scale) ** _SCALAR_COST[3][1]
        return 128 + ceil(cells * self.bytes_per_cell / _MIB)


@dataclass(frozen=True, kw_only=True)
class PortBudget:
    """CPU port solve planning in MiB, including dense lead traces and sparse LU.

    The triangle capacity is a regular-grid estimate. Check the actual fitted
    node and boundary counts before allocating any Maxwell matrices.
    """

    limit: int
    aspect: float
    # Older installed engines only have the dense path for port problems.
    dense_limit: float = getattr(OptiFEM.PlanarMaxwell, "dense_limit", float("inf"))

    def estimate(self, nodes, lead, pairs=0):
        # Reserve Studio overhead, six complex dense work arrays up to the
        # engine crossover, and allow for superlinear sparse factor fill.
        dense = 96 * min(nodes, self.dense_limit)**2
        sparse = 16384 * nodes * max(1, nodes / 50000)**0.15
        # Both leads, all incident fields, eigensystems and density filter COO.
        traces = 256 * lead**2 + 160 * nodes * lead
        return 128 + ceil((max(dense, sparse) + traces + 128 * pairs) / _MIB)

    @property
    def triangles(self):
        low, high = 0, (2**31 - 1) // 9
        while low < high:
            cells = (low + high + 1) // 2
            rows = sqrt(cells * self.aspect / 2)
            columns = sqrt(cells / (2 * self.aspect))
            if self.estimate(ceil((rows + 1) * (columns + 1)), ceil(rows + 1)) <= self.limit:
                low = cells
            else:
                high = cells - 1
        return low

    def fitted(self, space, pairs=0):
        """Use the longer trace for both leads, including locally refined nodes."""
        x = space.points[:, 0]
        tolerance = (x.max() - x.min()) * 1e-10
        lead = max(int((abs(x - edge) < tolerance).sum()) for edge in (x.min(), x.max()))
        return self.estimate(len(x), lead, pairs)


@dataclass(frozen=True, kw_only=True)
class OpticalBudget:
    """Plan a 2D mode solve from a snapshot of available memory.

    Parameters
    ----------
    available : int
        Available memory in MiB before meshing.
    fallback : bool
        Whether a conservative memory estimate was used.
    percent : float
        Share of available memory requested for one job.
    order, count : int
        Element degree and requested number of modes.

    Notes
    -----
    The sparse factorization grows faster than the mesh. Allow extra
    space for modal fields, serialization and the browser. The power laws
    approximate the strip study in tools/optical_benchmark.py and cannot
    predict fill-in or iteration counts for a particular geometry.
    Cubic estimates extrapolate from quadratic data.
    """

    available: int
    fallback: bool
    percent: float
    order: int
    count: int

    @property
    def limit(self):
        """Return the requested per-job memory allowance in MiB."""
        return working_memory(self.available, self.percent)

    @property
    def scale(self):
        """Return the order and retained field cost relative to one linear mode."""
        return self.order**2 * (1 + 0.12 * (self.count - 1))

    @property
    def triangles(self):
        """Invert the memory model, rounding down to a whole triangle."""
        return int(50000 * (max(0, self.limit - 128) / 1050) ** (1 / 1.15) / self.scale)

    def estimate(self, *, cells):
        """Estimate memory in MiB and single-thread solve time in seconds.

        Parameters
        ----------
        cells : int
            Actual fitted triangle count.

        Returns
        -------
        dict
            Preview estimates and the resource snapshot used to size this mesh.
        """
        relative = cells * self.scale / 50000
        return dict(
            availableMiB=self.available,
            fallback=self.fallback,
            limitMiB=self.limit,
            estimatedMiB=ceil(128 + 1050 * relative**1.15),
            seconds=(10.4 if self.order == 1 else 40) * relative**1.45 * (1 + 0.3 * (self.count - 1)),
        )


@dataclass(frozen=True, kw_only=True)
class ScatteringBudget:
    """Snapshot of the host resources for one mesh or solve request.

    Parameters
    ----------
    available, limit : int
        Available and allowed memory in MiB.
    fallback : bool
        True if the available memory could not be measured.
    minutes : float
        Maximum estimated solve duration, zero for no time filter.
    order : int
        Nédélec element order. Local enrichment still needs 20 by 20
        element matrices before restriction to the active unknowns.
    """

    available: int
    limit: int
    fallback: bool
    minutes: float
    order: int

    @classmethod
    def from_project(cls, *, project, order):
        """Apply project settings to a fresh memory measurement.

        Parameters
        ----------
        project : dict
            Studio inputs with optional RAM percentage and duration filter.
        order : int
            One or two.

        Returns
        -------
        ScatteringBudget
            Per-job planning limits, independent of the mesh definition.
        """
        percent = _number(value=project.get("ramPercent", 40), low=5, high=80)
        minutes = _number(value=project.get("maxMinutes", 0), low=0, high=1440)
        available, fallback = available_memory()
        return cls(available=available, limit=working_memory(available, percent), fallback=fallback, minutes=minutes, order=order)

    @property
    def mesh_capacity(self):
        """Maximum tetrahedra for meshing and topology inspection under the RAM budget."""
        # Reserve native mesh, NumPy topology and boundary arrays before
        # exact numbering. Never send zero (unlimited) to the native mesher.
        return max(0, min((self.limit - 96) * 1024 // (4 if self.order == 1 else 8), (2**31 - 1) // 16))

    def estimate(self, *, cells, unknowns, solver):
        """Estimate the peak working set and per-solve wall time.

        Parameters
        ----------
        cells, unknowns : int
            Fitted tetrahedra including the PML and unconstrained DOFs.
        solver : str
            Automatic, direct or iterative solver selection.

        Returns
        -------
        dict
            Memory in MiB, rough seconds and an actionable blocking reason.
            Estimates are planning heuristics, not allocator or runtime caps.
        """
        if solver not in ("auto", "direct", "iterative", "fgmres", "matrix_free", "auxiliary"):
            raise ValueError("Choose automatic, direct or iterative Maxwell solution.")
        method = solver
        if solver == "auto":
            method = OptiFEM.plan_scattering_solver(unknowns=unknowns, order=self.order)
        iterative = method != "direct"
        # Native geometry, element matrices, COO conversion and result arrays.
        # GMRES stores a 140-vector complex basis and vertex patch inverses.
        # LU fill grows superlinearly on three-dimensional boxes.
        base = 128 + cells * (4 if self.order == 1 else 24) / 1024
        krylov = unknowns * (6 if self.order == 1 else 13) / 1024
        if solver == "auxiliary":
            if self.order != 1:
                raise ValueError("Choose linear elements for auxiliary GMRES.")
            krylov += unknowns * 6 / 1024
        if method == "fgmres":
            krylov += unknowns * 140 * 16 / _MIB
        factor = 240 * (unknowns / 10000) ** 1.55
        work = krylov if iterative else factor
        if solver == "auto" and iterative and unknowns < 16000:
            work = max(work, factor)
        peak = ceil(base + work)
        # Local CPU observations for roughly cubic first-order sphere meshes.
        # Conditioning and fill can vary substantially even at fixed size.
        seconds = 0.4 + (5 * (unknowns / 25000) ** 1.65 if iterative else 4 * (unknowns / 10000) ** 2.1)
        if self.order == 2:
            seconds *= 1.8
        reason = None
        if peak > self.limit:
            advice = "Choose GMRES or coarsen the mesh." if not iterative and factor > krylov else "Coarsen the mesh or raise the RAM share."
            reason = f"RAM estimate {peak:,} MiB exceeds the {self.limit:,} MiB budget. {advice}"
        elif self.minutes and seconds > 60 * self.minutes:
            reason = f"Estimated solve {ceil(seconds):,} s exceeds the {self.minutes:g} min budget. Coarsen the mesh or increase the time budget."
        return dict(availableMiB=self.available, budgetMiB=self.limit, fallback=self.fallback, peakMiB=peak, seconds=seconds, unknowns=unknowns, method="FGMRES" if method == "fgmres" else "GMRES" if iterative else "LU", warning=reason)
