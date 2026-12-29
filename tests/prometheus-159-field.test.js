import {readFileSync} from 'node:fs';
import {afterEach,expect,it,vi} from 'vitest';
import {guardFactory} from '../features/map/prometheus/pixi-guard.js';
import {guardLevel} from '../features/map/prometheus/guard-field.js';
import {overviewMesh} from '../features/map/prometheus/actor-reduce.js';
import {presets} from '../features/map/prometheus/quality.js';
import {trial} from '../dev-tests/prometheus-158/trial.js';

const profiles=[presets.film3d.pixi,{...presets.max3d.pixi,camera2:true}];
const setup=()=>vi.stubGlobal('fetch',async url=>new Response(readFileSync(url)));
afterEach(()=>vi.unstubAllGlobals());

it('enforces the subpixel limit independently of camera, viewport density and warm levels',()=>{
  const actor={id:'extra',background:true};
  const rect={cam:{cw:640,ch:480,ortho:true},w:640,h:480};
  const level=(k,last=0)=>guardLevel({...rect,cam:{...rect.cam,k}},Infinity,actor,last);
  expect(level(24)).toBe(1);
  expect(level(59)).toBe(2);
  expect(level(63,2)).toBe(2);
  expect(level(63)).toBe(3);
  expect(level(67,2)).toBe(3);
  expect(level(241,5)).toBe(0);
  const lens={...rect,principals:1,cam:{cw:640,ch:480,F:300,near:true}};
  expect(guardLevel(lens,5,actor,0)).toBe(4); // 500 / 5 pixels per unit at the corner
  expect(guardLevel({...lens,w:1280},5,actor,0)).toBe(5);
  expect(guardLevel(lens,2,actor,5)).toBe(0);
  for(const z of [-1,0,Infinity,NaN])expect(guardLevel(lens,z,actor,1)).toBe(0);
});

function headFaces(g){
  const joints=g.attributes.aJoints.buffer.data,faces=[],indices=g.indices;
  const head=v=>joints[4*v]===6||joints[4*v]===7;
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    if(head(a)||head(b)||head(c))faces.push(a,b,c);
  }
  return faces;
}

it('shares a worker across the entire field, preserves skull and jaw faces and restores a promoted extra immediately',async()=>{
  setup();
  const scope={};
  vi.stubGlobal('self',scope);
  await import('../features/map/prometheus/actor-overview-worker.js');
  let jobs=0,transfers=0;
  vi.stubGlobal('Worker',class{
    postMessage(job){
      jobs++;
      const data=structuredClone(job);
      queueMicrotask(()=>{
        scope.postMessage=(reply,transfer)=>{
          transfers+=transfer.length;
          this.onmessage({data:structuredClone(reply,{transfer})});
        };
        scope.onmessage({data});
      });
    }
    terminate(){}
  });
  const scene=trial('field',1888,profiles);
  const {rect,items}=scene(0)[0],p=items[0];
  const totals=[];
  for(const profile of [{...profiles[0],reference158:true},{...profiles[0],reference159:true},profiles[0]]){
    const factory=await guardFactory(undefined,profile),actor=factory.create();
    try{
      const original=actor.node.children.map(m=>m.geometry);
      actor.pose(p);
      const pose=actor.skeleton.inverseBindMatrices.slice();
      actor.detail(rect,p);
      expect(actor.visibleTriangles).toBe(172020);
      await vi.waitUntil(()=>!actor.pending158);
      actor.detail(rect,p);
      const total=actor.visibleTriangles*19+172020;
      totals.push(total);
      if(profile!==profiles[0])continue;
      const levels=[];
      for(const k of [24,59,90,140,200]){
        actor.detail({...rect,cam:{...rect.cam,k}},p);
        levels.push(actor.visibleTriangles);
        for(const [i,m] of actor.node.children.entries()){
          const g=m.geometry;
          if(m.label!=='body')expect(g).toBe(original[i]);
          if(g===original[i])continue;
          expect(g.indices.byteLength%4).toBe(0);
          expect(g.indices.every(v=>v*3<g.positions.length)).toBe(true);
          expect(g.attributes.aPosition.buffer).toBe(original[i].attributes.aPosition.buffer);
          expect(headFaces(g)).toEqual(headFaces(original[i]));
        }
      }
      expect(levels).toEqual(levels.slice().sort((a,b)=>a-b));
      expect(levels[4]).toBeLessThan(172020);
      expect(actor.skeleton.inverseBindMatrices).toEqual(pose);
      for(const flag of ['active','target','incoming','hitZone','cue','cameraZone','brace','windup']){
        actor.detail(rect,{...p,[flag]:true});
        actor.node.children.forEach((m,i)=>expect(m.geometry).toBe(original[i]));
        actor.detail(rect,p);
        expect(actor.visibleTriangles).toBe(levels[1]);
      }
      if(process.env.FIELD_159_REPORT)console.log(JSON.stringify({levels,totals,jobs,transfers}));
    }finally{factory.destroy();}
  }
  expect(totals.slice(0,2)).toEqual([3440400,2645858]);
  expect(totals[2]).toBeLessThan(totals[1]*.83);
  expect(jobs).toBe(6);
  expect(transfers).toBeGreaterThan(6);
});

it.each(['real3d','base3d'])('keeps the %s Camera 2 principal full and falls back safely without a worker',async preset=>{
  setup();
  const profile={...presets[preset].pixi,camera2:true};
  const {rect,items}=trial('field',1014,profiles)(0)[1];
  const p={...items[0],id:'extra',active:false,background:true};
  for(const offline of [false,true]){
    vi.stubGlobal('Worker',class{
      constructor(){if(offline)throw Error('Unavailable');}
      postMessage(job){queueMicrotask(()=>this.onmessage({data:overviewMesh(structuredClone(job))}));}
      terminate(){}
    });
    const factory=await guardFactory(undefined,profile),actor=factory.create();
    try{
      const cam=rect.cam;
      actor.node.position.set(-5*cam.tx,0,-5*cam.tz);
      actor.pose(p);
      actor.detail(rect,p);
      await vi.waitUntil(()=>!actor.pending158);
      actor.detail(rect,p);
      if(offline)expect(actor.visibleTriangles).toBe(172020);
      else expect(actor.visibleTriangles).toBeLessThan(172020);
      actor.detail(rect,{...p,background:false});
      expect(actor.visibleTriangles).toBe(172020);
      actor.detail({...rect,cam:{...cam,focus:p.id}},p);
      expect(actor.visibleTriangles).toBe(172020);
    }finally{factory.destroy();}
  }
});

it('bounds a chain of short edges from the original point and refuses cross-bone, fold and seam collapses',()=>{
  const job={
    positions:new Float32Array([0,0,0,.009,0,0,.018,.001,0,0,0,.1]),
    normals:new Float32Array([0,0,1,0,0,1,0,0,1,0,0,1]),
    indices:new Uint32Array([0,1,2,0,3,1,0,2,3,1,3,2]),
    rigidJoints:new Uint8Array(16),limits:[.01,.005]
  };
  const [coarse,fine]=overviewMesh(job);
  expect([...coarse]).toEqual([0,2,3,0,3,2]);
  expect(fine).toBeNull();
  const original=job.indices;
  job.indices=original.slice(0,6);
  expect(overviewMesh(job)).toEqual([null,null]);
  job.indices=original;
  job.rigidJoints[4]=1;
  expect(overviewMesh(job)).toEqual([null,null]);
  job.rigidJoints[4]=0;
  job.normals[5]=-1;
  expect(overviewMesh(job)).toEqual([null,null]);
});

it('does not publish the first surface if the worker fails on the second',async()=>{
  setup();
  let requests=0;
  vi.stubGlobal('Worker',class{
    postMessage(job){
      requests++;
      if(requests===2)throw Error('Worker lost');
      queueMicrotask(()=>this.onmessage({data:overviewMesh(structuredClone(job))}));
    }
    terminate(){}
  });
  const {rect,items}=trial('field',1014,profiles)(0)[0];
  const factory=await guardFactory(undefined,profiles[0]),actor=factory.create();
  try{
    actor.detail(rect,items[0]);
    await vi.waitUntil(()=>!actor.pending158);
    actor.detail(rect,items[0]);
    expect(requests).toBe(2);
    expect(actor.visibleTriangles).toBe(172020);
  }finally{factory.destroy();}
});
