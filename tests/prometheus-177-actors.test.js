import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {expect,it,vi} from 'vitest';
import {probe177,probes177} from '../dev-tests/prometheus-173/actors177.js';
import {createAstrid86} from '../features/map/prometheus/pixi-motion.js';
import lyra from '../features/map/prometheus/lyra-139/maxi.json';

const group=(...children)=>({children,visible:true});
const mesh=(label,triangles=3)=>({...group(),label,geometry:{indexCount:3*triangles},material:{}});
const person=(id,...parts)=>({p:{id,model:id.length===1?'guard':id,shown:true},actor:{node:group(...parts)}});
function draw(probe,list,sample={}){
  for(const {actor,p} of list)probe.inspectActor(actor,p);
  probe.beforeRender(null,null,list.map(x=>x.p),{},sample);
  return sample;
}

it('isolates each combatant by ID even with shared guard geometry, keeping light and pose nodes',()=>{
  const expected=['lyra','astrid','evalin','fire','a','b','c','d'];
  expect(probes177.filter(p=>p.part==='A').map(p=>p.key)).toEqual(expected);
  const cast=expected.map(id=>person(id,mesh('body'),group()));
  const shared=cast[4].actor.node.children[0].geometry;
  for(const {actor} of cast.slice(5))actor.node.children[0].geometry=shared;
  for(const id of expected){
    const probe=probe177(id);
    const sample=draw(probe,cast,{triangles:24,drawn:8});
    expect(sample).toMatchObject({triangles:21,drawn:7});
    for(const {actor,p} of cast){
      expect(actor.node.children[0].visible).toBe(p.id!==id);
      expect(actor.node.children[1].visible&&actor.node.visible&&p.shown).toBe(true);
    }
    expect(probe.stats()).toMatchObject({key:id,applied:true,affectedFrames:1,hiddenTriangles:3,unseen:[]});
    probe.destroy();
    expect(cast.every(({actor})=>actor.node.children[0].visible)).toBe(true);
  }
  expect(probe177('target')).toBeUndefined();
});

it('tracks background once per lens frame, ignoring invisible nodes and using the live role on promotion',()=>{
  const probe=probe177('background');
  const a=person('a',mesh('body')),b=person('b',mesh('body')),c=person('c',mesh('body'));
  b.p.background=c.p.background=true;
  const invisible=mesh('blade');
  invisible.visible=false;
  b.actor.node.children.push(invisible);
  const sample=draw(probe,[a,b,c],{triangles:9,drawn:3,extras:2,backgroundTriangles:6,
    models:{main:{guard:3},background:{guard:6}},receiveGPU:vi.fn()});
  expect(sample).toMatchObject({triangles:3,drawn:1,extras:0,backgroundTriangles:0,
    models:{main:{guard:3},background:{guard:0}}});
  probe.afterRender();
  b.p.background=false;
  const next=draw(probe,[b],{receiveGPU:vi.fn()});
  expect(b.actor.node.children[0].visible).toBe(true);
  expect(invisible.visible).toBe(false);
  next.receiveGPU(4);
  sample.receiveGPU(7);
  const report=probe.stats();
  expect(report).toMatchObject({affectedFrames:1,frames:2,peakHidden:6,gpu:{count:1,median:7}});
  expect(report.byProbe.background).toMatchObject({visibleFrames:1,triangles:6,gpu:{count:1,median:7}});
  expect(report.byActor.b).toMatchObject({visibleFrames:2,backgroundFrames:1,affectedFrames:1,gpu:{count:2}});
  probe.destroy();
});

it.each([
  ['lyraHair',['hair']],
  ['lyraBody',['body']],
  ['lyraClothes',['hood','sjal','cloak','skirt','sleeves','belt','boots','lace']]
])('uses all and only the intended Lyra 139 surfaces for %s', (key,labels)=>{
  const probe=probe177(key);
  const parts=lyra.parts.map(p=>mesh('131/'+p.id,p.triangles));
  for(const item of parts)if(item.label==='131/hair'){
    item.geometry.originalTriangles=item.geometry.indexCount/3;
    item.geometry.indices={length:1e7};
  }
  const staff=mesh('131/staff/gold'),fire=mesh('Element163/form');
  const target=person('lyra',...parts,staff,fire);
  const sample=draw(probe,[target],{triangles:lyra.total+6,drawn:1});
  const n=lyra.parts.reduce((sum,p)=>sum+(labels.includes(p.id)?p.triangles:0),0);
  expect(n).toBeGreaterThan(0);
  expect(sample).toMatchObject({triangles:lyra.total+6-n,drawn:1});
  expect(probe.stats().byProbe[key]).toMatchObject({visibleFrames:1,triangles:n});
  expect(parts.every((v,i)=>v.visible!==labels.includes(lyra.parts[i].id))).toBe(true);
  expect(staff.visible&&fire.visible).toBe(true);
  probe.afterRender();
  expect(parts.every(v=>v.visible)).toBe(true);
  probe.destroy();
});

it('keeps reference geometry intact and attaches delayed timestamps to the correct subjects and surfaces',()=>{
  const probe=probe177('control');
  const lyra=person('lyra',mesh('131/hair'),mesh('131/hair'),mesh('131/body'));
  const receiveGPU=vi.fn(),receiveShadowGPU=vi.fn();
  const sample=draw(probe,[lyra],{receiveGPU,receiveShadowGPU,triangles:9});
  expect(sample.triangles).toBe(9);
  expect(lyra.actor.node.children.every(n=>n.visible)).toBe(true);
  probe.afterRender();
  const other=draw(probe,[person('d',mesh('body'))],{receiveGPU:vi.fn()});
  other.receiveGPU(2);
  sample.receiveGPU(12);
  sample.receiveShadowGPU(1,1);
  sample.receiveShadowGPU(3,0);
  expect(receiveGPU).toHaveBeenCalledWith(12);
  expect(receiveShadowGPU.mock.calls).toEqual([[1,1],[3,0]]);
  const r=probe.stats();
  expect(r).toMatchObject({frames:2,affectedFrames:0,hiddenTriangles:0,gpu:{count:2,mean:7}});
  expect(r.byProbe.lyraHair.gpu).toEqual({count:1,median:12,mean:12,p95:12});
  expect(r.byActor.lyra.sun).toMatchObject({count:1,median:3});
  expect(r.byActor.d.gpu.median).toBe(2);
  expect(r.byActor.d.sun).toBeNull();
  expect(r.byProbe.lyraClothes.gpu).toBeNull();
  probe.destroy();
});

it('separates Astrid’s sword triangles on shared batches, retaining untouched skinning, materials and buffers',()=>{
  // The K2 background tier uses this rig and the same palette as MAX.
  const raw=gunzipSync(readFileSync(new URL('../features/map/prometheus/astrid-86-film.bin',import.meta.url)));
  const actor=createAstrid86(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),
    {shadows:'ultra',camera2:true});
  actor.shield.visible=true;
  const p={id:'astrid',model:'astrid',shown:true};
  const meshes=[...actor.node.children.filter(m=>m.geometry),...actor.shield.children];
  const originals=meshes.map(m=>m.geometry);
  try{
    for(const key of ['control','astridArmor','astridGear']){
      const probe=probe177(key);
      const sample=draw(probe,[{actor,p}],{triangles:377657});
      const n=key==='control'?0:key==='astridGear'?8889:150288;
      expect(sample.triangles).toBe(377657-n);
      const stats=probe.stats();
      expect(stats).toMatchObject({applied:true,hiddenTriangles:n,unbound:0});
      expect(stats.byProbe.astridGear.triangles).toBe(8889);
      const changed=meshes.filter((m,i)=>m.geometry!==originals[i]);
      expect(changed.length).toBe(key==='control'?0:3);
      for(const m of changed){
        const full=originals[meshes.indexOf(m)],g=m.geometry;
        expect(g.attributes.aJoints.buffer).toBe(full.attributes.aJoints.buffer);
        const joints=g.attributes.aJoints.buffer.data;
        expect(g.indices.every(i=>(joints[4*i]===70)===(key==='astridArmor'))).toBe(true);
      }
      expect(actor.shield.children.every(m=>m.visible===(key!=='astridGear'))).toBe(true);
      probe.destroy();
      expect(meshes.every((m,i)=>m.visible&&m.geometry===originals[i])).toBe(true);
      expect(originals.every(g=>g.indices.length>0&&g.attributes.aPosition.buffer.data.length>0)).toBe(true);
    }
  }finally{actor.destroy();}
});

it('retains morph weights on whole pieces and refuses ambiguous bindings',()=>{
  const probe=probe177('astridArmor');
  const pad=mesh(''),strap=mesh('');
  for(const m of [pad,strap]){
    m.material.extraBits=[{name:'alea05leather'}];
    m.weights=new Float32Array([.6]);
    m.geometry={indices:new Uint16Array([0,1,2]),topology:'triangle-list',morphTargetCount:1,
      attributes:{aJoints:{buffer:{data:new Uint8Array(12)},stride:4},
        aWeights:{buffer:{data:new Uint8Array([255,0,0,0,255,0,0,0,255,0,0,0])},stride:4}}};
  }
  strap.geometry.attributes.aJoints.buffer.data[0]=70;
  const weights=pad.weights;
  draw(probe,[person('astrid',pad,strap)]);
  expect(pad.visible).toBe(false);
  expect(strap.visible).toBe(true);
  expect(probe.stats()).toMatchObject({unbound:1,applied:false,hiddenTriangles:1});
  probe.destroy();
  expect(pad.weights).toBe(weights);
  expect(pad.visible).toBe(true);
});

it('ignores late warm-up results and distinguishes a missing actor from a zero GPU cost',()=>{
  const probe=probe177('a');
  const warm=draw(probe,[person('a',mesh('body'))],{receiveGPU:vi.fn()});
  probe.reset();
  warm.receiveGPU(100);
  draw(probe,[person('b',mesh('body'))]);
  const r=probe.stats();
  expect(r.unseen).toContain('a');
  expect(r).toMatchObject({applied:false,frames:1,affectedFrames:0,gpu:null});
  expect(r.reason).toBeTruthy();
  probe.destroy();
});
