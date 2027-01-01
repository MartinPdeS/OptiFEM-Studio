import type { VolumeResult } from "./solid";

export const clipSeconds = 3;
// A static solve supplies one endpoint. Start at the solved shape and
// ease to the reference geometry and back without reversing the load.
export function deformationFraction(seconds:number) {
  return (1 + Math.cos(2*Math.PI*seconds/clipSeconds))/2;
}

type Shaft = NonNullable<VolumeResult["rotor"]>;

// An RPM reading alone never authorizes a transform. Evaluate the exact
// integral of the solver's startup law at absolute time, including on seek.
export function drivenShaft(shaft?:Shaft) {
  return !!shaft && Number.isFinite(shaft.rpm) && shaft.rpm !== 0 &&
    (shaft.motion === "prescribed" || (shaft.motion === "torque" &&
      Number.isFinite(shaft.timeConstant) && (shaft.timeConstant ?? 0)>0 &&
      (shaft.startingTorque ?? 0)>0 && shaft.inertia>0));
}

export function rotorState(elapsed:number, shaft:Shaft) {
  if(!drivenShaft(shaft))return {angle:0,rpm:0};
  const seconds=elapsed/(shaft.slowdown??2000);
  const tau=shaft.timeConstant!;
  const fraction=shaft.motion==="torque" ? -Math.expm1(-seconds/tau) : 1;
  const integral=shaft.motion==="torque" ? seconds - tau*fraction : seconds;
  return {angle:2*Math.PI*integral*shaft.rpm/60,rpm:shaft.rpm*fraction};
}

// Keep per-frame time outside React. A split view and the export encoder
// sample the same clock, without modifying the live playhead during capture.
export class MotionClock {
  time = 0;
  private frame = 0;
  private listeners = new Set<(seconds:number)=>void>();

  subscribe(listener:(seconds:number)=>void) {
    this.listeners.add(listener);
    listener(this.time);
    return () => { this.listeners.delete(listener); };
  }

  sample(seconds:number) {
    for (const listener of this.listeners) listener(seconds);
  }

  seek(seconds:number) {
    this.time = seconds;
    this.sample(seconds);
  }

  play(rate:number) {
    let last = performance.now();
    const tick = (now:number) => {
      this.seek(this.time + Math.max(0, now-last)*rate/1000);
      last = now;
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(this.frame);
  }
}
