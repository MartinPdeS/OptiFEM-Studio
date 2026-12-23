import type { Equation } from "../equations";
import { Check, Lock } from "lucide-react";
import { useEffect, useRef } from "react";

export function MaterialRegions({
  regions,
  caption,
  editing = false,
  select,
}: {
  regions: { id: number; name: string; description: string; tint?: string; active: boolean; locked?: boolean }[];
  caption?: string;
  editing?: boolean;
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
  }, [active, regions.length]);
  if (regions.length === 1) {
    return (
      <section className="material-regions single-region" aria-label="Material regions">
        <h3>{regions[0].name}</h3>
      </section>
    );
  }
  if (regions.length === 2 && !caption) {
    return (
      <section className="material-regions region-pair" aria-label="Material regions" data-help="Shift-click to assign both regions together.">
        <h3>Region</h3>
        <div className="direct-options">
          {regions.map((region) => (
            <button type="button" key={region.id} aria-pressed={region.active} onClick={(event) => select(region.id, event.shiftKey)}>
              {region.name}
            </button>
          ))}
        </div>
      </section>
    );
  }
  return (
    <section className="material-regions" data-help="Shift-click rows to assign several regions together. Define materials in Material library." aria-label="Material regions">
      <div className="material-columns">
        <span>Region</span>
        {caption && <span>{caption}</span>}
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
            {!caption || (region.active && editing) ? (
              region.active && <Check aria-hidden="true" />
            ) : (
              <small>{region.description}</small>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}

export function RegionCoefficients({ rows, region }: { rows: Equation[]; region: number }) {
  return (
    <section className="region-coefficients" data-help="Custom equations use these SI coefficients. Edit them in Physics → Edit equations.">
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
