export function fraction(value: number, low: number, high: number, log: boolean, factor?:number) {
  if (high <= low) return 0.5;
  if(factor && factor>0) return (Math.asinh(value/factor)-Math.asinh(low/factor))/(Math.asinh(high/factor)-Math.asinh(low/factor));
  const floor = Math.max(low, high * 1e-6);
  return log && floor > 0 && high > floor
    ? Math.log(Math.max(floor, value) / floor) / Math.log(high / floor)
    : (value - low) / (high - low);
}
