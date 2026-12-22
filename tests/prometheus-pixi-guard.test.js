import {readFileSync} from 'node:fs';
import {afterEach,expect,it,vi} from 'vitest';
import {guardFactory} from '../features/map/prometheus/pixi-guard.js';

// Use the shipped rig, decompressor and Pixi scene objects without a canvas.
async function load(){
  vi.stubGlobal('fetch',async url=>new Response(readFileSync(url)));
  return guardFactory();
}
afterEach(()=>vi.unstubAllGlobals());

function joint(skeleton,id){
  skeleton.updateWorld();
  const i=(id-40)*12,m=skeleton.worldMatrix;
  return [m[i+3],m[i+7],m[i+11]];
}

it('keeps the standing guard centred, mirrors its stance and equips the correct hand',async()=>{
  const factory=await load();
  const actor=factory.create();
  const [body,shield,sword]=actor.node.children,s=body.skeleton;
  expect(s.jointCount).toBe(18);
  expect(shield.skeleton).toBe(s);
  expect(sword.skeleton).toBe(s);
  expect(Math.abs(joint(s,40)[2])).toBeLessThan(.06);
  expect(joint(s,42)[1]).toBeGreaterThan(1.6);
  expect(joint(s,48)[1]).toBeCloseTo(.08,2);
  expect(joint(s,45)).toEqual(joint(s,57));
  const x=joint(s,48)[0];
  actor.pose({kit:'left-shield'});
  expect(joint(s,48)[0]).toBeCloseTo(-x);
  expect([shield.visible,sword.visible]).toEqual([true,false]);
  actor.pose({kit:'right-weapon'});
  expect([shield.visible,sword.visible]).toEqual([false,true]);
  expect(joint(s,45)).toEqual(joint(s,51));
  actor.pose({kit:'right-dual',kind:'parry',defense:'shield',t:1.31});
  expect([shield.visible,sword.visible]).toEqual([true,true]);
  expect(joint(s,44)[2]).toBeGreaterThan(.4);
  factory.destroy();
});

it('shares static meshes while two guards attack and fall independently, then frees their buffers',async()=>{
  const factory=await load(),a=factory.create(),b=factory.create();
  const [first]=a.node.children,[second]=b.node.children;
  const s=first.skeleton,other=second.skeleton;
  expect(s).not.toBe(other);
  const idle=other.inverseBindMatrices.slice();
  for(const [i,mesh] of a.node.children.entries()){
    const g=mesh.geometry;
    expect(g).toBe(b.node.children[i].geometry);
    expect(mesh.material).toBe(b.node.children[i].material);
    expect(g.indices.length).toBeGreaterThan(0);
    expect(g.indices.every(v=>v*3<g.positions.length)).toBe(true);
    expect(g.attributes.aJoints.buffer.data.every(j=>j<s.jointCount)).toBe(true);
    expect(g.normals.every(Number.isFinite)).toBe(true);
    expect(g.attributes.aColor.buffer.data.every(Number.isFinite)).toBe(true);
  }
  const buffer=first.geometry.attributes.aPosition.buffer,material=first.material;
  const dispose=vi.spyOn(buffer,'destroy');
  a.pose({kind:'hit',incoming:true,t:1.3,kit:'right-dual'});
  expect(joint(s,45)[2]).toBeGreaterThan(.8);
  expect(joint(s,45)).toEqual(joint(s,57));
  expect(other.inverseBindMatrices).toEqual(idle);
  a.destroy();
  expect(dispose).not.toHaveBeenCalled();
  expect(material.destroyed).toBe(false);
  b.pose({kind:'down',t:2.9});
  expect(joint(other,42)[1]).toBeLessThan(.3);
  factory.destroy();factory.destroy();b.destroy();
  expect(b.node.destroyed).toBe(true);
  expect(material.destroyed).toBe(true);
  expect(dispose).toHaveBeenCalledOnce();
  expect(()=>factory.create()).toThrow();
});

it('cancels a stale load before building the shared geometry',async()=>{
  const abort=new AbortController();
  vi.stubGlobal('fetch',vi.fn(async url=>{
    abort.abort();
    return new Response(readFileSync(url));
  }));
  await expect(guardFactory(abort.signal)).rejects.toMatchObject({name:'AbortError'});
  await expect(guardFactory(abort.signal)).rejects.toMatchObject({name:'AbortError'});
  expect(fetch).toHaveBeenCalledOnce();
});
