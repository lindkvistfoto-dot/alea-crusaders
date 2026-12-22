import {readFileSync} from 'node:fs';
import {afterEach,expect,it,vi} from 'vitest';
import {guardFactory} from '../features/map/prometheus/pixi-guard.js';
import {presets} from '../features/map/prometheus/quality.js';

// Use the shipped rig, decompressor and Pixi scene objects without a canvas.
async function load(profile='film3d'){
  vi.stubGlobal('fetch',vi.fn(async url=>new Response(readFileSync(url))));
  return guardFactory(undefined,presets[profile].pixi);
}
afterEach(()=>vi.unstubAllGlobals());

// The 04 rig's matrices act on bind-space positions, not local joint origins.
function point(skeleton,id,x,y,z){
  skeleton.updateWorld();
  const i=id*12,m=skeleton.worldMatrix;
  return [i,i+4,i+8].map(k=>m[k]*x+m[k+1]*y+m[k+2]*z+m[k+3]);
}
const head=s=>point(s,6,0,1.725,0);
const grip=s=>point(s,25,-.213,.777,0);
const tip=s=>point(s,25,-.213,.777,.687);
const shield=s=>point(s,14,.32,.951,.03);

it('keeps Skelettvakt 04 intact on Bas and equips all pieces of the chosen hand',async()=>{
  const factory=await load('base3d');
  expect(fetch).toHaveBeenCalledOnce();
  const actor=factory.create(),s=actor.skeleton;
  expect(s.jointCount).toBe(40);
  expect(actor.triangles).toBe(172020);
  expect(actor.visibleTriangles).toBe(actor.triangles);
  expect(Math.abs(point(s,0,0,1.008,0)[2])).toBeLessThan(.06);
  expect(head(s)[1]).toBeGreaterThan(1.6);
  expect(point(s,11,.106,.071,.002)[1]).toBeCloseTo(.071,3);
  const x=grip(s)[0];
  expect(x).toBeGreaterThan(.2);
  expect(shield(s)[0]).toBeLessThan(-.2);
  actor.pose({kit:'left-shield'});
  expect(grip(s)[0]).toBeCloseTo(-x);
  expect(actor.visibleTriangles).toBe(160322);
  actor.pose({kit:'right-same-weapon'});
  expect(grip(s)[0]).toBeCloseTo(-x);
  expect(actor.visibleTriangles).toBe(152974);
  actor.pose({kit:'left-same-dual'});
  expect(grip(s)[0]).toBeCloseTo(x);
  expect(actor.visibleTriangles).toBe(172020);
  // Astrid 86 at t=1.30 passes through (-.141,1.276,.960) in her
  // local space. The opponent is one hex away, leaning forward .12 m.
  for(const [kit,fraction] of [['right-dual',.25],['right-same-dual',.45]]){
    const parry={kit,kind:'parry',t:1.30,life:{time:2}};
    actor.pose({...parry,defense:'shield'});
    expect(shield(s)[2]).toBeGreaterThan(.45);
    expect(shield(s)[0]).toBeGreaterThan(.1);
    actor.pose({...parry,defense:'weapon'});
    expect(actor.visibleTriangles).toBe(172020);
    expect(shield(s)[2]).toBeLessThan(.5);
    const h=grip(s),end=tip(s);
    const [x,y,z]=h.map((v,i)=>v+(end[i]-v)*fraction);
    expect(Math.hypot(x-.141,y-1.276,Math.sqrt(3)-.12-z-.960)).toBeLessThan(.01);
  }
  factory.destroy();
});

it('shares Film meshes while guards attack and fall independently, then frees their buffers',async()=>{
  const factory=await load(),a=factory.create(),b=factory.create();
  expect(fetch).toHaveBeenCalledTimes(2);
  const [first]=a.node.children;
  const s=a.skeleton,other=b.skeleton;
  expect(s).not.toBe(other);
  const idle=other.inverseBindMatrices.slice();
  let vertices=0;
  for(const [i,mesh] of a.node.children.entries()){
    const g=mesh.geometry;
    expect(mesh.skeleton).toBe(s);
    expect(g).toBe(b.node.children[i].geometry);
    expect(mesh.material).toBe(b.node.children[i].material);
    expect(g.indices.length).toBeGreaterThan(0);
    expect(g.indices.every(v=>v*3<g.positions.length)).toBe(true);
    expect(g.attributes.aJoints.buffer.data.every(j=>j<s.jointCount)).toBe(true);
    expect(g.normals.every(Number.isFinite)).toBe(true);
    expect(g.attributes.aColor.buffer.data.every(Number.isFinite)).toBe(true);
    vertices+=g.positions.length/3;
  }
  expect(vertices).toBe(101047);
  expect(a.visibleTriangles).toBe(172020);
  const buffer=first.geometry.attributes.aPosition.buffer,material=first.material;
  const dispose=vi.spyOn(buffer,'destroy');
  for(let i=0;i<80;i++){
    a.pose({kind:'hit',incoming:true,t:i*.04,life:{time:1}});
    const h=grip(s),end=tip(s);
    expect(Math.hypot(...end.map((v,j)=>v-h[j]))).toBeCloseTo(.687,5);
  }
  a.pose({kind:'hit',incoming:true,t:1.3,kit:'right-weapon'});
  expect(grip(s)[2]).toBeGreaterThan(1);
  expect(tip(s)[2]).toBeGreaterThan(1.7);
  expect(tip(s)[1]).toBeCloseTo(1.23,1);
  expect(other.inverseBindMatrices).toEqual(idle);
  expect(b.visibleTriangles).toBe(172020);
  a.pose({kind:'down',incoming:true,t:3.14});
  expect(s.inverseBindMatrices).toEqual(idle);
  a.destroy();
  expect(dispose).not.toHaveBeenCalled();
  expect(material.destroyed).toBe(false);
  b.pose({kind:'down',t:2.9});
  expect(head(other)[1]).toBeLessThan(.3);
  expect(tip(other)[1]).toBeCloseTo(0,2);
  const fallen=other.inverseBindMatrices.slice();
  b.pose({kind:'down',t:5.28,life:{time:10}});
  expect(other.inverseBindMatrices).toEqual(fallen);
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
