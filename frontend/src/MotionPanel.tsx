import { useLayoutEffect, useRef } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Check } from "./controls";
import { numeric } from "./model";
import { clipSeconds, deformationFraction, drivenShaft, rotorState, type MotionClock } from "./motion";
import { MotionTransport } from "./MotionControls";
import type { useVolumeWorkspace } from "./volume";

type State = ReturnType<typeof useVolumeWorkspace>["VolumeAnalysis"];

function StartupCurve({rpm,tau}:{rpm:number;tau:number}) {
  const ticks=[0,1,2,3,4];
  const curve=Array.from({length:101},(_,i)=>
    (i?"L":"M")+(52+i*2.34)+","+(157+130*Math.expm1(-i/20))).join(" ");
  return <svg className="startup-curve" role="img" aria-label="Rotor speed from rest over five time constants" viewBox="0 0 310 201">
    <text x="52" y="17">rpm</text>
    <text x="286" y="17" textAnchor="end" fill="var(--ink)">{numeric(rpm,5)} rpm</text>
    <path d="M52 27H286" stroke="currentColor" strokeDasharray="3 4"/>
    <path d="M52 27V157H286" stroke="currentColor" fill="none"/>
    {ticks.map(i=><g key={i}>
      <text x="46" y={161-32.5*i} textAnchor="end">{numeric(rpm*i/4,3)}</text>
      <text x={52+58.5*i} y="174" textAnchor="middle">{numeric(tau*5*i/4,3)}</text>
    </g>)}
    <path d={curve} stroke="var(--blue)" strokeWidth="2.5" fill="none"/>
    <text x="169" y="193" textAnchor="middle">Time (s)</text>
  </svg>;
}

export function MotionPanel({state,scale,shape}:{state:State;scale:string;shape:string}) {
  const {run,heldAngle,setHeldAngle,playback,modalPlayback,stageRows,movingAir}=state;
  const {clock,cycle,cycling,exporting}=playback;
  const rotor=run?.data.rotor;
  const statorOnly=rotor?.stator && stageRows==="stator";
  const shaft=drivenShaft(rotor) && !statorOnly;
  const startup=shaft && rotor?.motion==="torque";
  const speed=useRef<HTMLElement>(null);
  const angle=useRef<HTMLInputElement>(null);
  const slider=useRef<HTMLInputElement>(null);
  const holdFlow=!!rotor?.stator && heldAngle!==undefined;
  useLayoutEffect(()=>clock.subscribe(time=>{
    if(!rotor)return;
    const pose=rotorState(time,rotor);
    if(speed.current)speed.current.textContent=numeric(pose.rpm,5)+" rpm";
    const degrees=((heldAngle??pose.angle)*180/Math.PI%360).toFixed(1);
    if(angle.current && angle.current!==document.activeElement)angle.current.value=degrees;
    if(slider.current)slider.current.value=degrees;
  }),[clock,rotor,heldAngle,shaft]);
  const action=run?.data.driveFrequency?"response":modalPlayback?"mode":shaft && !holdFlow?(startup?"rotor startup":"rotor"):movingAir?"airflow":"scene";
  const playable=(shaft && !holdFlow) || modalPlayback || state.rotorPlayback;
  return <div className="shaft-panel">
    <div className="motion-heading"><strong>{run?.data.driveFrequency?("Harmonic response · "+numeric(run.data.driveFrequency,5)+" Hz"):modalPlayback?"Mode shape":statorOnly?"Stator flow":startup?"Rotor startup":"Rotor motion"}</strong>
      {shaft && <strong ref={speed} aria-label="Current shaft speed" data-help={startup
        ? "Speed at the current startup time. The stress field uses the final equilibrium speed throughout playback."
        : "Physical shaft speed used in the solve. Change shaft speed in Physics and solve again to update the loads."}/>}
    </div>
    {startup && rotor.timeConstant && <>
      <StartupCurve rpm={rotor.rpm} tau={rotor.timeConstant}/>
      <div className="shaft-row" data-help="Time from rest to 95% of equilibrium speed, about three shaft time constants. The preview stretches this time for inspection.">Time to 95% <span>{numeric(-Math.log(.05)*rotor.timeConstant,3)} s</span></div>
    </>}
    {rotor && !shaft && !statorOnly && <span>Stationary · 0 rpm</span>}
    {playable && <>
      <div className="shaft-transport">
      <div className="deformation-controls">
        <button type="button" disabled={exporting} onClick={()=>{
          if(!cycling && !holdFlow)setHeldAngle(undefined);
          cycle(!cycling);
        }}>
          {cycling?<Pause/>:<Play/>}{cycling?"Pause ":"Play "}{action}
        </button>
      </div>
      <MotionTransport playback={playback} pause={false} reset={()=>{if(!holdFlow)setHeldAngle(undefined)}}/>
      </div>
      {rotor && <small>{rotor.motion==="prescribed"?"Prescribed speed":"From rest"} · 1/{(rotor.slowdown??2000)/playback.rate} playback</small>}
    </>}
    {shaft && rotor && <div className="angle-controls" data-help="Inspect a fixed orientation from 0 to 360°. This pauses rotation for viewing and leaves the solved speed, loads and stresses unchanged.">
      <div className="shaft-row">
        <label htmlFor="inspect-angle">Inspect angle</label>
        <div><input id="inspect-angle" type="number" min="0" max="360" step="0.1" ref={angle}
          onFocus={()=>cycle(false)}
          onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur()}}
          onBlur={e=>{
            const value=e.currentTarget.valueAsNumber;
            const degrees=Number.isFinite(value)?Math.min(360,Math.max(0,value)):Number(slider.current?.value);
            e.currentTarget.value=degrees.toFixed(1);
            setHeldAngle(degrees*Math.PI/180);
          }}/>°</div>
        <button type="button" aria-label="Use reference angle" data-help="Pause at 0° to compare the rotor with its reference orientation. The physical speed stays unchanged." onClick={()=>{cycle(false);setHeldAngle(0)}}><RotateCcw/></button>
      </div>
      <input type="range" ref={slider} aria-label="Rotor angle" min="0" max="360" step="0.1"
        onChange={e=>{cycle(false);setHeldAngle(e.currentTarget.valueAsNumber*Math.PI/180)}}/>
      {rotor.stator && <Check label="Hold rotor still" help="Freeze the displayed rotor while airflow continues. To analyze a stationary shaft, set Prescribed speed to 0 rpm and solve again." value={heldAngle!==undefined}
        onChange={hold=>setHeldAngle(hold?rotorState(clock.time,rotor).angle:undefined)}/>}
    </div>}
    {!statorOnly && <div className="motion-heading"><strong>Deformation</strong><span>{shape} · {scale}</span></div>}
    {rotor && !statorOnly && <small>{rotor.motion==="torque"?"Equilibrium":"Prescribed speed"} · {numeric(rotor.rpm,5)} rpm
      {rotor.startingTorque!==undefined && <> · Starting torque {numeric(rotor.startingTorque,4)} N·m</>}
      {rotor.power!==undefined && <> · {numeric(rotor.power,4)} kW</>}
    </small>}
  </div>;
}

export function ShapePreview({clock, playing, play, disabled}:{
  clock:MotionClock; playing:boolean; play:(value:boolean)=>void; disabled:boolean;
}) {
  const slider=useRef<HTMLInputElement>(null);
  const percent=useRef<HTMLSpanElement>(null);
  useLayoutEffect(()=>clock.subscribe(seconds=>{
    const value=Math.round(100*deformationFraction(seconds));
    if(slider.current)slider.current.value=String(value);
    if(percent.current)percent.current.textContent=value+"%";
  }),[clock]);
  return <div className="shape-preview">
    <div className="motion-heading"><strong>Shape preview</strong><span ref={percent}/></div>
    <input type="range" min="0" max="100" defaultValue={Math.round(100*deformationFraction(clock.time))} aria-label="Displayed deformation percentage"
      disabled={disabled} onChange={event=>{
        play(false);
        clock.seek(Math.acos(event.currentTarget.valueAsNumber/50-1)*clipSeconds/(2*Math.PI));
      }}/>
    <div className="deformation-controls">
      <button type="button" disabled={disabled} onClick={()=>play(!playing)}>
        {playing?<Pause/>:<Play/>}{playing?"Pause":"Play"} deformation
      </button>
      <button type="button" disabled={disabled} aria-label="Reset deformation" data-help="Return to 100% of the displayed displacement."
        onClick={()=>{play(false);clock.seek(0)}}><RotateCcw/></button>
    </div>
    <small>Preview 0–100% of the scaled displacement. Stress and probe values stay fixed.</small>
  </div>;
}
