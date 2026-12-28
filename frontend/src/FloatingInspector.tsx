import { InspectorToggle } from "../vendor/scientific-studio/components";
import { modeLabel } from "./modeLabel";
import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { Pin, PinOff, GripHorizontal } from "lucide-react";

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

export function FloatingInspector({panel,mode,open,toggle,children,count,limit,busy,left=false}:{
  panel:string;mode:string;open:boolean;toggle:()=>void;children:ReactNode;
  count?:number;limit?:number;busy:boolean;left?:boolean;
}) {
  const preference="studio.inspector."+panel;
  const widthKey=preference+".width";
  const [floating,setFloating]=useState(()=>localStorage.getItem(preference)==="floating");
  const fixed=!floating;
  const label=modeLabel(mode);
  const mesh=mode==="Mesh";
  const [presets,setPresets]=useState<HTMLDivElement|null>(null);
  const [local,setLocal]=useState<HTMLDivElement|null>(null);
  const box=useRef<HTMLDivElement>(null);
  const dragging=useRef(false);
  const storage="studio.float."+panel+"."+mode+(left?".left":"");
  const action=open?"Minimize panel":mesh?"Mesh settings":"Show panel";
  const control=<InspectorToggle panel={panel} open={open} toggle={toggle} label={action} left={left} shortcut="Shift+F"/>;
  useLayoutEffect(()=>{
    if (!fixed || !open) return;
    const host=box.current!.parentElement!;
    const saved=Number(localStorage.getItem(widthKey));
    if (Number.isFinite(saved) && saved>=270) host.style.setProperty("--pinned-width",saved+"px");
    return ()=>{host.style.removeProperty("--pinned-width")};
  },[fixed,open,widthKey]);
  useLayoutEffect(()=>{
    const node=box.current!,host=node.parentElement!;
    if (fixed) {
      for (const prop of ["left","right","top","width"]) node.style.removeProperty(prop);
      return;
    }
    const place=()=>{
      if(dragging.current || !open)return;
      const [x,y,width]=(localStorage.getItem(storage)??"").split(",").map(Number);
      if (width>0) node.style.width=width+"px";
      else node.style.removeProperty("width");
      if (Number.isFinite(x) && Number.isFinite(y)) {
        node.style.left=Math.max(left?0:27,Math.min(host.clientWidth-node.offsetWidth-(left?27:0),x))+"px";
        node.style.top=Math.max(0,Math.min(host.clientHeight-node.offsetHeight,y))+"px";
        node.style.right="auto";
      } else {
        for(const prop of ["left","right","top"])node.style.removeProperty(prop);
      }
    };
    place();
    const observer=new ResizeObserver(place);
    observer.observe(host);
    observer.observe(node);
    return ()=>observer.disconnect();
  },[storage,open,fixed]);
  function start(e:PointerEvent<HTMLDivElement>,resize=false){
    if((fixed && !resize) || e.button!==0 || (e.target as Element).closest("button"))return;
    const node=box.current!,host=node.parentElement!,handle=e.currentTarget;
    const {offsetLeft:x,offsetTop:y,offsetWidth:w}=node;
    handle.setPointerCapture(e.pointerId);
    dragging.current=true;
    handle.onpointermove=event=>{
      const dx=event.clientX-e.clientX,dy=event.clientY-e.clientY;
      if(fixed){
        const width=Math.max(270,Math.min(700,w+(left?dx:-dx)));
        host.style.setProperty("--pinned-width",width+"px");
        return;
      }
      if(resize)node.style.width=Math.max(270,Math.min(490,w+(left?dx:-dx)))+"px";
      const px=resize?left?x:x+w-node.offsetWidth:x+dx;
      const py=resize?y:y+dy;
      node.style.left=Math.max(left?0:27,Math.min(host.clientWidth-node.offsetWidth-(left?27:0),px))+"px";
      node.style.top=Math.max(0,Math.min(host.clientHeight-node.offsetHeight,py))+"px";
      node.style.right="auto";
    };
    handle.onlostpointercapture=()=>{
      dragging.current=false;
      handle.onpointermove=null;
      handle.onlostpointercapture=null;
      if(!node.offsetWidth)return;
      if(fixed) localStorage.setItem(widthKey,String(node.offsetWidth));
      else localStorage.setItem(storage,[node.offsetLeft,node.offsetTop,node.offsetWidth].join(","));
    };
  }
  return <Dock.Provider value={{presets,local,busy,compact:mesh&&!open}}>
    <div className="float-panel" data-fixed={fixed} data-left={left} ref={box} hidden={!open}>
      <div className="float-handle" onPointerDown={e=>start(e)} data-help={floating ? "Drag to move this inspector. Double-click to restore its position." : undefined}
        onDoubleClick={e=>{
          if(fixed || (e.target as Element).closest("button"))return;
          localStorage.removeItem(storage);
          for(const prop of ["left","right","top","width"])box.current!.style.removeProperty(prop);
        }}>
        {floating && <GripHorizontal/>}<strong>{label}</strong>
        <button type="button" aria-label={fixed?"Unpin sidebar":"Pin sidebar"}
          data-help={fixed?"Float the inspector to move it around the canvas.":"Fix the sidebar to the edge across all tabs."}
          onClick={()=>{
            localStorage.setItem(preference,fixed?"floating":"fixed");
            setFloating(fixed);
          }}>{fixed?<PinOff/>:<Pin/>}</button>
      </div>
      {open&&control}
      {mesh && count !== undefined ? <div className="panel-intro element-budget">
        <span>{count.toLocaleString("en-US")} {panel==="volume-panel"?"tetrahedra":"triangles"}</span>
        {!!limit && <>
          <span>Limit {limit.toLocaleString("en-US")}</span>
          <progress aria-label="Mesh budget" value={Math.min(count,limit)} max={limit}/>
        </>}
      </div> : mode!=="Results" && <div className="panel-intro">{({
        Geometry:panel==="section-panel"?"Set the domain and draw regions on the canvas.":"Select a solid to edit its size and position.",
        Physics:"Choose what to solve and how the boundaries behave.",
        Materials:panel==="section-panel"?"Select a region to assign or edit its material.":"Select a solid to assign or edit its material.",
        Mesh:"Check resolution around small features.",
        Study:"Set up one solve. Use Create study to compare designs.",
        Series:"Compare saved results."
      })[mode]}</div>}
      {children}
      <div className="float-resize" onPointerDown={e=>start(e,true)}
        data-help={fixed?"Drag to resize the sidebar. Double-click to restore its default width.":"Drag to resize this inspector."}
        onDoubleClick={fixed?()=>{
          localStorage.removeItem(widthKey);
          box.current!.parentElement!.style.removeProperty("--pinned-width");
        }:undefined}/>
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
