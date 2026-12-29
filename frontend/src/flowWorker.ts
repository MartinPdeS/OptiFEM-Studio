import { cellAt,flowTexture,traceFlow } from "./planarIndex";
self.onmessage = ({ data }) => {
  const {mesh,vectors,w,h,texture}=data;
  if(texture){
    const raster=flowTexture(mesh,vectors,w,h);
    self.postMessage(raster,{transfer:[raster.pixels.buffer]});
  }else {
    const lines=traceFlow(mesh,vectors,w,h,data.settings,data.probe);
    const peak=vectors.reduce((max:number,v:number[])=>Math.max(max,Math.hypot(...v)),0);
    const magnitudes=lines.map(line=>line.map(point=>Math.hypot(...vectors[cellAt(mesh,point)])));
    self.postMessage({lines,magnitudes,peak});
  }
};
