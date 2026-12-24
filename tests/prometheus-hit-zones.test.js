import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {expect, it, vi} from 'vitest';
import {Container3D} from '@pixi/3d';
import {createAstrid86} from '../features/map/prometheus/pixi-motion.js';
import {guardFactory} from '../features/map/prometheus/pixi-guard.js';
import {createGrave} from '../features/map/prometheus/pixi-grave.js';
import {bindZone,hitContact} from '../features/map/prometheus/hit-zones.js';

const profile={shadows:'ultra',fps:60};
const regions=['head','chest','abdomen','left_arm','right_arm','left_leg','right_leg'];
const beat={kind:'hit',target:true,shown:true,t:1.343,beat:1.343,life:{time:1}};
function hero(name){
  const raw=gunzipSync(readFileSync('features/map/prometheus/'+name+'.bin'));
  return createAstrid86(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),profile);
}

function check(actor,model){
  for(const kit of ['right-dual','right-same-dual','left-dual','left-same-dual']){
    const p={...beat,model,kit,incoming:model==='astrid'};
    if(p.incoming){
      actor.node.scale.x=kit.startsWith('left-')?-1:1;
      actor.react(p);
    }else actor.pose(p);
    const points={};
    for(const hitZone of regions){
      const point=hitContact({...p,hitZone},actor);
      expect(point.zone).toBe(hitZone);
      expect(point.item).toBeNull();
      points[hitZone]=point;
    }
    const {head,chest,abdomen,left_arm,right_arm,left_leg,right_leg}=points;
    expect(head.y).toBeGreaterThan(chest.y+.2);
    expect(chest.y).toBeGreaterThan(abdomen.y+.15);
    expect(abdomen.y).toBeGreaterThan(Math.max(left_leg.y,right_leg.y)+.2);
    expect(left_arm.x).toBeGreaterThan(.15);
    expect(left_leg.x).toBeGreaterThan(.08);
    expect(right_arm.x).toBeLessThan(-.15);
    expect(right_leg.x).toBeLessThan(-.08);
    const next={...p,t:p.t+.17,hitZone:'head'};
    if(p.incoming)actor.react(next);else actor.pose(next);
    expect(Math.abs(hitContact(next,actor).z-head.z)).toBeGreaterThan(.01);
    for(const defense of ['weapon','shield']){
      const block={...p,t:1.3,beat:1.3,kind:'parry',hitZone:'left_leg',defense};
      if(p.incoming)actor.react(block);else actor.pose(block);
      const at=hitContact(block,actor);
      expect(at.item).toBe(defense);
      expect(at.zone).toBeNull();
      expect(at.z).toBeGreaterThan(.4);
      expect(at.y).toBeGreaterThan(1.1);
      expect(at.y).toBeLessThan(1.55);
    }
  }
}

it.each(['astrid-86','astrid-86-film'])('uses the moving skin and the anatomical side on %s',name=>{
  const actor=hero(name);
  try{check(actor,'astrid');}finally{actor.destroy();}
});

it('follows recoil and equipment on Skelettvakt and keeps the larger Gravgast rig separate',async()=>{
  vi.stubGlobal('fetch',async url=>new Response(readFileSync(url)));
  let factory,grave;
  try{
    factory=await guardFactory(undefined,profile);
    check(factory.create(),'guard');
    grave=await createGrave(new AbortController().signal);
    const p={...beat,model:'grave',kit:'right-grave'};
    grave.pose(p);
    expect(hitContact({...p,hitZone:'head'},grave).y).toBeGreaterThan(2.2);
    expect(hitContact({...p,hitZone:'left_arm'},grave).x).toBeGreaterThan(.4);
    expect(hitContact({...p,hitZone:'right_arm'},grave).x).toBeLessThan(-.4);
    expect(hitContact({...p,hitZone:'left_leg'},grave).zone).toBeNull();
  }finally{factory?.destroy();grave?.destroy();vi.unstubAllGlobals();}
});

it('respects position, scale and rotation with missing anatomy, rejects bogus keys and stale events',()=>{
  const actor={node:new Container3D()};
  actor.node.scale.set(2);actor.node.position.set(1,2,-1);actor.node.rotation.y=Math.PI/2;
  const p={...beat,model:'fire',hitZone:'head'};
  const at=hitContact(p,actor);
  expect(at.zone).toBeNull();
  expect(at.x).toBeCloseTo(1.84);
  expect(at.y).toBeCloseTo(4.5);
  expect(at.z).toBeCloseTo(-1);
  for(const patch of [{kind:'miss'},{kind:'rise'},{t:1},{t:1.9},{target:false},{shown:false}]){
    expect(hitContact({...p,...patch},actor)).toBeNull();
  }
  expect(bindZone('astrid','right-dual','constructor')).toBeNull();
  expect(bindZone('guard','left-dual',null)).toBeNull();
  actor.node.destroy();
});

it('lights only the confirmed zone, shares guard buffers and releases per-actor pulse parameters',async()=>{
  vi.stubGlobal('fetch',async url=>new Response(readFileSync(url)));
  let factory;
  try{
    factory=await guardFactory(undefined,profile);
    const a=factory.create(),b=factory.create();
    const [mesh]=a.node.children;
    const base=mesh.material;
    const strike={...beat,model:'guard',kit:'right-dual',hitZone:'left_arm'};
    a.pulse.update(strike);
    const local=mesh.material;
    expect(local).not.toBe(base);
    expect(local.data.pulse92).toBeCloseTo(.16);
    expect(local.data.part92).toBe(5); // mirrored guard
    expect(b.node.children[0].material).toBe(base);
    expect(b.node.children[0].geometry).toBe(mesh.geometry);
    expect(base.data.pulse92).toBe(0);
    for(const child of a.node.children.filter(m=>m.label!=='body')){
      expect(child.geometry.attributes.aColor1.buffer.data.every(v=>v===0)).toBe(true);
    }
    a.pulse.update({...strike,t:strike.t+.31});
    expect(local.data.pulse92).toBeLessThan(.06);
    for(const patch of [{t:2.1},{kind:'parry'},{kind:'miss'},{shown:false},{target:false},{hitZone:null}]){
      a.pulse.update({...strike,...patch});
      expect(mesh.material).toBe(base);
      a.pulse.update(strike);
      expect(mesh.material).toBe(local);
    }
    a.destroy();
    expect(local.destroyed).toBe(true);
    expect(base.destroyed).toBe(false);
  }finally{factory?.destroy();vi.unstubAllGlobals();}
});

it('provides all seven material zones on the Film hero while excluding the shield',()=>{
  const actor=hero('astrid-86-film');
  try{
    const body=actor.node.children.filter(m=>m.geometry?.attributes.aColor1);
    const used=new Set();
    for(const mesh of body){
      for(const value of mesh.geometry.attributes.aColor1.buffer.data)used.add(value);
    }
    expect(used).toEqual(new Set([0,1,2,3,4,5,6,7]));
    for(const mesh of actor.shield.children)expect(mesh.geometry.attributes.aColor1).toBeUndefined();
    const strike={...beat,model:'astrid',kit:'left-dual',hitZone:'right_leg',incoming:true};
    actor.pulse.update(strike);
    expect(body[0].material.data.part92).toBe(6);
    actor.pulse.update({...strike,kind:'parry'});
    expect(body[0].material.data.pulse92).toBe(0);
    actor.pulse.update({model:'astrid',shown:true,kit:'right-dual',cameraZone:'right_arm',cameraGlow:.42});
    expect(body[0].material.data.part92).toBe(5);
    expect(body[0].material.data.pulse92).toBeCloseTo(.42);
    actor.pulse.update({model:'astrid',shown:true});
    expect(body[0].material.data.pulse92).toBe(0);
  }finally{actor.destroy();}
});
