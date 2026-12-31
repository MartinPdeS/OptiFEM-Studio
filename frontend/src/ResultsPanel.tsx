import {createContext, useContext, useId, useState, type ReactNode} from "react";
import {createPortal} from "react-dom";
import "./resultsPanel.css";

const tabs = ["Plot","Measure","Compare","Export"] as const;
type Tab = typeof tabs[number];
type Slot = "field" | "overview" | "verdict" | "display" | "playback" | "plane" | "appearance" | "layers" | "measureTools" | "measure" | "compare" | "export";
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

export function ResultsPanel({children}:{children:ReactNode}) {
  const [tab,choose]=useState<Tab>("Plot");
  const id=useId();
  return <div className="result-inspector">
    <header>
      <strong>Results</strong>
      <div role="tablist" aria-label="Results tools">
        {tabs.map((name,i)=><button type="button" key={name} id={id+name} role="tab" aria-selected={tab===name}
          aria-controls={id+name+"Panel"} tabIndex={tab===name?0:-1}
          onClick={()=>choose(name)} onKeyDown={e=>{
            const next=({ArrowRight:(i+1)%4,ArrowLeft:(i+3)%4,Home:0,End:3} as Record<string,number>)[e.key];
            if(next===undefined)return;
            e.preventDefault();
            choose(tabs[next]);
            document.getElementById(id+tabs[next])?.focus();
          }}>{name}</button>)}
      </div>
    </header>
    {tabs.map(name=><div role="tabpanel" key={name} aria-labelledby={id+name} id={id+name+"Panel"} hidden={tab!==name}>
      {name==="Measure" && <><Outlet name="measureTools"/><Outlet name="verdict"/></>}
      {name==="Plot" ? <>
        <Outlet name="field"/>
        <Outlet name="display"/>
        <Outlet name="playback"/>
        <Outlet name="plane"/>
        <Outlet name="overview"/>
        <Outlet name="appearance"/>
        <Outlet name="layers"/>
        {children}
      </> : <Outlet name={name.toLowerCase() as Slot}/>}
    </div>)}
  </div>;
}
export function useResultsDock() { return !!useContext(Dock); }
