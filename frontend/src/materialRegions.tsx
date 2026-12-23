import type { Equation } from "./equations";
import { Lock } from "lucide-react";
import { useEffect, useRef } from "react";

export function MaterialRegions({
  regions,
  caption,
  select,
}: {
  regions: { id: number; name: string; description: string; tint?: string; active: boolean; locked?: boolean }[];
  caption: string;
  select: (id: number, append: boolean) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const active = regions.find((region) => region.active)?.id;
  useEffect(() => {
    const root = list.current;
    const row = root?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (root && row) {
      const delta = row.getBoundingClientRect().top - root.getBoundingClientRect().top;
      if (delta < 0) root.scrollTop += delta;
      else if (delta + row.offsetHeight > root.clientHeight)
        root.scrollTop += delta + row.offsetHeight - root.clientHeight;
    }
  }, [active]);
  return (
    <section className="material-regions" data-help="Shift-click rows to assign several regions together. Define materials in Material library." aria-label="Material regions">
      <div className="material-columns">
        <span>Region</span>
        <span>{caption}</span>
      </div>
      <div ref={list} className="material-list">
        {regions.map((region) => (
          <button
            type="button"
            key={region.id}
            aria-pressed={region.active}
            onClick={(event) => select(region.id, event.shiftKey)}
          >
            <span>
              <i style={{ background: region.tint }} />
              {region.name}
              {region.locked && <Lock aria-label="Locked" />}
            </span>
            <small>{region.description}</small>
          </button>
        ))}
      </div>
    </section>
  );
}

export function RegionCoefficients({ rows, region }: { rows: Equation[]; region: number }) {
  return (
    <section className="region-coefficients">
      <p>Custom equations use these SI coefficients. Edit them in Physics → Edit equations.</p>
      {rows.map((row) => {
        const values = row.regions[region] ?? row;
        return (
          <div key={row.name}>
            <strong>{row.name}</strong> · {row.regions[region] ? "Region override" : "All regions"}
            <div className="metric">
              Diffusion <b>{values.diffusion}</b>
            </div>
            <div className="metric">
              Reaction <b>{values.reaction}</b>
            </div>
            <div className="metric">
              Source <b>{values.source}</b>
            </div>
          </div>
        );
      })}
    </section>
  );
}
