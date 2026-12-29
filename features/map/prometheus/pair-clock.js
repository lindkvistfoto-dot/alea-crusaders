// The board owns rAF. Keep the 60 Hz phase through non-divisor refresh
// rates (75, 120, 144 Hz), without trying to catch up a missed frame.
export const pairStep=1000/60;
export function nextPair(now,due){
  return due&&Math.abs(now-due)<pairStep?due+pairStep:now+pairStep;
}
