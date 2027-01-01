import {useState} from "react";
import {Plus, Trash2} from "lucide-react";

export function LibraryRows<T extends {name:string}>({label,rows,store,capture,apply,busy,help}:{
  label:string;rows:T[];store:(rows:T[])=>void;capture?:(name:string)=>T;
  apply:(row:T)=>void;busy:boolean;help:string;
}) {
  const [name,type]=useState("");
  const [error,report]=useState("");
  const title=name.trim();
  const valid=title && !rows.some(row=>row.name===title);
  return <div className="library-rows">
    {rows.map(row=><div key={row.name}>
      <button disabled={busy} onClick={()=>{
        try {apply(row);report("");} catch(e){report((e as Error).message);}
      }}>{row.name}</button>
      <button disabled={busy} aria-label={"Delete "+label+" "+row.name}
        onClick={()=>{store(rows.filter(other=>other!==row));report("")}}><Trash2 size={13}/></button>
    </div>)}
    {capture && rows.length<24 && <div data-help={help}>
      <input placeholder={"Name "+label} aria-label={"Name "+label} value={name} maxLength={64}
        onChange={e=>type(e.target.value)} onKeyDown={e=>{
          if(e.key==="Enter"){e.preventDefault();e.currentTarget.parentElement?.querySelector("button")?.click()}
        }}/>
      <button aria-label={"Save "+label} disabled={!valid || busy}
        onClick={()=>{store([...rows,capture(title)]);type("");report("")}}><Plus size={14}/></button>
    </div>}
    {title && !valid && <small>Choose a unique name.</small>}
    {error && <small role="alert">{error}</small>}
  </div>;
}
