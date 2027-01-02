import {startMaterialDrag,endMaterialDrag} from "./drag";
import { revealRow } from "../../vendor/scientific-studio";
import { catalog, unavailable, type Reference, type Study } from "./library";
import type { Equation } from "../equations";
import { Check, Lock } from "lucide-react";
import { useEffect, useRef } from "react";

export function MaterialRegions({
  regions,
  caption,
  assignment,
  select,
}: {
  regions: { id: number; name: string; description: string; material?: string; tint?: string; active: boolean; locked?: boolean }[];
  caption?: string;
  assignment?: {
    options: {id:string; name:string; label:string; source?:number}[];
    copies?:boolean;
    mixed?:boolean;
    study: Study;
    change: (region:number, material:string)=>void;
    assign: (region:number, item:Reference, study:Study)=>void;
  };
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
  const selected = regions.filter(r=>r.active);
  const active = selected[0]?.id;
  const compatible = assignment && catalog.filter(item=>!unavailable(item,{...assignment.study,lossless:false}));
  const lossless = assignment && !assignment.copies
    ? compatible?.filter(item=>!unavailable(item,{...assignment.study,lossless:true})) : undefined;
  useEffect(() => {
    const root = list.current;
    const row = root?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (root && row) revealRow(root, row);
  }, [active, regions.length]);
  if (regions.length === 1 && !assignment) {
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
    <section className="material-regions" data-help="Shift-click rows to assign several regions together. Drag a material onto a region in the model." aria-label="Material regions">
      <div className="material-columns">
        <span>Region</span>
        {caption && <span>{caption}</span>}
      </div>
      <div ref={list} className="material-list" data-inline={!!assignment}>
        {regions.map(region => {
          const study = assignment && {...assignment.study,
            lossless: !assignment.copies && (region.active ? assignment.study.lossless : region.id<0)};
          const library = study?.lossless ? lossless : compatible;
          return <div className="assignment-row" key={region.id}>
            <button
              type="button" {...drag(region)}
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
              {assignment ? null : !caption ? (
                region.active && <Check aria-hidden="true" />
              ) : (
                <small>{region.description}</small>
              )}
            </button>
            {assignment && study && <div className="material-choice">
              <span aria-hidden="true">{region.description}</span>
              <select data-native="true" aria-label={"Material for "+region.name}
                disabled={region.locked || (region.active && selected.some(r=>r.locked))}
                data-help={region.active && selected.length>1 ? "Assign to all selected regions." : assignment.copies
                  ? "Choose a compatible library material, template or region. Each region keeps its own values."
                  : "Choose a project or library material. Shared materials update together."}
                value={assignment.copies || (assignment.mixed && region.active) ? "" : region.material}
                onChange={event=>{
                  const option = event.currentTarget.selectedOptions[0];
                  const item = library?.[Number(option.dataset.reference)];
                  if(item) assignment.assign(region.id,item,study);
                  else assignment.change(region.id,event.currentTarget.value);
                }}>
                {(assignment.copies || (assignment.mixed && region.active)) &&
                  <option value="" disabled>{region.description}</option>}
                <optgroup label={assignment.copies ? "Copy material" : "Project materials"}>
                  {assignment.options.map(option=>{
                    if (option.source!==undefined && (option.source===region.id ||
                      (region.active && selected.some(r=>r.id===option.source)))) return null;
                    return <option key={option.id} value={option.id}>
                      {option.label===option.name ? option.name : option.label+" · "+option.name}
                    </option>;
                  })}
                </optgroup>
                {!!library?.length && <optgroup label="Material library">
                  {library.map((item,i)=><option key={i} data-reference={i} value={"library:"+i}>
                    {item.name}
                  </option>)}
                </optgroup>}
              </select>
            </div>}
          </div>;
        })}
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
            {(row.regions[region]?.coupling ?? row.coupling).map((value,i)=>value!==0 && <div key={i} className="metric">
              {rows[i].name} → {row.name}<b>{value}</b>
            </div>)}
          </div>
        );
      })}
    </section>
  );
}
