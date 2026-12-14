import {describe,it,expect} from 'vitest';
import {serverStages,stageSummary} from '../scripts/step30.mjs';
import {stats} from '../scripts/encounter-latency.mjs';

const valid=[1,2,3,10,2.1,3.8,4,5,6,31];
describe('step 30',()=>{
  it('counts nested work exactly once',()=>{
    expect(serverStages(valid)).toEqual({entry:1,access:2,route:3,rules:4.1,terrain:2.1,
      position:3.8,sync:4,visibility:5,emit:6,total:31});
  });
  it('rejects absent, unbalanced, overlapping and nonnumeric data',()=>{
    for(const bad of [null,[],valid.slice(1),[...valid,1],valid.with(0,-1),valid.with(3,3),
      valid.with(4,9),valid.with(4,null),valid.with(5,'3.8'),valid.with(0,Infinity),valid.with(9,32)])
      expect(()=>serverStages(bad)).toThrow();
  });
  it('reports the measured sample count and nearest-rank p95',()=>{
    const rows=Array.from({length:60},(_,i)=>({stages:serverStages(valid.with(0,i).with(9,30+i))}));
    expect(stageSummary(rows,stats).total).toMatchObject({n:60,p50:59,p95:86,max:89});
    expect(()=>stageSummary([],stats)).toThrow();
  });
});
