import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {createAlly} from '../features/map/prometheus/pixi-allies.js';
import {mageFrame} from '../features/map/prometheus/magic-events.js';
import {emission} from '../features/map/prometheus/pixi-light.js';

const prepare=(kind,age=.93)=>mageFrame(age*1000,0,{clip:'fire',kind,start:0});
const read=url=>new Response(readFileSync(url));
const model=()=>createAlly('lyra',new AbortController().signal);
const find=(parent,name)=>parent.children.find(n=>n.label===name);
beforeEach(()=>vi.stubGlobal('fetch',vi.fn(read)));
afterEach(()=>vi.unstubAllGlobals());

it('attaches the field once, rotates its light with Lyra and keeps the ordinary release anchor',async()=>{
  const actor=await model(),marker={};
  try{
    const [,halo]=actor.node.children;
    const cast=mageFrame(245,0,null,{start:0,prepared:true,clip:'fire',success:true});
    actor.pose(cast,marker);
    const hand=marker.hand.slice();
    expect(find(actor.node,'MA01C')).toBeUndefined();
    actor.pose(prepare('orb'),marker);
    const root=find(actor.node,'MA01C');
    const volume=find(root,'ma01cVolume'),sparks=find(root,'ma01cEmbers');
    expect(halo.visible).toBe(false);
    expect(volume.castShadow||sparks.castShadow).toBe(false);
    expect(volume.material.data.spell).toBe(0);
    expect(volume.geometry.indices.length).toBeGreaterThan(6);
    expect(marker.preparation).not.toEqual(marker.hand);
    const [x,y,z]=marker.preparation;
    const light=emission({shown:true,x:10,y:15,lift:.65,angle:Math.PI/2,marker,data:prepare('orb')},
      {cam:true,cx:10,cy:15,r:10});
    expect(light.x).toBeCloseTo(z);
    expect(light.y).toBeCloseTo(.65+y);
    expect(light.z).toBeCloseTo(-x);
    const closed=volume.material.data.reach;
    actor.pose(prepare('wall',1.5),marker);
    expect(find(root,'ma01cVolume')).toBe(volume);
    expect(volume.material.data.spell).toBe(2);
    expect(volume.material.data.reach).toBeGreaterThan(closed);
    expect(fetch).toHaveBeenCalledTimes(1);
    actor.pose(cast,marker);
    expect(root.visible).toBe(false);
    expect(marker.preparation).toBeUndefined();
    expect(marker.hand).toEqual(hand);
    expect(halo.visible).toBe(true);
  }finally{actor.destroy();}
});

it('late summon loads stay hidden until the next visible summon and never create a second actor',async()=>{
  const actor=await model(),marker={};
  let resolve;
  fetch.mockImplementationOnce(url=>new Promise(done=>{resolve=()=>done(read(url));}));
  try{
    actor.pose(prepare('spirit'),marker);
    const root=find(actor.node,'MA01C');
    const spirit=()=>find(root,'MA01C/eldsalamander');
    await vi.waitFor(()=>expect(resolve).toBeTypeOf('function'),{timeout:5000});
    actor.pose(prepare('wall'),marker);
    resolve();
    await vi.waitFor(()=>expect(spirit()?.visible).toBe(false),{timeout:5000});
    expect(marker.fire).toBeUndefined();
    const figure=spirit();
    actor.pose(prepare('spirit',1.5),marker);
    expect(figure.visible).toBe(true);
    expect(figure.scale.x).toBeGreaterThan(.36);
    expect(figure.children.some(child=>child.castShadow)).toBe(false);
    expect(figure.children.filter(child=>child.skeleton)).toHaveLength(3);
    actor.pose(mageFrame(0,0),marker);
    expect(root.visible).toBe(false);
    expect(figure.visible).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(2);
    actor.destroy();
    expect(figure.destroyed).toBe(true);
  }finally{actor.destroy();}
},15000);
