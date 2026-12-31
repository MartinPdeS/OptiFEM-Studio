import { ResultStream, type Delivery } from "./delivery";
import { appendReading } from "./measureStudy";
import type { Volume, VolumeResult } from "./solid";
import { resolve, parameterInputs } from "./parameters";
import { Project, Result } from "./model";

export type Diagnostic = {
  newtonHistory?: VolumeResult["newtonHistory"];
  title: string;
  detail: string;
  advice?: string;
  parameter?: "duration" | "resolution" | "model";
};

export class SolverError extends Error {
  constructor(message: string, readonly diagnostic?: Diagnostic) {
    super(message.trim());
  }
}

type Progress = (stage: string) => void;

function simulation<Model extends object, Output>(prepare: (project: Model) => Model) {
  return {
    run(project: Model, action: "mesh" | "solve", signal: AbortSignal, progress: Progress) {
      return runJob<Output>(prepare(project), action, signal, progress);
    },
    refine(project: Model, quantity: string, tolerance: number, signal: AbortSignal, progress: Progress) {
      return runJob<{model: Model; data: Output}>(
        {model: prepare(project), quantity, tolerance}, "refine", signal, progress,
      );
    },
  };
}

const sectionSolver = simulation<Project, Result>(model => resolve(structuredClone(model)));
export const planarSolver = {
  ...sectionSolver,
  async run(project: Project, action:"mesh"|"solve", signal:AbortSignal, progress:Progress) {
    const data=await sectionSolver.run(project,action,signal,progress);
    if(action==="solve")appendReading(project,data);
    return data;
  },
};
// The volume editor has already evaluated its parametric draft.
export const volumeSolver = simulation<Volume, VolumeResult>(model => model);

// Keep measurements local to this tab. Never extrapolate past measured mesh sizes.
const timings = new Map<string, Map<number, number>>();
export function solveTiming(model: Project | Volume, cells: number, measured?: number) {
  if (!cells || (model.format === 2 ? model.adaptiveMesh : model.adaptiveTarget || model.physics === "scattering")) return;
  const key = model.format === 2
    ? JSON.stringify({...model, study:{...model.study,res:undefined}, adaptiveStrips:undefined,qualityPasses:undefined,featureResolution:undefined})
    : JSON.stringify({...model,grid:undefined,featureSizing:undefined,bisections:undefined});
  const samples = timings.get(key) ?? new Map<number,number>();
  if (measured !== undefined && measured > 0 && Number.isFinite(measured)) {
    samples.set(cells,measured);
    timings.set(key,samples);
    if (timings.size > 24) timings.delete(timings.keys().next().value!);
    if (samples.size > 16) samples.delete(samples.keys().next().value!);
  }
  if (samples.has(cells)) return {seconds:samples.get(cells)!, measured:true};
  const counts = [...samples.keys()];
  const low = Math.max(...counts.filter(n=>n<cells));
  const high = Math.min(...counts.filter(n=>n>cells));
  if (low > 0 && high <= low*4) {
    const fraction = Math.log(cells/low)/Math.log(high/low);
    return {seconds:samples.get(low)!**(1-fraction)*samples.get(high)!**fraction, measured:false};
  }
}

// Store serialized previews only. Each consumer receives independent arrays.
// Resource estimates depend on live machine conditions and must be recomputed.
const previews = new Map<string, string>();
const maxCharacters = 4 * 1024 * 1024;

type JobMessage<T,S> =
  | { stage: string }
  | { sample: S }
  | { result: T & { resources?: unknown } }
  | { error: string; diagnostic?: Diagnostic };

function decodeMessage<T,S>(raw: string): JobMessage<T,S> {
  const message = JSON.parse(raw);
  if (!message || typeof message !== "object" || Array.isArray(message) ||
      ["result", "stage", "sample", "error"].filter(key => Object.hasOwn(message, key)).length !== 1)
    throw Error("Invalid solver message.");
  if ("error" in message) {
    const d = message.diagnostic;
    if (typeof message.error !== "string" || !message.error.trim() ||
        (d !== undefined && (!d || typeof d.title !== "string" || typeof d.detail !== "string" ||
          (d.advice !== undefined && typeof d.advice !== "string") ||
          (d.parameter !== undefined && !["duration", "resolution", "model"].includes(d.parameter)))))
      throw Error("Invalid solver diagnostic.");
  } else if ("stage" in message) {
    if (typeof message.stage !== "string") throw Error("Invalid solver progress.");
  } else {
    const data = message.sample ?? message.result;
    if (!data || typeof data !== "object" || Array.isArray(data)) throw Error("Invalid solver output.");
  }
  return message;
}

export function runJob<T,S=Result>(
  project: object,
  action: "solve" | "mesh" | "refine" | "track" | "flagship",
  signal: AbortSignal,
  progress: (stage: string) => void,
  sample?: (data: S) => void,
  output?: Delivery,
): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error("Cancelled"));
      return;
    }
    const started = performance.now();
    const request = JSON.stringify({ action, project, ...(action === "solve" ? {stream:true,...(output ?? {delivery:"full"})} : {}) });
    const cached = previews.get(request);
    if (cached) {
      previews.delete(request);
      previews.set(request, cached);
      resolve(JSON.parse(cached).result);
      return;
    }
    const url = new URL("/api/run", location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(url);
    socket.binaryType = "arraybuffer";
    let stream: ResultStream | undefined;
    let decodeMs = 0;
    const cancel = () => {
      socket.close();
      reject(new Error("Cancelled"));
    };
    signal.addEventListener("abort", cancel, { once: true });
    socket.onopen = () => socket.send(request);
    socket.onmessage = (event) => {
      if (signal.aborted) return;
      let msg: JobMessage<T,S>;
      try {
        if (stream) {
          const begin = performance.now();
          const result = stream.receive(event.data);
          const finish = performance.now();
          decodeMs += finish-begin;
          if (!result) {
            progress("Receiving results · "+Math.floor(100*stream.received/stream.size)+"%");
            return;
          }
          result.profile = {...stream.profile, bytes:stream.size, decodeMs, elapsedMs:finish-started};
          resolve(result);
          return;
        }
        if (typeof event.data === "string" && event.data.startsWith('{"binary":')) {
          stream = new ResultStream(JSON.parse(event.data));
          return;
        }
        msg = decodeMessage<T,S>(event.data);
        if ("sample" in msg) {
          if (!sample || (action !== "track" && action !== "flagship" && action !== "refine")) throw Error("Unexpected solver sample.");
          return sample(msg.sample);
        }
        if ("stage" in msg) return progress(msg.stage);
      } catch (error) {
        reject(error);
        socket.close();
        return;
      }
      if ("error" in msg) return reject(new SolverError(msg.error, msg.diagnostic));
      if ("result" in msg) {
        if (action === "mesh" && !msg.result.resources && event.data.length + request.length <= maxCharacters) {
          previews.set(request, event.data);
          let size = 0;
          for (const [key, value] of previews) size += key.length + value.length;
          for (const [key, value] of previews) {
            if (size <= maxCharacters && previews.size <= 6) break;
            previews.delete(key);
            size -= key.length + value.length;
          }
        }
        resolve(msg.result);
      }
    };
    socket.onclose = () => {
      signal.removeEventListener("abort", cancel);
      reject(new Error("Solver disconnected. Check that OptiFEM is running."));
    };
  });
}
export type Scan = { tracking?: NonNullable<Result["tracking"]>[]; key: string; unit: string; labels: string[]; rows: number[][] };
export function parameterList(p: Project) {
  const variables: { key: string; unit: string; set: (project: Project, n: number) => void; value: number }[] = [];
  p.equations?.forEach((row, i) => {
    for (const k of ["diffusion", "reaction", "source"] as const)
      variables.push({
        key: row.name + " · " + k,
        value: row[k],
        unit: "SI",
        set: (doc, n) => (doc.equations![i][k] = n),
      });
  });
  if (!p.equations && p.physics.optical && p.bend) {
    variables.push(
      { key: "Bend radius", unit: "mm", value: p.bend.radius, set: (doc, n) => (doc.bend!.radius = n) },
      { key: "PML thickness", unit: "µm", value: p.bend.absorber, set: (doc, n) => (doc.bend!.absorber = n) },
    );
  }
  if (!p.equations && p.physics.optical)
    variables.push({
      key: "Wavelength",
      unit: "nm",
      value: p.study.wavelength,
      set: (doc, n) => (doc.study.wavelength = n),
    });
  if (!p.equations && p.physics.electric !== "off")
    p.bc.electric.forEach((bc, i) => {
      if (bc.type === "fixed")
        variables.push({
          key: ["Left", "Right", "Bottom", "Top"][i] + " voltage",
          unit: "V",
          value: bc.value,
          set: (doc, n) => (doc.bc.electric[i].value = n),
        });
    });
  p.items.forEach((s, i) => {
    for (const k of ["w", "h"] as const) {
      if (s.bind?.[k]) continue;
      if (k === "h" && s.kind === "circle") continue;
      variables.push({
        key: i + 1 + " · " + s.name + " " + (s.kind === "circle" ? "diameter" : k === "w" ? "width" : "height"),
        unit: "µm",
        value: s[k],
        set: (doc, n) => {
          doc.items[i][k] = n;
          if (s.kind === "circle") doc.items[i].h = n;
        },
      });
    }
  });
  variables.push(...parameterInputs(p));
  if (!p.domainBindings?.w) variables.push({ key: "Domain width", unit: "µm", value: p.w, set: (doc, n) => (doc.w = n) });
  if (!p.domainBindings?.h) variables.push({ key: "Domain height", unit: "µm", value: p.h, set: (doc,n) => (doc.h = n) });
  return variables;
}

// One in-memory checkpoint per workspace. Commit in parameter order even
// when the second worker finishes first. Never share results across inputs.
export class SweepQueue<T> {
  private key = "";
  private results = new Map<number,T>();

  resumable(key:string) {
    return key===this.key && this.results.size>0;
  }

  async execute(key:string, count:number, parallel:boolean, signal:AbortSignal,
    solve:(index:number,signal:AbortSignal)=>Promise<T>) {
    if (this.key!==key) this.results=new Map();
    this.key=key;
    const saved=this.results;
    const controller=new AbortController();
    const cancel=()=>controller.abort();
    signal.addEventListener("abort",cancel,{once:true});
    let cursor=0;
    const worker=async()=>{
      while(cursor<count && !signal.aborted && !controller.signal.aborted){
        const index=cursor++;
        if(saved.has(index))continue;
        const value=await solve(index,controller.signal);
        if(!controller.signal.aborted)saved.set(index,value);
      }
    };
    try {
      await Promise.all(parallel ? [worker(),worker()] : [worker()]);
      if(signal.aborted)throw Error("Cancelled");
      const ordered=Array.from({length:count},(_,i)=>saved.get(i)!);
      saved.clear();
      return ordered;
    } finally {
      cancel();
      signal.removeEventListener("abort",cancel);
    }
  }
}
