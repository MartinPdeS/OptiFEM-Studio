import { bindInspectorResize, InspectorToggle } from "../vendor/scientific-studio/components";
import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const Dock = createContext<{ presets: HTMLElement | null; local: HTMLElement | null; busy:boolean; compact:boolean } | null>(null);

// The same controls move between the inspector and canvas. Keep a single
// editing path so hotkeys, validation and solver locks apply in both places.
export function MeshSlot({children, presets=false, busy=false}: {children:ReactNode; presets?:boolean; busy?:boolean}) {
  const dock = useContext(Dock);
  const target = presets ? dock?.presets : dock?.compact && dock.local;
  return target ? createPortal(<fieldset disabled={busy||dock?.busy}>{children}</fieldset>, target) : <>{children}</>;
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
    localStorage.setItem(prefix + "." + group, next ? "open" : "closed");
    setVisible(previous => ({...previous, [group]:next}));
  }
  return [open,change] as const;
}

export function StudioInspector({panel,mode,open,toggle,children,count,limit,busy,left=false}:{
  panel:string;mode:string;open:boolean;toggle:()=>void;children:ReactNode;
  count?:number;limit?:number;busy:boolean;left?:boolean;
}) {
  const widthKey="studio.inspector."+panel+".width";
  const mesh=mode==="Mesh";
  const [presets,setPresets]=useState<HTMLDivElement|null>(null);
  const [local,setLocal]=useState<HTMLDivElement|null>(null);
  const box=useRef<HTMLDivElement>(null);
  const edge=useRef<HTMLDivElement>(null);
  const action=open?"Minimize panel":mesh?"Mesh settings":"Show panel";
  const control=<InspectorToggle panel={panel} open={open} toggle={toggle} label={action} left={left} shortcut="Shift+F"/>;
  useLayoutEffect(()=>{
    if (open) return bindInspectorResize(edge.current!,box.current!,box.current!.parentElement!,widthKey);
  },[open,widthKey]);
  return <Dock.Provider value={{presets,local,busy,compact:mesh&&!open}}>
    <div className="studio-inspector" data-left={left} ref={box} hidden={!open}>
      {open&&control}
      {mesh && count !== undefined ? <div className="panel-intro element-budget">
        <span>{count.toLocaleString("en-US")} {panel==="volume-panel"?"tetrahedra":"triangles"}</span>
        {!!limit && <>
          <span>Limit {limit.toLocaleString("en-US")}</span>
          <progress aria-label="Mesh budget" value={Math.min(count,limit)} max={limit}/>
        </>}
      </div> : null}
      {children}
      <div className="inspector-resize" ref={edge}
        data-help="Drag to resize the sidebar. Double-click to restore its default width."/>
    </div>
    {!open && control}
    {!open && mesh && <div className="float-reopen" data-left={left}>
      {count===undefined && <div className="float-budget">{busy?"Building mesh…":"Geometry preview"}</div>}
      {count!==undefined && <div className="float-budget" data-help="Total elements including absorbing layers where present. Open Mesh settings for sizing and quality.">
        {limit?<progress aria-label="Mesh budget" value={count} max={limit}/>:null}
        {count.toLocaleString("en-US")}{limit?" / "+limit.toLocaleString("en-US"):""} {panel==="volume-panel"?"tetrahedra":"triangles"}
      </div>}
    </div>}
    {mesh&&<><div className="mesh-dock" ref={setPresets}/><div className="mesh-local" ref={setLocal}/></>}
  </Dock.Provider>
}
