import {turnPoses,turnTrace} from './warm176.js';

// Include the camera cuts on each side of the two remaining first-loop
// gaps. Replay the very same battle clock and end on the ordinary reset.
export const transitions177=[
  {id:'evalin',at:2586,poses:[2400,2500,2550,2586,2620,2700,2800,3200]},
  {id:'turn',at:8450,poses:turnPoses.slice(0,-1)},
  {id:'lyra',at:13480,poses:[13250,13300,13350,13400,13480,13550,13700,13900]}
];
export const extra177=transitions177.flatMap(x=>x.poses).concat(0);
export const proof177=[1000,2586,8450,10000,12000,13480,15400,17400];

// Preserve the 176 turn fields. Track all three local windows even if a
// single pause spans multiple transitions or the last submission is lost.
export function trace177(duration,corner=false){
  const points=corner?[...transitions177,{id:'corner',at:3700}]:transitions177;
  const traces=points.map(({id,at})=>{
    const trace=turnTrace(duration,at);
    for(const row of trace.rows)row.transition=id;
    return trace;
  });
  return {rows:traces.flatMap(s=>s.rows).sort((a,b)=>a.target-b.target),
    record(...args){for(const trace of traces)trace.record(...args);}};
}

// Keep 177 reproducible. The camera must traverse the corner in order:
// the near guard hands over to the near fire rig while the MAX Evalin
// stays in focus. Cutting straight to 3.7 s changes the framing.
const corner=[3500,3600,3650,3700,3800,4000,4050,4100];
export const extra178=extra177.flatMap(t=>t===3200?[t,...corner]:[t]);
export const proof178=[1000,2586,3600,3700,4050,7000,8450,10000,12000,13480,14500,15400,17400];
