import { meshLimit, prepare, rescaleGrid } from "./project3";
import type { Vec, Volume, VolumeResult } from "./solid";

function localSpacing(draft: Volume, mesh: VolumeResult, region: number) {
  return draft.items[region].meshSize || mesh.localTargets?.[region] ||
    Math.max(...draft.size.map((v, i) => v / draft.grid[i]));
}

// Back off only the requested change. Never coarsen another region to make it fit.
function* refinementSteps(draft: Volume, mesh: VolumeResult, target: Volume, region?: number) {
  yield target;
  if (region !== undefined) {
    const start = localSpacing(draft, mesh, region);
    const end = target.items[region].meshSize;
    if (!end || end >= start) return;
    for (const fraction of [0.75, 0.5, 0.25]) {
      const model = structuredClone(target);
      model.items[region].meshSize = +(start + (end - start) * fraction).toPrecision(12);
      yield model;
    }
    return;
  }
  if (target.adaptiveTarget && !draft.adaptiveTarget) {
    // Preserve error-driven refinement when geometric presizing alone
    // exceeds the available memory. Reuse the last valid base mesh.
    if (!draft.featureSizing) yield {...target, featureSizing:false};
    return;
  }
  if (target.grid.some((n, i) => n < draft.grid[i])) return;
  const seen = new Set([draft.grid.join(), target.grid.join()]);
  for (const fraction of [0.75, 0.5, 0.25]) {
    const model = structuredClone(draft);
    delete model.bisections;
    if (target.waveSteps) {
      // Preserve wavelength tracking only when both grids use that convention.
      if (!draft.waveSteps) return;
      model.waveSteps = draft.waveSteps + (target.waveSteps - draft.waveSteps) * fraction;
    } else {
      const grid = draft.grid.map((n, i) => n + Math.round((target.grid[i] - n) * fraction)) as Vec;
      if (target.items.some((s, i) => s.meshSize !== draft.items[i].meshSize)) rescaleGrid(model, grid);
      else {
        delete model.waveSteps;
        model.grid = grid;
      }
    }
    const candidate = prepare(model);
    if (seen.has(candidate.grid.join())) continue;
    seen.add(candidate.grid.join());
    yield candidate;
  }
}

export async function previewRefinement(
  draft: Volume, mesh: VolumeResult, target: Volume, region: number | undefined,
  signal: AbortSignal, preview: (model: Volume) => Promise<VolumeResult>,
) {
  const requested = region === undefined ? 0 : target.items[region].meshSize ?? 0;
  const limited = region !== undefined && requested > 0 && requested < localSpacing(draft, mesh, region);
  let limit = "";
  for (const model of refinementSteps(draft, mesh, target, region)) {
    signal.throwIfAborted();
    try {
      const data = await preview(model);
      signal.throwIfAborted();
      if (data.resources?.warning) {
        limit = data.resources.warning;
        continue;
      }
      if (target.adaptiveTarget && !draft.adaptiveTarget && model!==target) return {
        model,data,limited:true,message:"Adaptive solve · kept base grid within budget"
      };
      if (model !== target && data.meshId === mesh.meshId) continue;
      return { model, data, limited, message: model === target ? "" : "Smaller step applied · refinement limit reached" };
    } catch (reason) {
      const message = (reason as Error).message;
      if (!meshLimit(message)) throw reason;
      limit = message;
    }
  }
  const cap = limit.match(/(?:within|exceeds) ([\d,]+) tetrahedra/i)?.[1];
  return { limited, message: cap ? "Mesh kept · limit of " + cap + " tetrahedra" : "Mesh kept · next step exceeds budget" };
}
