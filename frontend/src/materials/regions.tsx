import {startMaterialDrag,endMaterialDrag} from "./drag";
import { revealRow } from "../../vendor/scientific-studio";
import type { Equation } from "../equations";
import { Check, Lock } from "lucide-react";
import { useEffect, useRef } from "react";

export function MaterialRegions({
  regions,
  caption,
  select,
}: {
  regions: { id: number; name: string; description: string; material?: string; tint?: string; active: boolean; locked?: boolean }[];
  caption?: string;
  select: (id: number, append: boolean) => void;
}) {
  const preview = (row: HTMLElement, material?: string) => {
    const ids = material === undefined ? [] : regions.filter(r => r.material === material).map(r => r.id);
    row.closest(".work2,.work3")?.dispatchEvent(new CustomEvent("material-preview", {detail: ids}));
  };
  const drag = (region:typeof regions[number]) => ({
    draggable:!!region.material,
    onDragStart:(event:React.DragEvent<HTMLButtonElement>)=>{
      if(!region.material) return event.preventDefault();
      preview(event.currentTarget);
      startMaterialDrag(event.currentTarget,event.dataTransfer,region.id);
    },
    onDragEnd:(event:React.DragEvent<HTMLButtonElement>)=>endMaterialDrag(event.currentTarget),
    title:region.material ? "Drag this material onto a region in the viewport" : undefined,
  });
  const list = useRef<HTMLDivElement>(null);
  const active = regions.find((region) => region.active)?.id;
  useEffect(() => {
    const root = list.current;
    const row = root?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (root && row) revealRow(root, row);
  }, [active, regions.length]);
  if (regions.length === 1) {
    return (
      <section className="material-regions single-region" aria-label="Material regions">
        <h3>{regions[0].tint && <i style={{ background: regions[0].tint }}/>} {regions[0].name}</h3>
      </section>
    );
  }
  if (regions.length === 2 && !caption) {
    return (
      <section className="material-regions region-pair" aria-label="Material regions" data-help="Shift-click to assign both regions together.">
        <h3>Region</h3>
        <div className="direct-options">
          {regions.map((region) => (
            <button type="button" key={region.id} {...drag(region)} aria-pressed={region.active}
              onPointerEnter={e=>preview(e.currentTarget,region.material)} onPointerLeave={e=>preview(e.currentTarget)}
              onFocus={e=>preview(e.currentTarget,region.material)} onBlur={e=>preview(e.currentTarget)} onClick={(event) => select(region.id, event.shiftKey)}>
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
            key={region.id} {...drag(region)}
            aria-label={caption ? region.name : undefined}
            aria-description={caption ? region.description : undefined}
            onPointerEnter={e=>preview(e.currentTarget,region.material)} onPointerLeave={e=>preview(e.currentTarget)}
            onFocus={e=>preview(e.currentTarget,region.material)} onBlur={e=>preview(e.currentTarget)}
            aria-pressed={region.active}
            onClick={(event) => select(region.id, event.shiftKey)}
          >
            <span>
              <i style={{ background: region.tint }} />
              {region.name}
              {region.locked && <Lock aria-label="Locked" />}
            </span>
            {!caption ? (
              region.active && <Check aria-hidden="true" />
            ) : (
              <small>{region.description}</small>
            )}
          </button>
        ))}
      </div>
      {regions.some(r=>r.material) && <small className="drag-material-hint">Drag a material onto a region in the model</small>}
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
            {(row.regions[region]?.coupling ?? row.coupling).map((value,i)=>value!==0 && <div key={i} className="metric">
              {rows[i].name} → {row.name}<b>{value}</b>
            </div>)}
          </div>
        );
      })}
    </section>
  );
}
