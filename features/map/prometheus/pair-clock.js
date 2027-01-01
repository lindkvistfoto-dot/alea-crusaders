// The board owns rAF. Keep the 60 Hz phase through non-divisor refresh
// rates (75, 120, 144 Hz), without trying to catch up a missed frame.
export const pairStep=1000/60;
export function nextPair(now,due){
  if(!due||now<due-1||now-due>=2*pairStep)return now+pairStep;
  // Retain phase after a single delayed pulse. If a second deadline
  // has also passed, advance to the next grid slot, never repay debt.
  const next=due+pairStep;
  return next<=now+1e-6?next+pairStep:next;
}
