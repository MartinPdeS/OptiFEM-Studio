import { useState } from "react";
import type { Point } from "./model";
import { validProfile } from "./solid";

export function ProfileEditor({points,snap,commit,fail}:{
  points:Point[]; snap:boolean; commit:(next:Point[])=>void; fail:(message:string)=>void;
}) {
  const [drag,move]=useState<{index:number;points:Point[]}|null>(null);
  const profile=drag?.points ?? points;
  const apply=(next:Point[])=>{
    if (validProfile(next)) commit(next);
    else fail("Use 3–32 distinct vertices. Keep the outline inside the square and avoid crossing edges.");
  };
  return <>
    <svg viewBox="-56 -56 112 112" className="profile-sketch" role="group" aria-label="XY footprint"
      data-help="Drag a vertex. Double-click an edge to split it. Right-click a vertex to remove it. Snap uses tenths of the width and height."
      onPointerMove={event=>{
        if (!drag) return;
        const transform=event.currentTarget.getScreenCTM();
        if (!transform) return;
        const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(transform.inverse());
        const precision=snap?10:10000;
        const next=points.slice();
        next[drag.index]=[p.x,-p.y].map(v=>Math.max(-.5,Math.min(.5,Math.round(v*precision/100)/precision))) as Point;
        move({...drag,points:next});
      }}
      onPointerUp={()=>{if(drag && drag.points!==points) apply(drag.points);move(null)}}
      onPointerCancel={()=>move(null)} onLostPointerCapture={()=>move(null)}>
      <g transform="scale(1,-1)">
        {Array.from({length:11},(_,i)=><path key={i} d={"M-50 "+(i*10-50)+"h100 M"+(i*10-50)+" -50v100"}
          stroke="currentColor" opacity={i===5?.45:.15} strokeWidth=".4"/>)}
        <polygon points={profile.map(p=>p.map(v=>v*100).join(",")).join(" ")}
          fill={validProfile(profile)?"currentColor":"#ef4444"} fillOpacity=".18" stroke="currentColor" strokeWidth=".8"/>
        {profile.map(([x,y],i)=>{
          const [u,v]=profile[(i+1)%profile.length];
          return <line key={i} x1={x*100} y1={y*100} x2={u*100} y2={v*100} stroke="transparent" strokeWidth="5"
            onDoubleClick={()=>apply([...profile.slice(0,i+1),[(x+u)/2,(y+v)/2],...profile.slice(i+1)])}/>;
        })}
        {profile.map(([x,y],index)=><circle key={index} cx={100*x} cy={100*y} r={profile.length>12?1.5:2.4}
          fill="currentColor" onPointerDown={event=>{
            if(event.button!==0) return;
            event.currentTarget.ownerSVGElement!.setPointerCapture(event.pointerId);
            move({index,points});
          }}
          onContextMenu={event=>{event.preventDefault();apply(points.filter((_,i)=>i!==index))}}/>)}
      </g>
    </svg>
    <details><summary>Normalized XY coordinates</summary>
      <textarea aria-label="Footprint coordinates" key={JSON.stringify(points)}
        defaultValue={points.map(pt=>pt.join(", ")).join("\n")}
        onBlur={event=>{const rows=event.target.value.trim().split("\n").map(row=>row.split(",").map(value=>value.trim()?Number(value):NaN));
          if (JSON.stringify(rows)!==JSON.stringify(points)) apply(rows as Point[]);}}/>
    </details>
  </>;
}
