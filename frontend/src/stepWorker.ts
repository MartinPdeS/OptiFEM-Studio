import {drawStepField, projectStepField, type StepView} from "./stepField";

let view:StepView;
self.onmessage = ({data}:{data:{view?:StepView;angle:number;phase:number;amplitude:number}})=>{
  if(data.view){view=data.view;return}
  const canvas=new OffscreenCanvas(960,460);
  const ctx=canvas.getContext("2d")!;
  drawStepField(ctx,projectStepField(view,data.angle,960,460,data.phase,data.amplitude),view.faces,view.field,view.lo,view.hi);
  const frame=canvas.transferToImageBitmap();
  self.postMessage({frame},{transfer:[frame]});
};
