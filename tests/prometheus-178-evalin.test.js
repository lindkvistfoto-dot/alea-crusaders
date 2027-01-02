import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {expect,it,vi} from 'vitest';
import {Geometry3D,Material3D,Mesh3D,RenderPassBit} from '@pixi/3d';
import {evalin178,probes178} from '../dev-tests/prometheus-173/evalin178.js';
import {evalinModel} from '../features/map/prometheus/evalin-42.js';
import {buildSurfaces} from '../features/map/prometheus/ally-surface.js';
import {refine} from '../features/map/prometheus/evalin-detail.js';
import manifest from '../features/map/prometheus/evalin-max/manifest.json';

const totals={feathers:5349952,body:1395228,clothes:2942324,equipment:29832};
const max=9717336;
const p={id:'evalin',model:'evalin',shown:true};
const actor=(...children)=>({node:{visible:true,children}});
function mesh(label,n){
  return {label,visible:true,castShadow:true,material:{},children:[],geometry:{indexCount:n*3},
    get renderPassMask(){return RenderPassBit.OPAQUE|(this.castShadow?RenderPassBit.SHADOW:0);}};
}
function assemble(){
  // Use real exports and the runtime-generated 136 feather and 42 spear
  // meshes. The large MAX buffers are represented by their index counts.
  const bytes=gunzipSync(readFileSync(new URL('../features/map/prometheus/evalin-42.bin',import.meta.url)));
  const rig=evalinModel(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  const parts=[];
  refine(parts);
  parts.push(...buildSurfaces('evalin',rig,true,true));
  return actor(...Object.entries(manifest.triangles).map(([k,n])=>mesh('body/'+k,n)),
    ...parts.map(part=>mesh((part.spear?'spear/':'body/')+part.name,part.data.indices.length/3)));
}
function draw(exp,person,sample={},pose=p){
  exp.inspectActor(person,pose);
  exp.beforeRender(null,null,[pose],{},sample);
  return sample;
}

it('accounts once for every MAX material, generated coverts and equipped spear',()=>{
  const rig=assemble(),exp=evalin178('control');
  const sample=draw(exp,rig,{triangles:max});
  expect(sample.triangles).toBe(max);
  expect(rig.node.children.every(m=>m.visible&&m.castShadow)).toBe(true);
  const stats=exp.stats();
  expect(stats).toMatchObject({applied:true,peakTriangles:max,peakShadow:max,unclassified:0,affectedFrames:0});
  expect(stats.surfaces).toHaveLength(20);
  expect(stats.surfaces.find(s=>s.label==='body/featherCoverts').peakTriangles).toBe(11760);
  for(const [key,n] of Object.entries(totals))expect(stats.groups[key].peakTriangles).toBe(n);
  expect(probes178.map(p=>p.key)).toEqual([...Object.keys(totals),'shadowOnly']);
  expect(evalin178('target')).toBeUndefined();
});

it.each(Object.entries(totals))('isolates %s in colour and shadow for exactly one draw',(key,n)=>{
  const rig=assemble(),exp=evalin178(key);
  const sample=draw(exp,rig,{triangles:max+300});
  expect(sample.triangles).toBe(max+300-n);
  expect(exp.stats()).toMatchObject({applied:true,affectedFrames:1,hiddenTriangles:n,omittedShadowTriangles:n});
  expect(rig.node.children.filter(m=>!m.visible).reduce((sum,m)=>sum+m.geometry.indexCount/3,0)).toBe(n);
  exp.afterRender();
  expect(rig.node.children.every(m=>m.visible&&m.castShadow)).toBe(true);
  draw(exp,rig);
  exp.destroy();
  expect(rig.node.children.every(m=>m.visible&&m.castShadow)).toBe(true);
});

it('suppresses only live Evalin shadow passes, preserving colour and pre-existing disabled flags',()=>{
  const g=new Geometry3D({positions:new Float32Array(9),indices:new Uint16Array([0,1,2])});
  const material=new Material3D();
  const a=new Mesh3D({label:'body/eyes',geometry:g,material,castShadow:true});
  const b=new Mesh3D({label:'body/scales',geometry:g,material,castShadow:false});
  const exp=evalin178('shadowOnly');
  const sample=draw(exp,actor(a,b),{triangles:2});
  expect(sample.triangles).toBe(2);
  expect(exp.stats()).toMatchObject({peakTriangles:2,peakShadow:1,hiddenTriangles:0,omittedShadowTriangles:1});
  expect(a.renderPassMask).toBe(RenderPassBit.OPAQUE);
  expect(b.renderPassMask).toBe(RenderPassBit.OPAQUE);
  exp.afterRender();
  expect(a.renderPassMask).toBe(RenderPassBit.OPAQUE|RenderPassBit.SHADOW);
  expect(b.castShadow).toBe(false);
  a.destroy();b.destroy();material.destroy();g.destroy();
});

it('retains unclassified surfaces, hidden gear, background slots and other actors',()=>{
  const m=mesh('body/feather',4),u=mesh('body/featherFuture',5),s=mesh('spear/oak',7);
  const rig=actor(m,u,s),exp=evalin178('feathers');
  s.visible=false;
  for(const a of [{...p,background:true},{...p,shown:false},{...p,id:'lyra',model:'lyra'}]){
    draw(exp,rig,{},a);
    expect(m.visible).toBe(true);
  }
  draw(exp,rig);
  expect(exp.stats()).toMatchObject({visibleFrames:1,applied:false,unclassified:5,peakTriangles:9});
  expect(u.visible).toBe(true);
  exp.reset();
  expect(m.visible).toBe(true);
  expect(s.visible).toBe(false);
  expect(exp.stats().surfaces).toEqual([]);
});

it('attributes delayed K2 receipts once and keeps them separate from prior warm-up draws',()=>{
  const exp=evalin178('body'),rig=actor(mesh('body/eyes',2));
  const capture=()=>draw(exp,rig,{receiveGPU:vi.fn(),receiveShadowGPU:vi.fn()});
  const early=capture();
  exp.reset();
  const late=capture();
  early.receiveGPU(50);
  early.receiveShadowGPU(14,0);
  late.receiveGPU(7);
  late.receiveGPU(7);
  late.receiveShadowGPU(1,1);
  late.receiveShadowGPU(3,0);
  expect(exp.stats()).toMatchObject({frames:1,gpu:{count:1,median:7},sun:{count:1,median:3}});
  exp.destroy();
});
