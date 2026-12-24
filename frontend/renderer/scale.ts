export function fraction(value: number, low: number, high: number, log: boolean) {
  if (high <= low) return 0.5;
  const floor = Math.max(low, high * 1e-6);
  return log && floor > 0 && high > floor
    ? Math.log(Math.max(floor, value) / floor) / Math.log(high / floor)
    : (value - low) / (high - low);
}
