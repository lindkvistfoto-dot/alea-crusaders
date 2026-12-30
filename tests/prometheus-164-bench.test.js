import {expect,it} from 'vitest';
import {summary} from '../dev-tests/prometheus-161/bench.js';
import {sequence164,trials} from '../dev-tests/prometheus-164/sequence.js';
import {track164,verdict} from '../dev-tests/prometheus-164/measure.js';

function measure(scene,hardware=true,edit=()=>{}){
  const options={scene,prep:'warm'};
  const seq=sequence164(options),trace=track164(scene),records=[];
  try{
    for(const t of seq.prepare)seq.pose(t);
    for(let n=0;n<seq.steps;n++){
      const t=seq.timeAt?.(n)??seq.duration*n/seq.steps,frames=seq.pose(t);
      const start=n*1000/60,row={start,t,answers:frames.map((_,i)=>start+5+i)};
      trace.begin(row,start);
      for(const [i,frame] of frames.entries()){
        row.begin[i]=start+i;
        row.end[i]=start+i+1;
        row.triangles[i]=200;
        edit(row,i,frame.items);
        trace.drawn(row,i,frame.items);
      }
      records.push(row);
    }
    const result=summary(records,0,hardware);
    trace.finish(records,result);
    return {options,series:[result]};
  }finally{trace.close();}
}

it('repeats all ten contacts after a seek with matching close-up rigs and no defence before a decision on the map',()=>{
  const seq=sequence164({scene:'max',prep:'warm'});
  expect(seq.steps).toBe(1800);
  expect(seq.profiles).toHaveLength(2);
  for(const [i,trial] of trials.entries()){
    const at=i*3000;
    seq.pose(at);
    const [board,near]=seq.pose(at+500);
    expect(board.items).toHaveLength(8);
    expect(board.rect.w).toBe(1888);
    expect(near.rect.w).toBe(883);
    expect(near.items[1].brace).toBeGreaterThan(0);
    expect(board.items.find(a=>a.id===trial.target).brace).toBeUndefined();
    for(const offset of [1500,1250,1500]){
      const [map,lens]=seq.pose(at+offset);
      const target=map.items.find(a=>a.id===trial.target);
      expect(target.kind).toBe(trial.failed?'hit':'parry');
      expect(!!target.attemptedParry).toBe(trial.failed);
      expect(target.t===target.beat).toBe(offset===1500);
      expect(lens.items[1]).toMatchObject({model:trial.model,id:trial.target,t:target.t,kind:target.kind});
      expect(lens.items[1].data).toEqual(target.data);
      for(const view of [map,lens]){
        const source=view.items.find(p=>p.id===trial.source);
        expect(source.lowCut).toBe(trial.model==='evalin'?(trial.failed?.36:.26):undefined);
      }
    }
    expect(seq.pose(at+2850)[0].items.find(a=>a.id===trial.target).target).toBeFalsy();
  }
});

it('requires complete sequences and independent timing evidence on both hardware queues',()=>{
  const result=measure('max');
  expect(verdict(result)).toBe('60/60 uppnått');
  const [a,b]=result.series[0].cameras;
  expect(a.contacts).toBe(10);expect(b.contacts).toBe(10);
  expect(a.reserve).toBeCloseTo(1000/60-5);
  expect(b.reserve).toBeCloseTo(1000/60-6);
  const missing=measure('max',true,(row,i,items)=>{
    if(i===1&&row.t===16500)delete items[1].data.staffDefence;
    if(i===1&&row.t<1500)items[1].shown=false;
  });
  const bad=missing.series[0];
  expect(bad.goal).toBe(false);
  expect(bad.cameras[0].contacts).toBe(10);
  expect(bad.cameras[1].contacts).toBe(9);
  expect(bad.cameras[1].incomplete).toEqual([
    {label:'Astrid · lyckad',before:false,contact:true,after:true},
    {label:'Lyra · misslyckad',before:true,contact:false,after:true}
  ]);
  expect(verdict(missing)).toBe('Försvarssekvens saknas');
});

it('does not label a late, single-camera, small or software run 60/60',()=>{
  const slow=measure('max',true,(row,i)=>{if(i===1&&row.t>=3000)row.answers[1]+=60;});
  expect(slow.series[0].cameras[1].long).toBe(1);
  expect(verdict(slow)).toBe('60/60 återstår');
  expect(verdict(measure('max',false))).toBe('Funktionsprov');
  expect(verdict(measure('mobile'))).toBe('60 på mobilen');
  expect(verdict(measure('small'))).toBe('Funktionsprov');
});
