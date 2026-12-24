/** Halvings of the range: finds the scale to within 1/256 of it. */
const STEPS = 8;

/** The largest scale from `min` to 1 that `fits`, or `min` when none does. Anything smaller than one that fits must fit too. */
export function largestScale(fits: (scale: number) => boolean, min: number): number {
  if (fits(1)) return 1;
  let low = min;
  let high = 1;
  for (let i = 0; i < STEPS; i++) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid;
    else high = mid;
  }
  return low;
}
