import { useState, type PointerEvent } from "react";
import type { Point } from "./model";
import { NumberBox } from "./controls";
import { validProfile, type Vec } from "./solid";

export function ProfileEditor({points,size,snap,commit,fail}:{
  points:Point[]; size:Vec; snap:boolean; commit:(next:Point[])=>void; fail:(message:string)=>void;
}) {
  const [drag,move]=useState<{index:number;points:Point[]}|null>(null);
  const [draft,draw]=useState<Point[]|null>(null);
  const [selected,select]=useState(0);
  const [orthogonal,lock]=useState(false);
  const index=Math.min(selected,points.length-1);
  const end=(index+1)%points.length;
  const dx=(points[end][0]-points[index][0])*size[0], dy=(points[end][1]-points[index][1])*size[1];
  const length=Math.hypot(dx,dy);
  const profile=draft ?? drag?.points ?? points;
  const apply=(next:Point[])=>{
    if (!validProfile(next)) return fail("Use 3–32 distinct vertices inside the sketch without crossing edges.");
    commit(next);
    draw(null);
  };
  function position(event:PointerEvent<SVGSVGElement>):Point {
    const transform=event.currentTarget.getScreenCTM()!;
    const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(transform.inverse());
    const precision=snap?10:10000;
    return [p.x,-p.y].map(v=>Math.max(-.5,Math.min(.5,Math.round(v*precision/100)/precision))) as Point;
  }
  function changed(vertex:number,point:Point) {
    const next=points.map(p=>[...p] as Point);
    next[vertex]=point;
    // Maintain existing axis-aligned edges along each connected chain.
    if(orthogonal)for(const axis of [0,1])for(const direction of [-1,1]){
      for(let offset=1;offset<points.length;offset++){
        const j=(vertex+points.length+direction*offset)%points.length;
        if(points[j][axis]!==points[vertex][axis])break;
        next[j][axis]=point[axis];
      }
    }
    return next;
  }
  return <section className="sketch-edit">
    <div className="spread">
      <strong>XY sketch</strong>
      {draft?<button onClick={()=>draw(null)}>Cancel</button>:<button onClick={()=>draw([])}>Redraw</button>}
    </div>
    <svg viewBox="-56 -56 112 112" className="profile-sketch" role="group" aria-label="XY footprint"
      style={{cursor:draft?"crosshair":undefined}}
      data-help={draft?"Click points in order. Select Close profile to extrude the outline.":"Drag a vertex or edit its distances from the center. Double-click an edge to split it. Right-click a vertex to remove it."}
      onPointerDown={event=>{
        if(!draft || event.button!==0 || draft.length===32)return;
        draw([...draft,position(event)]);
      }}
      onPointerMove={event=>{if(drag)move({...drag,points:changed(drag.index,position(event))})}}
      onPointerUp={()=>{if(drag && drag.points!==points) apply(drag.points);move(null)}}
      onPointerCancel={()=>move(null)} onLostPointerCapture={()=>move(null)}>
      <g transform="scale(1,-1)">
        {Array.from({length:11},(_,i)=><path key={i} d={"M-50 "+(i*10-50)+"h100 M"+(i*10-50)+" -50v100"}
          stroke="currentColor" opacity={i===5?.45:.15} strokeWidth=".4"/>)}
        <polygon points={profile.map(p=>p.map(v=>v*100).join(",")).join(" ")}
          fill={profile.length<3||validProfile(profile)?"currentColor":"#ef4444"} fillOpacity=".18" stroke="currentColor" strokeWidth=".8"/>
        {!draft && profile.map(([x,y],i)=>{
          const [u,v]=profile[(i+1)%profile.length];
          return <line key={i} x1={x*100} y1={y*100} x2={u*100} y2={v*100} stroke={i===index?"#ffa955":"transparent"} strokeWidth={i===index?1.5:5} onClick={()=>select(i)}
            onDoubleClick={()=>{apply([...profile.slice(0,i+1),[(x+u)/2,(y+v)/2],...profile.slice(i+1)]);select(i+1)}}/>;
        })}
        {profile.map(([x,y],i)=><circle key={i} cx={100*x} cy={100*y} r={profile.length>12?1.5:2.4}
          fill={!draft && i===index?"#ffa955":"currentColor"} onPointerDown={event=>{
            if(event.button!==0 || draft) return;
            event.currentTarget.ownerSVGElement!.setPointerCapture(event.pointerId);
            select(i); move({index:i,points});
          }}
          onContextMenu={event=>{event.preventDefault();if(!draft)apply(points.filter((_,k)=>k!==i))}}/>)}
      </g>
    </svg>
    {draft?<div className="spread">
      <button disabled={!draft.length} onClick={()=>draw(draft.slice(0,-1))}>Undo point</button>
      <button className="primary" disabled={!validProfile(draft)} onClick={()=>{apply(draft);select(0)}}>Close profile</button>
    </div>:<>
      <div className="spread">
        <span>Vertex {index+1} / {points.length}</span>
        <button aria-pressed={orthogonal} data-help="Keep horizontal and vertical edges aligned when moving a vertex." onClick={()=>lock(!orthogonal)}>Keep axes</button>
      </div>
      {["X","Y"].map((axis,i)=><NumberBox key={axis+index} label={"Vertex "+axis} shortLabel={axis} unit="µm"
        value={profile[index][i]*size[i]} min={-size[i]/2} max={size[i]/2}
        onChange={v=>{const point=[...points[index]] as Point;point[i]=v/size[i];apply(changed(index,point))}}/>)}
      <NumberBox label="Edge length" unit="µm" value={length} min={1e-8}
        help="Resize the highlighted edge from its first vertex along its current direction."
        onChange={v=>apply(changed(end,[points[index][0]+dx*v/(length*size[0]),points[index][1]+dy*v/(length*size[1])]))}/>
      <div className="spread">
        <button disabled={dx===0 || dy===0} onClick={()=>apply(changed(end,[points[end][0],points[index][1]]))}>Horizontal</button>
        <button disabled={dx===0 || dy===0} onClick={()=>apply(changed(end,[points[index][0],points[end][1]]))}>Vertical</button>
      </div>
    </>}
  </section>;
}
