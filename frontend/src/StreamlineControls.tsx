import { Check, Choice, NumberBox } from "./controls";
import { InspectorCard } from "./InspectorCard";
import { formatQuantity } from "./quantities";
import type { SeedOptions } from "./streamlines";
import { streamlineColors } from "./streamlines";

export function StreamlineControls({settings, change, probes, planar, count, tubes, inline}:{
  settings:SeedOptions;
  change:(options:SeedOptions)=>void;
  probes:number;
  planar?:{peak:number;unit:string;name:string};
  count?:number;
  tubes?:boolean;
  inline?:boolean;
}) {
  const {source="domain",density=6,minimum=0,axis=0,position=.5,face=0} = settings;
  const faces = planar ? ["Left","Right","Bottom","Top"] : ["−X","+X","−Y","+Y","−Z","+Z"];
  const controls = <>
    <Choice label="Seed from" value={source}
      choices={{domain:"Whole domain",plane:planar?"Line":"Plane",boundary:planar?"Boundary edge":"Boundary face",probes:planar?"Probe":"Probes"}}
      onChange={v=>change({...settings,source:v as SeedOptions["source"]})}/>
    {!planar && source!=="probes" && <Check label={source==="domain"?"Favor strong vectors":"Weight by normal flux"}
      value={!!settings.weighted} onChange={weighted=>change({...settings,weighted})}
      help="Bias seed locations toward high magnitude or normal flow. Line spacing is qualitative."/>}
    {source==="boundary" && <Choice label={planar?"Seed edge":"Seed face"} value={String(face)}
      choices={Object.fromEntries(faces.map((name,i)=>[i,name]))}
      onChange={v=>change({...settings,face:+v})}/>}
    {source==="plane" && planar && <>
      <Choice label="Seed line" value={String(axis)} choices={{0:"Vertical",1:"Horizontal"}}
        onChange={v=>change({...settings,axis:+v})}/>
      <label>Position · {Math.round(position*100)}%
        <input aria-label="Seed line position" type="range" min={0} max={100} value={Math.round(position*100)}
          onChange={e=>change({...settings,position:+e.target.value/100})}/>
      </label>
    </>}
    {source==="probes" && !probes && <p>{planar?"Place a probe on the map in Probes.":"Place probes on a slice, then return to Streamlines."}</p>}
    {source!=="probes" && <Choice label="Line density" value={String(density)} choices={{4:"Low",6:"Medium",9:"High"}}
      onChange={v=>change({...settings,density:+v})}/>}
    <NumberBox label="Minimum magnitude" value={minimum*100} unit="%" min={0} max={100} fixedUnit
      help="Stop tracing below this percentage of the peak vector magnitude. Spacing is independent of field strength."
      onChange={v=>change({...settings,minimum:v/100})}/>
    {planar && <>
      <Check label="Animate direction" value={settings.animate ?? !matchMedia("(prefers-reduced-motion: reduce)").matches}
        onChange={animate=>change({...settings,animate})}/>
      <div className="metric">{planar.name}<b>0 – {formatQuantity(planar.peak,planar.unit,3)}</b></div>
      <div style={{height:6,borderRadius:3,background:"linear-gradient(90deg,"+streamlineColors.join(",")+")"}}/>
    </>}
    {tubes && <Check label="Fade distant lines" value={settings.depthFade!==false}
      onChange={depthFade=>change({...settings,depthFade})}/>}
    {source==="domain" && !settings.weighted && <small>Spacing shows coverage.{(planar || tubes) && " Color shows magnitude."}</small>}
  </>;
  return inline ? controls : <InspectorCard key={String(tubes)} expanded={false} title="Streamlines" className="group stream-settings"
    status={count===undefined ? undefined : count+" paths"}>
    {controls}
  </InspectorCard>;
}
