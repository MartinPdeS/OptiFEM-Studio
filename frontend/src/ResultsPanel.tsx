import {ChartSpline, Ruler, Copy, Download, Film} from "lucide-react";
import {Dock, type Slot, type Targets} from "./resultsDock";
import {useContext, useId, useState, type ReactNode} from "react";
import {createPortal} from "react-dom";
import "./resultsPanel.css";

const allTabs = ["Plot","Measure","Compare","Motion","Export"] as const;
const icons = {Plot: ChartSpline, Measure: Ruler, Compare: Copy, Motion: Film, Export: Download};
type Tab = typeof allTabs[number];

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

export function PlotChoice({label, active, help, unavailable, icon, select}: {
  label: string;
  active?: boolean;
  help?: string;
  unavailable?: string;
  icon: ReactNode;
  select?: () => void;
}) {
  const hint = unavailable || help;
  return <button type="button" aria-label={label} aria-pressed={!!active}
    disabled={!!unavailable} title={hint} data-help={hint} onClick={select}>
    {icon}<span>{label}</span>
  </button>;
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
        {tabs.map((name,i)=>{const Icon=icons[name]; return <button type="button" key={name} id={id+name} role="tab" aria-label={name} title={name} data-tool={name} aria-selected={tab===name}
          aria-controls={id+name+"Panel"} tabIndex={tab===name?0:-1}
          onClick={()=>choose(name)} onKeyDown={e=>{
            const next=({ArrowRight:(i+1)%tabs.length,ArrowLeft:(i+tabs.length-1)%tabs.length,Home:0,End:tabs.length-1} as Record<string,number>)[e.key];
            if(next===undefined)return;
            e.preventDefault();
            choose(tabs[next]);
            document.getElementById(id+tabs[next])?.focus();
          }}><Icon size={15}/><span>{name}</span></button>})}
      </div>
    </header>
    {tabs.map(name=><div role="tabpanel" className={name==="Plot"?"plot-inspector":undefined} key={name} aria-labelledby={id+name} id={id+name+"Panel"} hidden={tab!==name}>
      {name==="Measure" && <><Outlet name="overview"/><Outlet name="measureTools"/><Outlet name="verdict"/></>}
      {name==="Plot" ? <>
        <div className="plot-toolbar"><strong>Plot type</strong><Outlet name="reset"/></div>
        <Outlet name="display"/>
        <Outlet name="field"/>
        <Outlet name="overlays"/>
        <Outlet name="playback"/>
        <Outlet name="plane"/>
        <Outlet name="appearance"/>
        <Outlet name="layers"/>
        {children}
        <Outlet name="studio"/>
      </> : <Outlet name={name.toLowerCase() as Slot}/>}
    </div>)}
  </div>;
}
