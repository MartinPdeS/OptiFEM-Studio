import { SelectionSummary } from "./StudioControls";
import { modeLabel, workspaces } from "./modeLabel";
import { bindInspectorResize, InspectorToggle } from "../vendor/scientific-studio/components";
import { focusSetting } from "./diagnostics";
import { ChevronRight, Plus } from "lucide-react";
import studyLimits from "../../optifem_studio/limits.json";
import { createContext, useMemo, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const Dock = createContext<{ presets: HTMLElement | null; local: HTMLElement | null; busy:boolean; compact:boolean } | null>(null);

// The same controls move between the inspector and canvas. Keep a single
// editing path so hotkeys, validation and solver locks apply in both places.
export function MeshSlot({children, presets=false, busy=false}: {children:ReactNode; presets?:boolean; busy?:boolean}) {
  const dock = useContext(Dock);
  const target = presets ? dock?.presets : dock?.local;
  return target ? createPortal(<fieldset disabled={busy||dock?.busy}>{children}</fieldset>, target) : <>{children}</>;
}

export function LocalRefinement({items, selected, select, children}: {
  items: {name:string}[]; selected:number; select:(index:number)=>void; children:ReactNode;
}) {
  const compact = useContext(Dock)?.compact;
  const [choosing, choose] = useState(false);
  if (!items.length || (compact && !items[selected])) return null;
  return <MeshSlot>
    {!compact && <>
      <div className="mesh-section-title">Local refinement
        <button type="button" aria-label="Choose a region" aria-expanded={choosing}
          onClick={()=>choose(!choosing)}><Plus size={16}/></button>
      </div>
      {choosing ? <select aria-label="Refinement region" data-native="true" value={selected}
        onChange={event=>{select(Number(event.target.value));choose(false)}}>
        <option value={-1}>Select a region</option>
        {items.map((item,i)=><option value={i} key={i}>{item.name}</option>)}
      </select> : !items[selected] && <small>Select a region in the model</small>}
    </>}
    {children}
  </MeshSlot>;
}

export function usePanelState(dimension:string, mode:string) {
  const prefix = "studio.panel." + dimension;
  const [visible, setVisible] = useState(() => ({
    main: localStorage.getItem(prefix + ".main") !== "closed",
    mesh: localStorage.getItem(prefix + ".mesh") !== "closed",
  }));
  const open = mode === "Mesh" ? visible.mesh : visible.main;
  function change(next:boolean, destination=mode) {
    const group = destination === "Mesh" ? "mesh" : "main";
    if (visible[group] === next) return;
    localStorage.setItem(prefix + "." + group, next ? "open" : "closed");
    setVisible(previous => ({...previous, [group]:next}));
  }
  return [open,change] as const;
}

export function StudioInspector({navigate,panel,mode,open,toggle,children,count,limit,ratios,ram,limitReason,busy,left=false,meshHint,selection}:{
  navigate:(mode:"Geometry"|"Materials"|"Mesh"|"Study")=>void;
  panel:string;mode:string;open:boolean;toggle:()=>void;children:ReactNode;
  selection?:ReactNode;meshHint?:string;count?:number;limit?:number;ratios?:readonly number[];ram?:number;limitReason?:string;busy:boolean;left?:boolean;
}) {
  const widthKey="studio.inspector."+panel+".width";
  const mesh=mode==="Mesh";
  const workspace=workspaces.find(item=>item.editors.some(name=>name===mode));
  const [presets,setPresets]=useState<HTMLDivElement|null>(null);
  const [local,setLocal]=useState<HTMLDivElement|null>(null);
  const poor=useMemo(()=>mesh ? ratios?.reduce((total,q)=>total+Number(q<studyLimits.poorQuality),0) : undefined,[mesh,ratios]);
  const box=useRef<HTMLDivElement>(null);
  const edge=useRef<HTMLDivElement>(null);
  const action=open?"Minimize panel":mesh?"Mesh settings":"Show panel";
  const control=<InspectorToggle panel={panel} open={open} toggle={toggle} label={action} left={left} shortcut="Shift+F"/>;
  useLayoutEffect(()=>{
    if (!open) return;
    const panel=box.current!, handle=edge.current!;
    const unbind=bindInspectorResize(handle,panel,panel.parentElement!,widthKey);
    const observer=new ResizeObserver(()=>handle.setAttribute("aria-valuenow",String(panel.offsetWidth)));
    observer.observe(panel);
    return ()=>{observer.disconnect();unbind()};
  },[open,widthKey]);
  return <Dock.Provider value={{presets,local,busy,compact:mesh&&!open}}>
    <div className="studio-inspector" data-left={left} ref={box} data-mode={mode} hidden={!open}>
      {open&&control}
      {mode!=="Results" && <SelectionSummary title={workspace?.title??modeLabel(mode)} selection={selection}/>}
      {workspace?.editors.length===2&&<div className="workspace-sections" role="group" aria-label={workspace.title+" tools"}>
        {workspace.editors.map(name=><button type="button" key={name} aria-pressed={name===mode}
          onClick={()=>{if(mode!==name)navigate(name)}}>{modeLabel(name)}</button>)}
      </div>}
      {mesh && <div className="mesh-main">
        <div className="mesh-primary" ref={open ? setPresets : undefined}/>
        <div className="mesh-context" ref={open ? setLocal : undefined}/>
        <details className="mesh-advanced">
          <summary>Advanced <ChevronRight size={16}/></summary>
          {children}
        </details>
      </div>}
      {mesh && <div className="element-budget mesh-footer">
        <span>{count === undefined ? (busy ? "Building mesh…" : meshHint ?? "Mesh unavailable") :
          count.toLocaleString("en-US") + (panel==="volume-panel" ? " tetrahedra" : " triangles")}</span>
        {poor !== undefined && <button className={poor ? "warn" : "good"} aria-label="Inspect mesh quality"
          data-help="Inspect element quality and the distribution of poor elements."
          onClick={()=>focusSetting(panel,"Mesh quality")}>● {poor.toLocaleString("en-US")} poor</button>}
        {limit && count !== undefined ? <>
          <progress aria-label="Mesh budget" value={Math.min(count,limit)} max={limit}/>
          <span>Limit {limit.toLocaleString("en-US")}</span>
        </> : null}
        {ram !== undefined && <button aria-label="Edit RAM share" data-help="Adjust the available RAM share."
          onClick={()=>focusSetting(panel,"Available RAM share")}>RAM {ram}% <ChevronRight size={13}/></button>}
        {limitReason && limitReason !== "available RAM" && <small>Limited by {limitReason}</small>}
      </div>}
      {!mesh && children}
      <div className="inspector-resize" ref={edge}
        tabIndex={0} role="separator" aria-label="Inspector width" aria-orientation="vertical"
        aria-valuemin={270} aria-valuemax={700} aria-valuenow={Number(localStorage.getItem(widthKey)) || 325}
        onKeyDown={event=>{
          if (!box.current || !["ArrowLeft","ArrowRight","Home"].includes(event.key)) return;
          event.preventDefault();
          event.stopPropagation();
          const style=box.current.parentElement!.style;
          if (event.key==="Home") {
            style.removeProperty("--inspector-width");
            localStorage.removeItem(widthKey);
          } else {
            const step=(event.key==="ArrowLeft")!==left ? 16 : -16;
            const width=Math.max(270,Math.min(700,box.current.offsetWidth+step));
            style.setProperty("--inspector-width",width+"px");
            localStorage.setItem(widthKey,String(width));
          }
        }}
        data-help="Drag or use arrow keys to resize. Double-click or press Home to reset."/>
    </div>
    {!open && control}
    {!open && mesh && <div className="float-reopen" data-left={left}>
      {count===undefined && <div className="float-budget">{busy?"Building mesh…":"Geometry preview"}</div>}
      {count!==undefined && <div className="float-budget" data-help="Total elements including absorbing layers where present. Open Mesh settings for sizing and quality.">
        {limit?<progress aria-label="Mesh budget" value={count} max={limit}/>:null}
        {count.toLocaleString("en-US")}{limit?" / "+limit.toLocaleString("en-US"):""} {panel==="volume-panel"?"tetrahedra":"triangles"}
      </div>}
    </div>}
    {mesh&&!open&&<><div className="mesh-dock" ref={setPresets}/><div className="mesh-local" ref={setLocal}/></>}
  </Dock.Provider>
}
