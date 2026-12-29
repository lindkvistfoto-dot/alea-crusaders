import {expect,it} from 'vitest';
import {encounter,mount} from '../dev-tests/bystrid-rotation/trial.js';
import {orbitSeries,diagnostics,verdict,cameraStats,marginLabel,compareReference,compactReport} from '../dev-tests/bystrid-rotation/benchmark.js';

const run={actors:8,dual:true,lens:'max3d',duration:6000};
const pace={interval:{count:359,p95:16.9},fps:60,over50:0};
const data=motion=>({
  scene:[{...pace,actors:8,goal:60,width:1024,height:1024,backend:'WebGPU'}],
  camera2:{frames:360,motion,profiles:[{mode:'max3d'}]},events:{},releases:{}
});

it('holds the 3D board and cast fixed over three pitches and three lens settings',()=>{
  const plan=orbitSeries();
  expect(plan).toHaveLength(9);
  for(const pitch of [35,60,80]){
    const group=plan.filter(p=>p.pitch===pitch);
    expect(group.map(p=>p.lens).sort()).toEqual(['max3d','off','real3d']);
    expect(group.every(p=>p.terrain==='3d'&&p.quality==='real3d')).toBe(true);
  }
  const opts={terrain:'3d',quality:'max3d',lens:'max3d'};
  const variants=diagnostics(opts);
  expect(variants.map(v=>v.variant)).toEqual(['reference','noShadows','noLighting','noEffects','noInlays','flat','repeat']);
  expect(variants[0]).toMatchObject(opts);
  expect(variants.at(-1)).toMatchObject(opts);
  expect(variants[5].terrain).toBe('2d');
});

it('renders all four production marker tones on eight tokens',()=>{
  const nodes=[];
  const element=tag=>{
    const node={tag,attrs:{},append(){},setAttribute(key,value){this.attrs[key]=value;}};
    nodes.push(node);return node;
  };
  mount({...element('svg'),replaceChildren(){},ownerDocument:{createElementNS:(_,tag)=>element(tag)}},encounter(),1);
  const tones=nodes.map(n=>n.attrs['data-living-marker']).filter(Boolean);
  expect(tones).toHaveLength(8);
  expect(new Set(tones)).toEqual(new Set(['turn','ruby','emerald','sapphire']));
});

it('does not award 60/60 for a slow or partially sampled second camera',()=>{
  expect(verdict(data(pace),run)).toBe('Inom testgränserna');
  expect(verdict(data({...pace,interval:{count:179,p95:33},fps:30}),run)).toContain('Utanför');
  expect(verdict(data({...pace,interval:{count:200,p95:17}}),run)).toContain('kort');
  expect(verdict(data({...pace,over50:5}),run)).toContain('Utanför');
  expect(verdict(data(null),run)).toContain('kort');
  const software=data(pace);
  software.camera2.profiles[0].software=true;
  expect(verdict(software,run)).toBe('Mjukvarurendering');
});

it('reports signed P95 margin per camera, preserving missing or insufficient GPU samples',()=>{
  expect(cameraStats(data(pace).camera2,true)).toMatchObject({fps:60,gpuMargin:null});
  const k1=cameraStats({...pace,width:900,height:900,cpu:{count:300,median:4,p95:6},gpu:{count:33,median:10,p95:17}});
  expect(k1).toMatchObject({cpuMargin:10.67,gpuMargin:-.33});
  expect(cameraStats({gpu:{count:9,p95:1}}).gpuMargin).toBeNull();
  const first={...run,variant:'reference',index:1,report:data(pace),k1,assessment:'Inom testgränserna',pitch:35};
  const next={...first,index:2,variant:'noEffects',k1:{...k1,gpuMedian:7.5}};
  expect(compareReference(next,first)).toContain('GPU -2,5 ms');
  expect(compareReference({...next,pitch:80},first)).toBeUndefined();
  expect(compareReference({...next,assessment:'Mjukvarurendering'},first)).toBeUndefined();
  const text=compactReport({list:[first,next],width:450,height:450,dpr:2},[first,next]);
  expect(text).toContain('Utan bildeffekter');
  expect(text).not.toContain('undefined');
});

it('separates the camera peak from the latest map sample and labels the GPU budget',()=>{
  const {camera2,scene}=data(pace);
  scene[0].triangles=400;
  camera2.profiles[0].peakTriangles=900;
  expect(cameraStats(scene[0]).triangles).toBe(400);
  expect(cameraStats(camera2,true).triangles).toBe(900);
  expect([null,-.01,0,1.99,2,3.99,4].map(marginLabel))
    .toEqual(['För få prov','Över budget','Liten','Liten','Måttlig','Måttlig','God']);
});
