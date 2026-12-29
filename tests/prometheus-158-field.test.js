import {readFileSync} from 'node:fs';
import {afterEach,expect,it,vi} from 'vitest';
import {Container3D,RenderPassBit} from '@pixi/3d';
import {field,trial} from '../dev-tests/prometheus-158/trial.js';
import {guardStats,pixels,timing} from '../dev-tests/prometheus-158/metrics.js';
import {battleModels} from '../features/map/prometheus/pixi-scene.js';
import {guardFactory} from '../features/map/prometheus/pixi-guard.js';
import {overviewMesh} from '../features/map/prometheus/actor-reduce.js';
import {project} from '../features/map/prometheus/pixi-camera.js';
import {fieldLevel} from '../features/map/prometheus/guard-field.js';
import {presets} from '../features/map/prometheus/quality.js';

const profiles=[presets.film3d.pixi,{...presets.max3d.pixi,camera2:true}];
const setup=()=>vi.stubGlobal('fetch',async url=>new Response(readFileSync(url)));
afterEach(()=>vi.unstubAllGlobals());

it('measures simultaneous intervals and rejects an empty or differently sized image',()=>{
  expect(timing([10,26,42,110])).toEqual({pairs:4,fps:30,p95:68,long:1,max:68});
  expect(pixels([1,1,1,255,1,1,1,255],[1,1,1,255,9,10,1,254]))
    .toEqual({total:2,large:1,changed:1,peak:9,mean:2.25});
  expect(()=>pixels([0,0,0,0],[0,0,0,0])).toThrow();
  expect(()=>pixels([1],[1,2])).toThrow();
});

it('preserves the full field through four focus changes with shared geometry and separate poses',async()=>{
  setup();
  let workers=0,jobs=0;
  vi.stubGlobal('Worker',class{
    constructor(){workers++;}
    postMessage(job){
      jobs++;
      const copy=structuredClone(job);
      queueMicrotask(()=>this.onmessage({data:overviewMesh(copy)}));
    }
    terminate(){}
  });
  const scene=trial('field',1888,profiles);
  const ctrl=new AbortController(),root=new Container3D(),cast=battleModels({root},ctrl.signal,profiles[0]);
  const rig=new Map();
  function draw(t){
    const [{items,rect},shot]=scene(t),sample={triangles:0,drawn:0,inspectActor:(actor,p)=>rig.set(p.id,actor)};
    const ready=cast.update(items,rect,sample);
    return {ready,sample,rect,subject:shot.subject};
  }
  try{
    await vi.waitUntil(()=>draw(0).ready.length===20&&!cast.update.pending158(),{timeout:20000});
    const subjects=new Set();
    for(const t of [0,1500,3000,4500]){
      const {ready,sample,subject,rect}=draw(t);
      subjects.add(subject);
      expect(ready.map(p=>p.id)).toEqual(field.map(p=>p[0]));
      expect(sample.drawn).toBe(20);
      expect(sample.culledTriangles||0).toBe(0);
      expect(sample.triangles).toBeLessThan(20*172020*.85);
      expect(rig.get(subject).visibleTriangles).toBe(172020);
      expect(new Set(ready.map(p=>rig.get(p.id).skeleton)).size).toBe(20);
      const extras=ready.filter(p=>p.id!==subject).map(p=>rig.get(p.id));
      for(const actor of extras){
        expect(actor.node.children[0].geometry).toBe(extras[0].node.children[0].geometry);
        for(const [i,mesh] of actor.node.children.entries()){
          const full=rig.get(subject).node.children[i].geometry;
          if(mesh.label!=='body')expect(mesh.geometry).toBe(full);
          expect(mesh.geometry.attributes.aPosition.buffer).toBe(full.attributes.aPosition.buffer);
          expect(mesh.visible).toBe(true);
        }
      }
      if(!t){
        const stats=guardStats(extras[0],rect);
        expect(stats.total).toBe(extras[0].visibleTriangles);
        expect(stats.area1).toBeGreaterThan(stats.total*.9);
        expect(stats.edge3).toBeLessThan(stats.total);
        if(process.env.FIELD_158_REPORT)console.log(JSON.stringify({stats,triangles:sample.triangles}));
      }
    }
    expect(subjects.size).toBe(4);
    expect(workers).toBe(1);expect(jobs).toBe(3);
  }finally{ctrl.abort();cast.destroy();}
},30000);

it('restores a full moving rig at a cut and retains shadows when posed sections cross the viewport',async()=>{
  setup();
  const factory=await guardFactory(undefined,profiles[0]);
  const actor=factory.create(),scene=trial('field',768,profiles);
  const {rect,items}=scene(0)[0],p=items[0];
  const cam=rect.cam;
  let omitted=0,partial=0;
  try{
    const scale=(k,prev)=>fieldLevel({...rect,cam:{...cam,k}},actor.node.position,p,prev);
    expect(scale(70,false)).toBe(true);
    expect(scale(80,true)).toBe(true);
    expect(scale(80,false)).toBe(false);
    expect(scale(90,true)).toBe(false);
    expect(fieldLevel(rect,actor.node.position,{...p,active:true},true)).toBe(false);
    for(const t of [0,.5,1.3,1.6,2.4]){
      actor.pose({...p,t,incoming:t<1.6,kind:'down'});
      const m=actor.skeleton.inverseBindMatrices;
      for(const sign of [-1,1])for(const x of [0,16.3,16.65,17,20]){
        actor.node.position.x=sign*x;
        actor.detail(rect,p);
        if(actor.clipped.size&&actor.clipped.size<7)partial++;
        for(const mesh of actor.node.children){
          expect(mesh.castShadow).toBe(true);
          if(!(mesh.renderPassMask&RenderPassBit.OPAQUE)){
            omitted++;
            const g=mesh.geometry,joints=g.attributes.aJoints.buffer.data;
            for(let i=0,j=0;i<g.positions.length;i+=3,j+=4){
              const o=joints[j]*16,a=g.positions[i],b=g.positions[i+1],d=g.positions[i+2];
              const v=k=>m[o+k]*a+m[o+k+4]*b+m[o+k+8]*d+m[o+k+12];
              const [u]=project(cam,sign*x+v(0),v(1),v(2));
              if(u>=0&&u<=rect.w)throw Error('Visible part rejected');
            }
          }
        }
      }
    }
    expect(omitted).toBeGreaterThan(0);expect(partial).toBeGreaterThan(0);
    actor.node.position.x=0;actor.detail(rect,p);
    expect(actor.clipped.size).toBe(0);
    expect(actor.node.children.every(m=>m.renderPassMask&RenderPassBit.OPAQUE)).toBe(true);
  }finally{factory.destroy();}
});

it('binds two new extras in the first frame when their shared equipment is already resident',async()=>{
  setup();
  const ctrl=new AbortController(),root=new Container3D(),cast=battleModels({root},ctrl.signal,profiles[1]);
  const {rect,items}=trial('field',768,profiles)(0)[1];
  const subject=items[0],background=id=>({...subject,id,y:subject.y-2,background:true,active:false});
  const first=[subject,background('a'),background('b')];
  try{
    await vi.waitUntil(()=>cast.update(first,rect).length===3,{timeout:10000});
    const next=[subject,background('c'),background('d')];
    expect(cast.update(next,rect).map(p=>p.id)).toEqual([subject.id,'c','d']);
    expect(root.children.filter(n=>n.visible)).toHaveLength(3);
  }finally{ctrl.abort();cast.destroy();}
});
