import {describe,expect,it} from 'vitest';
import {plan174,stages174} from '../dev-tests/prometheus-173/plan174.js';
import {analyze174} from '../dev-tests/prometheus-173/analysis174.js';
import {proof174,poses} from '../dev-tests/prometheus-173/proof174.js';

const plan=plan174();
const group=p=>plan.filter(r=>r.part===p);
it('replays the same full panel in a fixed order with bracketed controls',()=>{
  expect([...new Set(plan.map(r=>r.part))]).toEqual(Object.keys(stages174));
  expect(plan.every(t=>t.config.size==='1014'&&t.config.lens==='real3d')).toBe(true);
  expect([...new Set(group('B').map(t=>t.rasterEdge))].sort((a,b)=>a-b)).toEqual([512,692,800,900,1014,1888]);
  for(const p of Object.keys(stages174)){
    expect(group(p)[0].key).toBe('reference');
    expect(group(p).at(-1).key).toBe('reference');
  }
  expect(group('A').map(t=>t.dual)).toEqual([true,false,true]);
  expect(group('E').filter(t=>t.diagnostic).map(t=>t.diagnostic)).toEqual(['noSun','noFire','noShadows']);
  expect(group('E').every(t=>t.config.profile==='film3d'&&!t.dual)).toBe(true);
  expect(group('F').every(t=>t.config.profile==='real3d')).toBe(true);
  expect(group('H').map(t=>t.queue)).toEqual(['overlap','serial','independent','overlap','split','overlap']);
  expect([...group('I'),...group('J')].every(t=>t.dual&&t.config.seconds===60)).toBe(true);
  expect(group('J')[1]).toMatchObject({queue:'independent',variant:'sharedGround'});
  expect(plan174({short:true}).every(t=>t.config.seconds===2)).toBe(true);
  expect(()=>plan174({profile:'bad'})).toThrow();
});

function shots(test,ref,edit=false,readError=false){
  const capture=canvas=>{
    if(readError)throw Error('unavailable');
    return {width:2,height:1,bytes:Uint8Array.of(0,0,0,255,255,255,canvas.edit?1:0,255)};
  };
  const {proof,finish}=proof174(test,ref,capture);
  for(const t of poses){
    const scenes=[{canvas:{width:1014,height:1014}}];
    if(test.dual)scenes.push({canvas:{width:706,height:528,edit:edit&&t===10000}});
    proof?.(t,scenes,{triangles:42,sun:1024,lensTriangles:12,lensSun:2048});
  }
  return finish?.();
}
it('detects even a single changed channel in camera 2 and rejects missing readback',()=>{
  const [a,b,c]=group('J'),ref={};
  expect(shots(a,ref).identical).toBeNull();
  const result=shots(b,ref,true);
  expect(result.identical).toBe(false);
  expect(result.samples[3].delta).toEqual({changed:1,total:2,mae:1/8,peak:1});
  expect(shots(c,ref).identical).toBe(true);
  expect(shots(b,ref,false,true)).toMatchObject({identical:null,valid:false});
  expect(JSON.stringify(result)).not.toContain('bytes');
});

function results(){
  const refs={};
  return plan.map(t=>{
    const stream=()=>({frames:3600,answers:3600,fps:60,p95:16.7,latency:{p95:14},gpu:{count:100,median:14}});
    return {...t,hardware:true,verdict:t.dual?'within':'insufficient',adapter:'test',
      elapsed:t.config.seconds*1000,map:stream(),pairs:t.dual?stream():null,lens:t.dual?stream():null,
      dimensions:[(t.rasterEdge??1014)+' × '+(t.rasterEdge??1014),...t.dual?['706 × 528']:[]],
      proof:shots(t,refs[t.part]??={}),experiment:{applied:true}};
  });
}
describe('fair comparisons',()=>{
  it('ranks measured GPU differences, skips missing samples, and keeps drift separate',()=>{
    const rows=results();
    const [a,b,c]=rows.filter(r=>r.part==='C');
    b.map.gpu.median=7;c.map.gpu=null;
    const good=analyze174(rows);
    expect(good.bottlenecks.map(d=>d.key)).toEqual(['groundOff']);
    expect(good.bottlenecks[0].gpu).toBe(-7);
    expect(good.changes.find(d=>d.key==='plantsOff').gpu).toBeNull();
    a.map.fps=48;
    expect(analyze174(rows).bottlenecks).toHaveLength(0);
    expect(analyze174(rows).changes.find(d=>d.key==='groundOff').reason).toContain('10 %');
  });
  it('checks B detail levels and measures I as three complete windows',()=>{
    const rows=results();
    rows.find(r=>r.key==='692').proof.samples[0].triangles++;
    const last=rows.filter(r=>r.part==='I').at(-1);
    last.pairs.fps=45;
    const result=analyze174(rows);
    expect(result.changes.find(d=>d.key==='692').reason).toContain('Figurdetaljer');
    expect(result.endurance.percent).toBe(-25);
    last.invalid=true;
    expect(analyze174(rows).endurance).toBeUndefined();
  });
  it('requires a complete series, valid physical pair verdict and identical controls',()=>{
    const rows=results();
    expect(analyze174(rows).verified).toBe(true);
    expect(analyze174(rows.slice(1)).verified).toBe(false);
    expect(analyze174(rows,{short:true}).verified).toBe(false);
    for(const patch of [{verdict:'miss'},{hardware:false},{limited:true},{invalid:true},{incomplete:1},
      {elapsed:59999},{experiment:{applied:false}},{proof:undefined},{adapter:'other'},{error:'failure'}]){
      const copy=structuredClone(rows);
      Object.assign(copy.at(-2),patch);
      expect(analyze174(copy).verified).toBe(false);
    }
    rows.at(-1).proof.identical=false;
    expect(analyze174(rows).verified).toBe(false);
    rows.at(-1).proof.identical=true;
    rows.at(-1).map.answers--;
    expect(analyze174(rows).verified).toBe(false);
  });
});
