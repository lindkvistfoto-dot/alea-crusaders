import {afterEach,expect,it,vi} from 'vitest';
import {Geometry3D} from '@pixi/3d';
import {boardProfile,mobileBoard,presets} from '../features/map/prometheus/quality.js';
import {overviewMesh} from '../features/map/prometheus/actor-reduce.js';
import {boardDetail} from '../features/map/prometheus/actor-overview.js';
import {encounter,radius,size} from '../dev-tests/bystrid-rotation/trial.js';
import {compactReport,mobileSeries,verdict} from '../dev-tests/bystrid-rotation/benchmark.js';

afterEach(()=>vi.unstubAllGlobals());

it('keeps the same six actors within the 200% orbit and repeats the baseline',()=>{
  const {actors}=encounter(true);
  expect(actors.map(a=>a.id)).toEqual(['lyra','astrid','evalin','a','b','c']);
  expect(new Set(actors.map(a=>a.q+','+a.r)).size).toBe(6);
  for(const a of actors)expect(Math.hypot(a.x-actors[0].x,a.y-actors[0].y)+radius).toBeLessThan(size/4);
  expect(encounter().actors).toHaveLength(8);
  const list=mobileSeries();
  expect(list.map(p=>p.variant)).toEqual(['before','mobile','after']);
  for(const p of list)expect(p).toMatchObject({pitch:80,camera:'map',lens:'off',terrain:'3d',quality:'max3d'});
  const sample={actors:6,camera:'map',interval:{count:360,p95:16.8},fps:60,over50:0,sunSize:1024};
  const report={scene:[sample],releases:{},events:{}};
  const run={...list[1],actors:6,duration:6000,report,index:2,zoom:2};
  expect(verdict(report,run)).toBe('Ofullständig figurkontroll');
  report.coverage={samples:358,rows:Array.from({length:5},()=>({samples:358,empty:0})),held:0};
  expect(verdict(report,run)).toBe('Ofullständig figurkontroll');
  report.coverage.rows.push({samples:357,empty:0});
  expect(verdict(report,run)).toBe('Ofullständig figurkontroll');
  report.coverage.rows[5].samples=358;
  expect(verdict(report,run)).toBe('Inom testgränserna');
  report.coverage.held=1;
  expect(verdict(report,run)).toBe('Kontrollera figurtäckningen');
  report.coverage.held=0;
  report.coverage.rows[0].empty=1;
  expect(verdict(report,run)).toBe('Kontrollera figurtäckningen');
  const text=compactReport({plan:'mobile',list,width:390,height:390,dpr:2.6},[run]);
  expect(text).toContain('Mobil 155');
  expect(text).toContain('solskugga 1024 px');
  expect(text).toContain('tomma figurprov 1');
  sample.camera='fight';
  expect(verdict(report,run)).toBe('Fel kartkamera');
});

it('limits the map policy to touch 3D and MAX, and lets the trial pin either path',()=>{
  const max=boardProfile('max3d');
  expect(mobileBoard(max)).toBe(false);
  expect(mobileBoard({...max,mobileBoard155:true})).toBe(true);
  vi.stubGlobal('matchMedia',q=>({matches:q==='(pointer: coarse)'}));
  expect(mobileBoard(max)).toBe(true);
  expect(mobileBoard({...max,mobileBoard155:false})).toBe(false);
  expect(mobileBoard(boardProfile('real3d'))).toBe(true);
  for(const profile of [presets.film3d.pixi,boardProfile('base3d'),{...max,camera2:true}]){
    expect(mobileBoard(profile)).toBe(false);
  }
});

it.each([4,6])('distributes %i segments without dropping tips, short strands or reversing winding',segments=>{
  for(const astrid of [true,false]){
    const ns=astrid?[2,3,7,22,32,55,211]:[22,22,22];
    const job=astrid?{lengths:Uint16Array.from(ns),uint32:true}:{len:22,uint32:false};
    const output=overviewMesh({...job,count:ns.length,size:ns.reduce((s,n)=>s+(n-1)*6,0),segments,balanced:true});
    let k=0,base=0;
    for(const n of ns){
      const parts=Math.min(n-1,segments);
      let a=base;
      for(let j=1;j<=parts;j++){
        const b=base+2*Math.round((n-1)*j/parts);
        expect(b).toBeGreaterThan(a);
        expect([...output.slice(k,k+6)]).toEqual(astrid?[a,b,a+1,a+1,b,b+1]:[a,a+1,b,b,a+1,b+1]);
        k+=6;a=b;
      }
      base+=2*n;
      expect(a).toBe(base-2);
    }
    expect(k).toBe(output.length);
  }
});

it('finishes the active level before warmup and restores the complete rig on zoom',()=>{
  let worker;
  vi.stubGlobal('Worker',class{
    constructor(){worker=this;}
    postMessage(job){this.data=overviewMesh(job);}
    terminate(){}
  });
  const full=new Geometry3D({positions:new Float32Array(2*22*30*3),indices:new Uint16Array(21*6*30),dynamic:true});
  full.hairData={len:22,count:30};
  const node={geometry:full},pos={x:0,y:0,z:0};
  const detail=boardDetail(node,'lyra',{...boardProfile('max3d'),mobileBoard155:true},new AbortController().signal);
  const rect={h:1014,cam:{ortho:true,k:135,ch:1014}};
  try{
    detail.update(rect,pos);
    expect(detail.preparing).toBe(true);
    worker.onmessage({data:worker.data});
    expect(detail.preparing).toBe(false);
    expect(node.geometry.indices.length).toBe(30*6*6);
    expect(node.geometry.hairData).toBe(full.hairData);
    detail.update({...rect,cam:{near:true}},pos);
    expect(node.geometry).toBe(full);
    expect(full.indices.length).toBe(21*6*30);
  }finally{detail.destroy();full.destroy(true);}
});
