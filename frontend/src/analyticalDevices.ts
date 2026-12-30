import analytical from "./analytical.json";
type Axis = [string, number, number, number];
export type Device = [string, string, string, Axis, Axis, string, number];
export const devices: Device[] = analytical as Device[];
