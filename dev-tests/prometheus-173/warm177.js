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
export function trace177(duration){
  const traces=transitions177.map(({id,at})=>{
    const trace=turnTrace(duration,at);
    for(const row of trace.rows)row.transition=id;
    return trace;
  });
  return {rows:traces.flatMap(s=>s.rows).sort((a,b)=>a.target-b.target),
    record(...args){for(const trace of traces)trace.record(...args);}};
}
