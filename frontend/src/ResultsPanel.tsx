import {createContext, useContext, useId, useState, type ReactNode} from "react";
import {createPortal} from "react-dom";
import "./resultsPanel.css";

const allTabs = ["Plot","Motion","Measure","Compare","Export"] as const;
type Tab = typeof allTabs[number];
type Slot = "studio" | "motion" | "field" | "overview" | "verdict" | "display" | "playback" | "plane" | "appearance" | "layers" | "measureTools" | "measure" | "compare" | "export";
type Targets = Partial<Record<Slot, HTMLElement | null>>;
const Dock = createContext<{targets:Targets; register:(key:Slot,node:HTMLElement|null)=>void}|null>(null);

// The renderer owns live controls such as the wavefield histogram. Mount
// them in the inspector without duplicating render state or GPU resources.
export function ResultsDock({active,children}:{active:boolean;children:ReactNode}) {
  const [targets,setTargets] = useState<Targets>({});
  return <Dock.Provider value={active ? {targets,register:(key,node)=>setTargets(old=>({...old,[key]:node}))} : null}>
    {children}
  </Dock.Provider>;
}

export function ResultSlot({name,children,enabled=true}:{name:Slot;children:ReactNode;enabled?:boolean}) {
  const dock=useContext(Dock);
  if (!dock || !enabled) return <>{children}</>;
  const target=dock.targets[name];
  return target ? createPortal(children,target) : null;
}

function Outlet({name}:{name:Slot}) {
  const dock=useContext(Dock);
  const [attach]=useState(()=>(node:HTMLDivElement|null)=>dock?.register(name,node));
  return <div className={"result-"+name} ref={attach}/>;
}

export function ResultsPanel({children,run,onMotion}:{children:ReactNode;run?:number;onMotion?:()=>void}) {
  const tabs=allTabs.filter(name=>name!=="Motion" || !!onMotion);
  const [selected,setSelected]=useState<Tab>("Plot");
  const tab=tabs.includes(selected)?selected:"Plot";
  const choose=(next:Tab)=>{
    if(next==="Motion")onMotion?.();
    setSelected(next);
  };
  const id=useId();
  return <div className="result-inspector">
    <header>
      <div className="results-caption"><strong>Results</strong>{run!==undefined && <span>Run {run}</span>}</div>
      <div role="tablist" aria-label="Results tools">
        {tabs.map((name,i)=><button type="button" key={name} id={id+name} role="tab" aria-selected={tab===name}
          aria-controls={id+name+"Panel"} tabIndex={tab===name?0:-1}
          onClick={()=>choose(name)} onKeyDown={e=>{
            const next=({ArrowRight:(i+1)%tabs.length,ArrowLeft:(i+tabs.length-1)%tabs.length,Home:0,End:tabs.length-1} as Record<string,number>)[e.key];
            if(next===undefined)return;
            e.preventDefault();
            choose(tabs[next]);
            document.getElementById(id+tabs[next])?.focus();
          }}>{name}</button>)}
      </div>
    </header>
    {tabs.map(name=><div role="tabpanel" key={name} aria-labelledby={id+name} id={id+name+"Panel"} hidden={tab!==name}>
      {name==="Measure" && <><Outlet name="overview"/><Outlet name="measureTools"/><Outlet name="verdict"/></>}
      {name==="Plot" ? <>
        <Outlet name="field"/>
        <Outlet name="display"/>
        <Outlet name="playback"/>
        <Outlet name="plane"/>
        <Outlet name="appearance"/>
        <Outlet name="layers"/>
        <Outlet name="studio"/>
        {children}
      </> : <Outlet name={name.toLowerCase() as Slot}/>}
    </div>)}
  </div>;
}
export function useResultsDock() { return !!useContext(Dock); }
