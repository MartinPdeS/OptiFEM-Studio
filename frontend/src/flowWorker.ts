import { traceFlow } from "./planarIndex";
self.onmessage = ({ data }) => self.postMessage(traceFlow(data.mesh, data.vectors, data.w, data.h));
