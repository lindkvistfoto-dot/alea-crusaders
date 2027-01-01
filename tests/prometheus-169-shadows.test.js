import {readFileSync} from 'node:fs';
import {afterEach,expect,it,vi} from 'vitest';
import {Container3D,Geometry3D,RenderPassBit} from '@pixi/3d';
import {battleModels} from '../features/map/prometheus/pixi-scene.js';
import {boardProfile} from '../features/map/prometheus/quality.js';
import {framing} from '../features/map/prometheus/pixi-camera.js';
import {film} from '../features/map/prometheus/pixi-effects.js';
import {lensDetail} from '../features/map/prometheus/actor-overview.js';
import {lampFrame} from '../features/map/prometheus/room-light.js';
import {fireGrade} from '../features/map/salamander.js';
import {idle} from '../dev-tests/bystrid-rotation/solo.js';

const profile=boardProfile('film3d');
const stop=[];
afterEach(()=>{while(stop.length)stop.pop()();vi.unstubAllGlobals();});
function scene(){
  vi.stubGlobal('fetch',async url=>new Response(readFileSync(typeof url==='string'?new URL('..'+url,import.meta.url):url)));
  const root=new Container3D(),view={root},op=new AbortController();
  const cast=battleModels(view,op.signal,profile);
  const light=film(view,profile);
  stop.push(()=>{op.abort();cast.destroy();root.destroy({children:true,geometry:true,material:true});});
  return {view,cast,light};
}
function frame(actor,px,cx=0){
  const width=1888/px;
  const map={viewBox:{baseVal:{width,height:width,x:cx-width/2,y:-width/2}},clientWidth:755,clientHeight:755};
  const rect=framing(map,[actor],profile,'map',actor.id,null,0,{pitch:80,dpr:1});
  return {...rect,timeOfDay:'afternoon'};
}
const loaded=(cast,items,rect)=>vi.waitUntil(()=>cast.update(items,rect).length===items.length,{timeout:30000});
const casting=node=>node.children.filter(mesh=>mesh.visible&&mesh.castShadow);

it('restores exactly the current Evalin shadow and spear through both offscreen Film zoom directions',async()=>{
  const {cast}=scene();
  const p={...idle('evalin',0),x:9,active:false};
  const draw=(px,cx)=>{
    cast.update([p],frame(p,px,cx));
    return casting(cast.figureActor(p.id).node);
  };
  await loaded(cast,[p],frame(p,240,9));
  const actor=cast.figureActor(p.id),proxy=actor.shadowProxy;
  const full=casting(actor.node),spear=full.filter(m=>m.label.startsWith('spear/'));
  expect(full.length).toBeGreaterThan(spear.length);
  expect(spear.length).toBeGreaterThan(0);
  expect(full).not.toContain(proxy);
  for(const [from,to] of [[240,140],[140,240]]){
    expect(draw(from,0)).toEqual([]);
    expect(draw(to,0)).toEqual([]);
    // Reuse a still suppressed rig after the actor leaves the view.
    expect(cast.update([])).toEqual([]);
    expect(cast.figureActor(p.id)).toBeUndefined();
    const active=draw(to,9);
    expect(active).toEqual(to===140?[...spear,proxy]:full);
    expect(draw(to,9)).toEqual(active);
    expect(proxy.renderPassMask&RenderPassBit.OPAQUE).toBe(0);
  }
},45000);

it('keeps offscreen Astrid in the Film spot pass while an elemental can cast her shadow into view',async()=>{
  const {view,cast,light}=scene();
  const p={...idle('astrid',0),active:false,x:6.4};
  const fire={...idle('fire',0),x:p.x+Math.sqrt(3),scale:fireGrade('eldsalamander_frammanad',4).scale};
  const rect=frame(p,188.8);
  await loaded(cast,[p],rect);
  const node=cast.figureActor(p.id).node;
  const casters=()=>node.children.filter(m=>m.castShadow);
  expect(casters()).toEqual([]);
  await loaded(cast,[p,fire],rect);
  for(const items of [[p,fire],[fire,p]]){
    const sample={drawn:0,triangles:0};
    const ready=cast.update(items,rect,sample);
    light(0,ready,rect,sample);
    expect(view.root.children.some(m=>m.type==='spot'&&m.visible&&m.castShadow)).toBe(true);
    expect(casters().length).toBeGreaterThan(0);
    expect(sample.culledTriangles).toBeGreaterThan(0);
    expect(sample.culledShadowTriangles||0).toBe(0);
  }
  cast.update([p],rect);
  expect(casters()).toEqual([]);
},45000);

it('retains the ready extra while the next tier loads and restores the original on focus before the reply',()=>{
  let reply,fail;
  vi.stubGlobal('Worker',class{
    postMessage(){
      reply=()=>this.onmessage({data:new Uint16Array([0,1,2])});
      fail=()=>this.onerror();
    }
    terminate(){}
  });
  const full=new Geometry3D({positions:new Float32Array(9),indices:new Uint16Array(30000),
    dynamic:true,interleave:false,quantizeNormals:false});
  const mesh={label:'131/cap',geometry:full};
  const detail=lensDetail({children:[mesh]},'lyra',{camera2:true,shadows:'high'},new AbortController().signal);
  stop.push(()=>{detail.destroy();full.destroy(true);});
  function draw(radius,active=false){
    const rect={cam:{face:false,D:6,mid:1,s:0,c:1,F:9*radius,tx:0,tz:1,ch:528},principals:1,h:528};
    detail.update(rect,{x:0,y:0,z:-3},{id:'a',background:!active,active,model:'lyra'});
    return mesh.geometry;
  }
  expect(draw(150)).toBe(full);
  reply();
  const medium=draw(150);
  expect(medium).not.toBe(full);
  expect(draw(65)).toBe(medium);
  expect(draw(65,true)).toBe(full);
  reply();
  expect(mesh.geometry).toBe(full);
  const wide=draw(65);
  expect(wide).not.toBe(full);
  expect(wide).not.toBe(medium);
  expect(draw(150)).toBe(medium);
  expect(draw(215)).toBe(medium);
  fail();
  expect(mesh.geometry).toBe(full);
});

it('places each authorised room lamp above the actual floor in both camera coordinate systems',()=>{
  const {view,light}=scene();
  const lamp={x:120,y:220,h:1.75,period:120,motion:0,color:0xff7510,power:1,range:100};
  const surface=vi.fn(()=>.27);
  const map={cx:80,cy:100,r:40,room:{lamps:[lamp]}};
  const lens={cx:180,cy:240,r:40,principals:1,emitters:[]};
  lens.localLights=[lampFrame(lamp,lens,0)];
  for(const rect of [map,lens]){
    light(0,[],rect,null,surface);
    expect(surface).toHaveBeenLastCalledWith(3,5.5);
    const point=view.root.children.find(n=>n.type==='point'&&n.visible);
    expect(point.position.y).toBeCloseTo(2.02);
    expect(point.position.x+rect.cx/40).toBeCloseTo(3);
    expect(point.position.z+rect.cy/40).toBeCloseTo(5.5);
    light(1,[],rect,null,()=>undefined);
    expect(point.position.y).toBeCloseTo(1.75);
  }
  expect(lens.localLights[0].y).toBe(1.75);
});

it('shares permitted elemental light with Lyra, protecting portraits, own spells and later reused poses',async()=>{
  const {cast,light}=scene();
  const p={...idle('lyra',0),angle:Math.PI/2};
  p.data={clip:'idle',t:0,mirror:true};
  const rect=frame(p,188.8);
  const fire={id:'f',model:'fire',x:1,y:0,shown:true,angle:0,scale:1,
    marker:{fire:{x:0,y:1.25,z:0,strength:1,time:0}}};
  await loaded(cast,[p],rect);
  const lyra=cast.figureActor(p.id),face=lyra.node.children.find(m=>m.label==='131/face').material.data;
  function paint(extra={},source=fire){
    const shot={...rect,...extra};
    cast.update([p],shot);
    const before=face.flame;
    light(0,[p,source],shot,null,undefined,cast.figureActor);
    return {before,after:face.flame};
  }
  const {before,after}=paint();
  expect(before).toBe(0);
  expect(after).toBeGreaterThan(0);
  expect(after).toBeLessThanOrEqual(12);
  expect(face.lx).toBeCloseTo(0);
  expect(face.lz).toBeCloseTo(1/.096);
  expect(paint({principals:1,emitters:[],localLights:[]}).after).toBeCloseTo(after);
  expect(paint({cam:{...rect.cam,face:true,focus:p.id}}).after).toBe(0);
  expect(paint({backdrop:{inspect:true}}).after).toBe(0);
  expect(paint({},{...fire,shown:false}).after).toBe(0);
  expect(paint({},{...fire,x:5}).after).toBe(0);
  p.data={...p.data,clip:'fire',charge:.5};
  expect(paint()).toEqual({before:6,after:6});
},45000);
