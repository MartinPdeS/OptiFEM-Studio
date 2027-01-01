import {useLayoutEffect, useRef} from "react";
import {Pause, RotateCcw} from "lucide-react";
import {clipSeconds, type MotionClock} from "./motion";

type Playback = {
  clock: MotionClock;
  rate: number;
  setRate: (rate:number)=>void;
  cycling: boolean;
  cycle: (playing:boolean)=>void;
  exporting: boolean;
};

export function MotionTransport({playback, pause=true,reset}: {playback:Playback; pause?:boolean;reset?:()=>void}) {
  const {clock,rate,setRate,cycle,cycling,exporting}=playback;
  const slider=useRef<HTMLInputElement>(null);
  useLayoutEffect(()=>clock.subscribe(seconds=>{
    if(slider.current) slider.current.value=String(seconds%clipSeconds);
  }),[clock]);
  return <div className="motion-transport">
    <button type="button" aria-label="Reset motion" disabled={exporting}
      onClick={()=>{cycle(false);reset?.();clock.seek(0)}}><RotateCcw/></button>
    <input type="range" ref={slider} aria-label="Motion position" min={0} max={clipSeconds} step="0.001"
      disabled={exporting} defaultValue={0} data-help="Drag to pause and inspect a position in the three-second preview."
      onChange={event=>{
        cycle(false);reset?.();
        clock.seek(Math.floor(clock.time/clipSeconds)*clipSeconds+Math.min(clipSeconds-.001,event.currentTarget.valueAsNumber));
      }}/>
    <select value={rate} aria-label="Playback speed" disabled={exporting}
      data-help="Changes preview and export speed. The simulation inputs stay unchanged."
      onChange={event=>setRate(Number(event.target.value))}>
      {[.25,.5,1,2].map(speed=><option key={speed} value={speed}>{speed}×</option>)}
    </select>
    {pause && cycling && <button aria-label="Pause motion" type="button" disabled={exporting}
      onClick={()=>cycle(false)}><Pause/></button>}
  </div>;
}
