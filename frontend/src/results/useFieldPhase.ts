import { useEffect, useMemo, useState } from "react";
import type { VolumeResult } from "../solid";
import { phaseSamples } from "../fieldScale";

type Field = VolumeResult["fields"][number];

export function useFieldPhase(
  sourceField: Field | undefined,
  imaginary: Field["imaginary"] | Field | undefined,
  runId: number, fieldIndex: number, view: string, refId: number, mode: string, exportPhase?: number,
) {
  const [currentPhase,setPhase] = useState(0);
  const phase = exportPhase ?? currentPhase;
  const [playingPhase,playPhase] = useState(false);
  useEffect(()=>{setPhase(0);playPhase(false);},[runId,fieldIndex,view,refId,mode]);
  useEffect(()=>{
    if(!playingPhase || !imaginary)return;
    const timer=setInterval(()=>setPhase(a=>(a+12)%360),125);
    return ()=>clearInterval(timer);
  },[playingPhase,imaginary]);
  const rawField=useMemo(()=>{
    if(!imaginary || !sourceField || !phase)return sourceField;
    return {...sourceField,vectors:undefined,name:sourceField.name.slice(3)+" · "+phase+"°",
      values:phaseSamples(sourceField.values,imaginary.values,phase),
      cellValues:sourceField.cellValues && imaginary.cellValues
        ? phaseSamples(sourceField.cellValues,imaginary.cellValues,phase) : undefined};
  },[sourceField,imaginary,phase]);
  const amplitude=useMemo(()=>{
    if(!imaginary || !sourceField)return 0;
    const real=sourceField.cellValues??sourceField.values, imag=imaginary.cellValues??imaginary.values;
    return real.reduce((peak,v,i)=>Math.max(peak,Math.hypot(v,imag[i])),0);
  },[imaginary,sourceField]);
  return { phase, setPhase, playingPhase, playPhase, rawField, amplitude };
}
