import engineeringHardware from "./engineeringHardware.json";
import {useEffect, useState} from "react";

export const hardware = {
  crm: {title:"NASA Common Research Model", cells:[8971,11829,20460,23237,37522], bodyCells:[2424,3031,4418,6079,10341], airCells:[4633,6040,10596,12286,20142], faces:{y_min:"Fuselage mount",z_min:"Outer wings"}, eye:[-.58,-.59,.48], up:"z"},
  ...engineeringHardware,
  rdimm: {
    cells: [21702,56880,88446, 176892, 358920], faces: {z_max:"Fin tips"},
    title:"DDR5 heatsink", eye:[1.44,-1.37,1.04], up:"z",
    cooling: {
      source:"Four spreaders", layers:[[16350,0xbecfda],[24744,0xd18c52],[14648,0x557992]],
    },
  },
  picooler: {
    cells: [3000,4404,14400, 28800, 57600], faces:{z_max:"Pin tips"},
    title:"Processor cooler", eye:[.68,-1.52,1.43], up:"z",
    cooling: {
      source:"Processor footprint", layers:[[3884,0xbfcbd0],[2396,0x4a5565]],
    },
  },
  stellarator: {
    cells: [13500,43200,76800, 173333, 416746], faces:{z_max:"Five cooling bands"},
    title:"Stellarator blanket", eye:[.42,-1.32,1.72], up:"z",
    cooling: {
      source:"Blanket", layers:[[32000,0xd28a50],[30720,0x42999f]],
    },
  },
  ada: {
    cells: [6374, 9783, 15849, 58432, 187587],
    faces: { y_min: "Wrist", z_min: "Middle fingertip" },
    title: "Robotic hand",
    eye: [.48,-.86,1.96], up: "y",
  },
  webb: {
    cells: [5337, 9725, 18236, 68553, 221313],
    faces: { y_min: "Rear mount" },
    title: "Mirror assembly",
    eye: [.86,2.1,.48], up: "z",
  },
  violin: {
    cells: [9468, 13914, 18552, 56327, 169147],
    faces: { x_min: "Neck and tail" },
    title: "Violin plate",
    eye: [.23,-.76,1.32], up: "y",
  },
  rover: {
    cells: [6909, 10041, 20400, 57781, 163243],
    faces: { x_min: "Left terminal", x_max: "Right terminal" },
    title: "Motor board trace",
    eye: [0,-.51,1.66], up: "y",
  },
};
export type Hardware = keyof typeof hardware;
export function coolingModel(key?: Hardware) {
  const design = key && hardware[key];
  return design && "cooling" in design ? design.cooling : undefined;
}

export function hardwarePose(key: Hardware) {
  const {eye:[x,y,z],up}=hardware[key];
  return {eye:{x,y,z},up:{x:Number(up==="x"),y:Number(up==="y"),z:Number(up==="z")}};
}

export function useHardware(key?: Hardware, fitted=false) {
  const [surface,setSurface]=useState<{key:Hardware;fitted:boolean;points?:Float32Array}>();
  useEffect(()=>{
    if(!key)return;
    const controller=new AbortController();
    const detailed=!fitted && (key==="ada" || key==="webb" || key==="ignition" || !!coolingModel(key));
    fetch("/assets/"+key+".f32"+(detailed?".gz":""),{signal:controller.signal}).then(async response=>{
      const raw=await response.arrayBuffer();
      const data=detailed && new Uint8Array(raw)[0]===31
        ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()
        : raw;
      if(!response.ok || !data.byteLength || data.byteLength%36) throw Error("Invalid reference surface");
      if(!controller.signal.aborted)setSurface({key,fitted,points:new Float32Array(data)});
    }).catch(()=>{if(!controller.signal.aborted)setSurface({key,fitted})});
    return ()=>controller.abort();
  },[key,fitted]);
  return surface?.key===key && surface?.fitted===fitted?surface:undefined;
}
