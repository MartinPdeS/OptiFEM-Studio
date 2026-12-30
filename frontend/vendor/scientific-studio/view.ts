export const handleColors=["#ff737d","#4adead","#7cb8ff","#f9cb73"] as const;
type Hit = {point:number[], label?:string};
type Picker = {
  pick:(e:MouseEvent)=>Hit|undefined;
  project:(point:number[])=>number[];
  unit:string;
};
const pickers=new WeakMap<HTMLCanvasElement,Picker>();
export function registerPicker(canvas:HTMLCanvasElement,picker:Picker) {
  pickers.set(canvas,picker);
  return ()=>{pickers.delete(canvas)};
}

export function wheelInput(event:WheelEvent) {
  const pixels=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?window.innerHeight:1);
  const picker=pickers.get(event.target as HTMLCanvasElement);
  return {factor:Math.exp(-Math.max(-500,Math.min(500,pixels))*.001),point:picker?.pick(event)?.point};
}

export function planeDrag(e:PointerEvent,host:HTMLElement,normal:number[],position:number,
  rotate:(n:number[])=>void,move:(value:number)=>void) {
  e.stopPropagation();
  host.setPointerCapture(e.pointerId);
  const tilt=Math.asin(Math.max(-1,Math.min(1,normal[2])));
  const azimuth=Math.atan2(normal[1],normal[0]);
  const drag=(event:PointerEvent)=>{
    if(event.pointerId!==e.pointerId)return;
    const dy=(e.clientY-event.clientY)/host.clientHeight;
    if(e.altKey) {
      const az=azimuth+(event.clientX-e.clientX)*2*Math.PI/host.clientWidth;
      const t=Math.max(-Math.PI/2,Math.min(Math.PI/2,tilt+dy*Math.PI));
      rotate([Math.cos(az)*Math.cos(t),Math.sin(az)*Math.cos(t),Math.sin(t)]);
    } else move(Math.max(0,Math.min(1,position+dy)));
  };
  host.addEventListener("pointermove",drag);
  host.addEventListener("lostpointercapture",()=>host.removeEventListener("pointermove",drag),{once:true});
}

type Adapter<P,S>={
  owner:object; scope:string; pose:P; settings:S;
  restore:(pose:P,settings?:S)=>void;
  fit:()=>void;
  capture:(canvas:HTMLCanvasElement,edge:number)=>HTMLCanvasElement;
  refresh?:()=>void;
  plane?:boolean;
};
type History={past:string[],future:string[]};
const histories=new WeakMap<object,History>();

// Scope navigation to the active editor. Model undo never consumes camera changes.
export function bindView<P,S>(stage:HTMLElement,get:()=>Adapter<P,S>,host?:HTMLElement) {
  const root=stage.closest<HTMLElement>(".scientific-viewport")??stage;
  const eventHost=host??root;
  const controller=new AbortController();
  const signal=controller.signal;
  // Show the plane grip only while the user holds the drag modifier.
  const grip=document.createElement("span");
  grip.className="studio-plane-grip";
  const hideGrip=()=>grip.remove();
  stage.addEventListener("pointermove",e=>{
    if(!(e.shiftKey||e.altKey)||armed||!get().plane||!(e.target instanceof HTMLCanvasElement)){
      hideGrip();return;
    }
    const box=root.getBoundingClientRect();
    grip.style.left=e.clientX-box.left+12+"px";
    grip.style.top=e.clientY-box.top+10+"px";
    grip.textContent=e.altKey?"↻ Rotate plane":"↕ Move plane";
    if(!grip.isConnected)root.append(grip);
  },{signal,capture:true});
  stage.addEventListener("pointerleave",hideGrip,{signal});
  window.addEventListener("keyup",hideGrip,{signal});
  window.addEventListener("blur",hideGrip,{signal});
  const menu=document.createElement("div");
  menu.popover="auto";
  menu.className="studio-view-menu";
  menu.setAttribute("aria-label","View options");
  root.append(menu);
  let armed="",raf=0,consumed=false;
  const pending:Hit[]=[];
  let pinnedOwner:object|undefined,pinnedScope="";
  const status=document.createElement("button");
  status.className="studio-stop-recording";
  status.type="button";
  status.textContent="● Stop recording";
  status.onclick=()=>recorder?.stop();
  let recorder:MediaRecorder|undefined;
  const pins=new Set<{canvas:HTMLCanvasElement,point:number[],tag:HTMLElement,tool:string,unit:string}>();
  function clear(){
    armed="";pending.length=0;
    delete stage.dataset.picking;
    for(const pin of pins)pin.tag.remove();
    pins.clear();
    cancelAnimationFrame(raf);
  }
  function drawPins(){
    if(!stage.clientWidth||pinnedOwner!==get().owner||pinnedScope!==get().scope){clear();return}
    const rect=root.getBoundingClientRect();
    for(const pin of pins){
      const {canvas,tag,point}=pin;
      const picker=pickers.get(canvas);
      if(!root.contains(canvas)||!picker){tag.remove();pins.delete(pin);continue}
      const [x,y]=picker.project(point);
      const box=canvas.getBoundingClientRect();
      tag.hidden=!(x>=0&&y>=0&&x<box.width&&y<box.height);
      const left=box.left-rect.left+x+"px",top=box.top-rect.top+y+"px";
      if(tag.style.left!==left)tag.style.left=left;
      if(tag.style.top!==top)tag.style.top=top;
    }
    if(pins.size)raf=requestAnimationFrame(drawPins);
  }
  function history(owner:object){
    if(!histories.has(owner))histories.set(owner,{past:[],future:[]});
    return histories.get(owner)!;
  }
  let timer=0,origin:string|undefined,owner:object|undefined;
  function finish(){
    clearTimeout(timer);
    if(!origin)return;
    const v=get();
    if(origin && owner===v.owner && origin!==JSON.stringify(v.pose)){
      const h=history(v.owner);
      h.past.push(origin);
      if(h.past.length>60)h.past.shift();
      h.future.length=0;
    }
    origin=undefined;
  }
  function start(){
    const v=get();
    if(owner!==v.owner || !origin)origin=JSON.stringify(v.pose);
    owner=v.owner;
    clearTimeout(timer);
  }
  function settle(){clearTimeout(timer);timer=window.setTimeout(finish,420)}
  function step(back:boolean){
    finish();
    const v=get(),h=history(v.owner);
    const next=(back?h.past:h.future).pop();
    if(next){
      (back?h.future:h.past).push(JSON.stringify(v.pose));
      v.restore(JSON.parse(next));
    }
  }
  function fit(){finish();start();get().fit();settle()}
  function fullscreen(){
    if(document.fullscreenElement)void document.exitFullscreen();
    else void root.requestFullscreen();
  }
  stage.addEventListener("wheel",()=>{start();settle()},{signal,capture:true,passive:true});
  eventHost.addEventListener("pointerdown",e=>{
    if(!stage.clientWidth||menu.contains(e.target as Node))return;
    consumed=false;
    if(armed && e.target instanceof HTMLCanvasElement && e.button===0){
      e.preventDefault();e.stopPropagation();consumed=true;
      const canvas=e.target,picker=pickers.get(canvas),hit=picker?.pick(e);
      if(!picker||!hit)return;
      const tag=document.createElement("span");
      tag.className="studio-view-pin";
      let text=hit.label||hit.point.map(n=>+n.toPrecision(4)).join(", ")+" "+picker.unit;
      if(armed==="Note")text=prompt("Annotation",text)?.trim()||text;
      if(armed==="Distance" && pending.length)
        text=+Math.hypot(...hit.point.map((v,i)=>v-pending[0].point[i])).toPrecision(5)+" "+picker.unit;
      if(armed==="Angle"){
        if(pending.length<2)text=pending.length?"B · vertex":"A";
        else {
          const a=pending[0].point.map((v,i)=>v-pending[1].point[i]);
          const b=hit.point.map((v,i)=>v-pending[1].point[i]);
          const product=Math.hypot(...a)*Math.hypot(...b);
          const cosine=a.reduce((sum,v,i)=>sum+v*b[i],0)/product;
          text=Number.isFinite(cosine)?"∠ABC "+(Math.acos(Math.max(-1,Math.min(1,cosine)))*180/Math.PI).toFixed(2)+"°":"Undefined angle";
        }
      }
      tag.textContent=text;
      pinnedOwner=get().owner;pinnedScope=get().scope;
      root.append(tag);
      pins.add({canvas,point:hit.point,tag,tool:armed,unit:picker.unit});
      if(pins.size===1)drawPins();
      if((armed==="Distance"&&!pending.length)||(armed==="Angle"&&pending.length<2)){
        pending.push(hit);
        stage.dataset.picking=armed==="Distance"?"Distance endpoint":pending.length===1?"Angle vertex B":"Angle endpoint C";
      }
      else {armed="";pending.length=0;delete stage.dataset.picking}
      return;
    }
    finish();start();
  },{signal,capture:true});
  window.addEventListener("pointerup",()=>{if(origin)settle()},{signal,capture:true});
  window.addEventListener("pointercancel",finish,{signal});
  stage.addEventListener("click",e=>{if(consumed&&e.target instanceof HTMLCanvasElement){e.stopPropagation();consumed=false}},{signal,capture:true});

  function save(blob:Blob,name:string){
    const link=document.createElement("a");
    link.href=URL.createObjectURL(blob);
    link.download="view."+name;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  function output(format:string){
    const initial=get();
    const video=format==="video";
    const bounds=stage.getBoundingClientRect();
    const scale=(video?1440:3200)/Math.max(bounds.width,bounds.height);
    const out=document.createElement("canvas");
    out.width=2*Math.ceil(bounds.width*scale/2);
    out.height=2*Math.ceil(bounds.height*scale/2);
    const ctx=out.getContext("2d")!;
    ctx.scale(scale,scale);
    const paint=()=>{
      const v=get();
      v.refresh?.();
      ctx.fillStyle=document.documentElement.classList.contains("light")?"#ffffff":"#101112";
      ctx.fillRect(0,0,out.width,out.height);
      for(const canvas of stage.querySelectorAll("canvas")){
        const box=canvas.getBoundingClientRect();
        if(!box.width||!box.height||!canvas.width||!canvas.height||getComputedStyle(canvas).visibility==="hidden")continue;
        ctx.drawImage(v.capture(canvas,video?0:Math.round(box.width*scale)),box.left-bounds.left,box.top-bounds.top,box.width,box.height);
      }
      const labels=[];
      for(const {tag} of pins){
        if(tag.hidden)continue;
        const box=tag.getBoundingClientRect();
        const x=box.left-bounds.left,y=box.top-bounds.top+14;
        const text=tag.textContent||"";
        if(format==="svg"){
          const label=document.createElementNS("http://www.w3.org/2000/svg","text");
          label.setAttribute("x",String(x));label.setAttribute("y",String(y));
          label.textContent=text;
          labels.push(new XMLSerializer().serializeToString(label));
        }else{
          ctx.font="14px sans-serif";ctx.lineWidth=3;ctx.strokeStyle="#151515";ctx.fillStyle="#fff";
          ctx.strokeText(text,x,y);ctx.fillText(text,x,y);
        }
      }
      return labels;
    };
    const labels=paint();
    if(video){
      const stream=out.captureStream(24);
      const recording=new MediaRecorder(stream,{videoBitsPerSecond:8000000});
      recorder=recording;
      const chunks:Blob[]=[];
      recording.ondataavailable=e=>chunks.push(e.data);
      recording.start();root.append(status);
      const loop=setInterval(()=>{
        if(!stage.clientWidth||get().owner!==initial.owner||get().scope!==initial.scope){
          if(recording.state==="recording")recording.stop();
          return;
        }
        paint();
      },1000/24);
      const stop=setTimeout(()=>{if(recording.state!=="inactive")recording.stop()},60000);
      recording.onstop=()=>{
        clearInterval(loop);clearTimeout(stop);
        stream.getTracks().forEach(track=>track.stop());
        recorder=undefined;status.remove();
        save(new Blob(chunks,{type:recording.mimeType}),recording.mimeType.includes("mp4")?"mp4":"webm");
      };
    }else if(format==="svg"){
      const dims=' width="'+bounds.width+'" height="'+bounds.height+'"';
      save(new Blob(['<svg xmlns="http://www.w3.org/2000/svg"'+dims+'><image'+dims+' href="'+out.toDataURL()+'"/><g fill="white" stroke="#151515" stroke-width="3" paint-order="stroke" font-family="sans-serif" font-size="14">',...labels,'</g></svg>'],{type:"image/svg+xml"}),"svg");
    }else out.toBlob(blob=>{if(blob)save(blob,"png")});
  }
  function open(){
    if(menu.matches(":popover-open")){menu.hidePopover();return}
    finish();
    const v=get(),h=history(v.owner);
    menu.replaceChildren();
    function action(label:string,run:()=>void,disabled=false){
      const button=document.createElement("button");
      button.type="button";button.textContent=label;button.disabled=disabled;
      button.onclick=()=>{menu.hidePopover();run()};
      menu.append(button);
    }
    action("Fit selection   F",fit);
    if(document.fullscreenEnabled)action(document.fullscreenElement?"Exit presentation":"Present fullscreen",fullscreen);
    action("Previous view   [",()=>step(true),!h.past.length);
    action("Next view   ]",()=>step(false),!h.future.length);
    const key="studio.views.1."+v.scope;
    let saved:{name:string,pose:P,settings:S}[]=[];
    try {
      const entries=JSON.parse(localStorage.getItem(key)||"[]");
      if(Array.isArray(entries))saved=entries.filter(e=>typeof e?.name==="string"&&e.pose&&e.settings);
    } catch { /* Storage may be disabled for embedded workspaces. */ }
    action("Save view…",()=>{
      const name=prompt("Save camera and plot settings","View "+(saved.length+1))?.trim();
      if(!name)return;
      try{
        localStorage.setItem(key,JSON.stringify([...saved.filter(s=>s.name!==name),{name,pose:v.pose,settings:v.settings}]));
      }catch{alert("Could not save this view. Check browser storage permissions and available space.")}
    });
    const library=document.createElement("details");
    if(saved.length){
      const summary=document.createElement("summary");
      summary.textContent="Saved views ("+saved.length+")";
      library.append(summary);
      menu.append(library);
    }
    for(const entry of saved){
      action(entry.name,()=>{start();get().restore(entry.pose,entry.settings);settle()});
      library.append(menu.lastElementChild!);
      action("Delete "+entry.name,()=>localStorage.setItem(key,JSON.stringify(saved.filter(s=>s!==entry))));
      const remove=menu.lastElementChild!;
      remove.setAttribute("aria-label","Delete "+entry.name);
      remove.textContent="×";
      library.append(remove);
    }
    if([...stage.querySelectorAll("canvas")].some(c=>pickers.has(c))){
      for(const tool of ["Probe","Distance","Angle","Note"])action(tool,()=>{
        armed=tool;pending.length=0;stage.dataset.picking=tool;
      });
    }
    if(pins.size)action("Export probe coordinates",()=>{
      const rows=["Tool,X,Y,Z,Unit,Label"];
      for(const pin of pins){
        const [x,y,z]=pin.point;
        const label=(pin.tag.textContent??"").replaceAll('"','""').replace(/^(?=[=+@-])/,"'");
        rows.push([pin.tool,x,y,z??"",pin.unit,'"'+label+'"'].join(","));
      }
      save(new Blob([rows.join("\r\n")],{type:"text/csv"}),"csv");
    });
    if(pins.size||armed)action("Clear annotations",clear);
    action("Export PNG",()=>output("png"));
    action("Export SVG",()=>output("svg"));
    (menu.lastElementChild as HTMLElement).title="Rendered image with vector annotations";
    if(typeof MediaRecorder!=="undefined")action(recorder?"Stop and save video":"Record up to 60 s",()=>recorder?recorder.stop():output("video"));
    const rect=root.getBoundingClientRect();
    menu.style.top=Math.max(0,Math.min(innerHeight-320,rect.top+48))+"px";
    menu.style.left=Math.max(0,Math.min(innerWidth-300,rect.left+12))+"px";
    menu.showPopover();
    menu.querySelector("button")?.focus({preventScroll:true});
  }
  eventHost.addEventListener("studio-view-options",open,{signal});
  eventHost.addEventListener("click",e=>{
    if(stage.clientWidth&&e.shiftKey&&(e.target as Element).closest('[data-axis="iso"]')){
      e.stopPropagation();open();
    }
  },{capture:true,signal});
  eventHost.addEventListener("contextmenu",e=>{
    if(stage.clientWidth&&(e.target as Element).closest(".viewport-tools,.orientation-axes")){
      e.preventDefault();e.stopPropagation();open();
    }
  },{capture:true,signal});
  document.addEventListener("keydown",e=>{
    if(!stage.clientWidth||!stage.clientHeight||e.ctrlKey||e.metaKey||e.altKey||
       (e.target as Element).closest("input,textarea,select,[contenteditable=true]")||document.querySelector("dialog[open]"))return;
    if(e.key==="Escape"&&armed){armed="";pending.length=0;delete stage.dataset.picking;return}
    if(e.shiftKey&&e.key.toLowerCase()==="v")open();
    else if(!e.shiftKey&&e.key==="f")fit();
    else if(e.key==="["||e.key==="]")step(e.key==="[");
    else return;
    e.preventDefault();e.stopImmediatePropagation();
  },{signal,capture:true});
  return ()=>{
    controller.abort();hideGrip();clearTimeout(timer);clear();menu.remove();
    status.remove();
    if(recorder?.state==="recording")recorder.stop();
  };
}
