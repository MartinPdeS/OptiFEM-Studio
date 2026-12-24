import { flowTexture,traceFlow } from "./planarIndex";
self.onmessage = ({ data }) => {
  const {mesh,vectors,w,h,texture}=data;
  if(texture){
    const raster=flowTexture(mesh,vectors,w,h);
    self.postMessage(raster,{transfer:[raster.pixels.buffer]});
  }else self.postMessage(traceFlow(mesh,vectors,w,h));
};
