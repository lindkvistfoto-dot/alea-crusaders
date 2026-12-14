// The two inner timers run inside the movement rules. Subtract them once.
// Emit durations only, never spread the response object into an artifact.
export function serverStages(v){
  if(!Array.isArray(v)||v.length!==10||!v.every(x=>Number.isFinite(x)&&x>=0))
    throw Error('Invalid DEV server timings');
  const [entry,access,route,core,terrain,position,sync,visibility,emit,total]=v;
  const rules=Math.round((core-terrain-position)*1000)/1000;
  if(rules<0||Math.abs(entry+access+route+core+sync+visibility+emit-total)>0.001)
    throw Error('Overlapping DEV server timings');
  return {entry,access,route,rules,terrain,position,sync,visibility,emit,total};
}

export function stageSummary(rows,stats){
  if(!rows.length)throw Error('No measured moves');
  return Object.fromEntries(Object.keys(rows[0].stages).map(k=>
    [k,stats(rows.map(r=>r.stages[k]))]));
}
