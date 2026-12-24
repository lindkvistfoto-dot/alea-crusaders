// PROMETHEUS 109 · Stridsförflyttning. One cycle is two steps, +Z forward.
// Contact lasts 54% of a cycle, so there is always a foot on the ground.
// Match the speed of the moving ground at both ends of the airborne arc.
export function combatStep(phase,stride){
  const u=phase-Math.floor(phase);
  const t=Math.max(0,(u-.54)/.46),ease=t*t*(3-2*t);
  const lift=Math.sin(t*Math.PI)**2;
  return {z:stride*(.54-2*u+2*ease),lift,roll:lift*(.41-.72*t)};
}
