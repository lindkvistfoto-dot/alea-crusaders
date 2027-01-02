import {expect,it,vi} from 'vitest';
import {Box,Container3D,DirectionalLight,Geometry3D,Material3D,Mesh3D,RenderPassBit,SpotLight,View3D} from '@pixi/3d';
import {cull177} from '../dev-tests/prometheus-173/cull177.js';
import {openViews} from '../dev-tests/prometheus-173/views.js';
import {createWorld} from '../dev-tests/prometheus-173/world.js';
import {createScene} from '../features/map/prometheus/pixi-scene.js';
import {film} from '../features/map/prometheus/pixi-effects.js';
import {roomGeometry} from '../features/map/prometheus/room-geometry.js';

vi.mock('../features/map/prometheus/pixi-scene.js',()=>({createScene:vi.fn()}));
vi.mock('../dev-tests/prometheus-173/selection.js',()=>({
  createSelection:()=>({prepare(){},bind(){},destroy(){}})
}));

function scene(){
  const view=new View3D({shadowFilter:'pcf-high',shadowQuality:'ultra'});
  view.camera.usePerspective(90,1,25);
  const group=view.root.addChild(new Container3D());
  const bounds=Box.fromCenterSize({x:0,y:0,z:0},{x:20,y:20,z:20});
  const sun=view.root.addChild(new DirectionalLight({castShadow:true,
    shadow:{bounds,bias:.00032,normalBias:.004,update:1}}));
  sun.position.set(1,1,0);sun.lookAt({x:0,y:0,z:0});
  function put(x,z,label='GAIA MAX · masonry',extraBits=[]){
    const geometry=new Geometry3D({dynamic:true,positions:new Float32Array([0,0,0,.2,0,0,0,.2,0]),
      indices:new Uint16Array([0,1,2])});
    const mesh=group.addChild(new Mesh3D({label,geometry,material:new Material3D({extraBits}),castShadow:true}));
    mesh.position.set(x,0,z);
    return mesh;
  }
  function draw(culler,measured=true){
    culler.beforeRender(view,group,[],{principals:1,w:660,h:660},{sunSize:4096,onComplete:measured?()=>{}:null});
  }
  return {view,group,put,draw};
}
const {OPAQUE,SHADOW}=RenderPassBit;

it('keeps shadows reaching the frame, including a PCF margin, while omitting out-of-view colour',()=>{
  const {put,draw,group}=scene(),c=cull177();
  const inside=put(0,-4),crossing=put(5,-4),away=put(-5,-4),edge=put(-4.21,-4),clipped=put(0,-.8);
  draw(c,false);
  expect(inside.renderPassMask).toBe(OPAQUE|SHADOW);
  expect(crossing.renderPassMask).toBe(SHADOW);
  expect(away.renderPassMask).toBe(0);
  expect(edge.renderPassMask).toBe(SHADOW);
  expect(clipped.renderPassMask).toBe(0);
  expect(c.stats().measuredFrames).toBe(0);
  c.afterRender();
  expect(group.children.every(n=>n.renderPassMask===(OPAQUE|SHADOW))).toBe(true);
  group.position.set(5,0,0);
  draw(c);
  expect(away.renderPassMask).toBe(OPAQUE|SHADOW);
  c.destroy();
  expect(group.children.every(n=>n.renderPassMask===(OPAQUE|SHADOW))).toBe(true);
});

it('retains a caster aimed at a visible receiver from behind, beyond both clip planes and across corners',()=>{
  const {view,put,draw}=scene(),c=cull177(),sun=view.lights[0],mesh=put(0,0);
  sun.shadow.bounds=Box.fromCenterSize({x:0,y:0,z:0},{x:80,y:80,z:80});
  // The flat triangle contains (0.05,0.05,0) in local coordinates. Place
  // that point exactly up-sun of an on-screen target, independent of Pixi
  // matrix math. Each caster itself is entirely outside this 90° view.
  for(const [x,y,z,depth] of [[6,6,6,4],[1,1,3.8,4],[0,4,-4,22],[6,6,0,4],[-6,.02,0,4]]){
    sun.position.set(x,y,z);sun.lookAt({x:0,y:0,z:0});
    mesh.position.set(x-.05,y-.05,z-depth);
    draw(c);
    expect(mesh.renderPassMask).toBe(SHADOW);
    c.afterRender();
  }
  c.destroy();
});

it('rejects disjoint intervals only if rays leave the bottom before reaching the right edge',()=>{
  const {put,draw}=scene(),c=cull177();
  const hit=put(5,-4),miss=put(5,-4);
  hit.position.y=-3.1;miss.position.y=-3.7;
  draw(c);
  expect(hit.renderPassMask).toBe(SHADOW);
  expect(miss.renderPassMask).toBe(0);
  c.destroy();
});

it.each([[true,false,OPAQUE],[false,true,SHADOW],[false,false,OPAQUE|SHADOW]])(
  'isolates shadow=%s and frustum=%s, restores only newly omitted passes', (shadow,frustum,mask)=>{
    const {put,draw}=scene(),c=cull177({shadow,frustum});
    const mesh=put(-6,-4),stock=put(-5,-4);
    stock.disablePass('opaque');
    draw(c);
    expect(mesh.renderPassMask).toBe(mask);
    c.afterRender();
    expect(mesh.renderPassMask).toBe(OPAQUE|SHADOW);
    expect(stock.renderPassMask).toBe(SHADOW);
    expect(c.stats()).toMatchObject({measuredFrames:1,shadowTriangles:shadow?2:0,
      opaqueTriangles:frustum?1:0,applied:shadow||frustum});
    c.reset();
    expect(c.stats()).toMatchObject({frames:0,measuredFrames:0,shadowTriangles:0,opaqueTriangles:0,applied:false});
  });

it('keeps unknown, skinned, displaced and hidden meshes unchanged',()=>{
  const {put,draw,group}=scene(),c=cull177();
  put(-8,-4,'other');
  put(-8,-4,'GAIA MAX · undergrowth');
  const wind={name:'wind',gpu:{vertex:{beforeTransform:'position.x+=8.0;'}}};
  put(-8,-4,'GAIA MAX · ivy',[wind]);
  put(-8,-4).material=new Material3D({passes:{shadow:{extraBits:[wind]}}});
  put(-8,-4).skeleton={};
  put(-8,-4).visible=false;
  draw(c);
  expect(group.children.every(n=>n.renderPassMask===(OPAQUE|SHADOW))).toBe(true);
  expect(c.stats().applied).toBe(false);
  c.destroy();
});

it('leaves offscreen shadows alone with another light, unsupported transform, frozen atlas or unknown filter',()=>{
  const {put,draw,view}=scene(),c=cull177(),mesh=put(-5,-4);
  const sun=view.lights[0];
  const spot=view.root.addChild(new SpotLight({castShadow:true}));
  draw(c);
  expect(mesh.renderPassMask).toBe(SHADOW);
  c.afterRender();
  view.root.removeChild(spot);
  sun.scale.x=.01;
  draw(c);
  expect(mesh.renderPassMask).toBe(SHADOW);
  c.afterRender();
  sun.scale.x=1;
  sun.shadow.update='manual';
  draw(c);
  expect(mesh.renderPassMask).toBe(SHADOW);
  c.afterRender();
  sun.shadow.update=1;
  view.shadowFilter='pcf';
  draw(c);
  expect(mesh.renderPassMask).toBe(SHADOW);
  c.afterRender();
});

it('uses the game camera, encounter, lighting and 3D village to reject passes left by GAIA visibility',async()=>{
  const c=cull177(),world=createWorld(),view=new View3D({cull:'off'});
  view.passByBit[SHADOW]={renderTarget:{depthStencilTexture:{pixelWidth:4096,pixelHeight:4096}}};
  const renderer=()=>({name:'WebGPU',canvas:{setAttribute(){}},limit:8192,paired:true,destroy(){},
    draw(items,rect,sample){[this.canvas.width,this.canvas.height]=sample.raster;sample.sunSize=2048;return items;}});
  const board=renderer();
  let terrain;
  board.openCamera=async({profile})=>{
    const camera=renderer(),paint=film(view,profile);
    terrain=roomGeometry(view,profile);
    camera.draw=(items,rect,sample)=>{
      [camera.canvas.width,camera.canvas.height]=sample.raster;
      const {D,s,c,mid,tx,tz,fov,clipNear}=rect.cam;
      view.camera.usePerspective(fov,clipNear,Math.max(45,D*3));
      view.camera.position.set(D*tx*c,mid+D*s,D*tz*c);
      view.camera.lookAt({x:0,y:mid,z:0});
      terrain.update(rect,items.slice(0,rect.principals));
      paint(rect.trialTime,items,rect,sample);
      sample.experiment.beforeRender(view,terrain.terrainGroup,items,rect,sample);
      sample.experiment.afterRender();
      return items;
    };
    return camera;
  };
  createScene.mockResolvedValueOnce(board);
  const host={replaceChildren(){}},trial={stage:'I',study:'lens177',dual:true,queue:'independent',
    rasters:{map:[1014,1014],lens:[883,660]}};
  const views=await openViews({size:'1014',profile:'real3d',lens:'max3d'},trial,world,
    {board:host,lens:host,lensBox:{}},new AbortController().signal,{lensExperiment:c});
  try{
    const pulse={sample:()=>({onComplete(){}}),accepted(){}};
    for(let t=0;t<20000;t+=250)views.draw(world.frame(t,'I'),t,pulse);
    expect(c.stats().measuredFrames).toBe(80);
    expect(c.stats().opaqueTriangles).toBeGreaterThan(0);
    expect(c.stats().shadowTriangles).toBeGreaterThan(0);
  }finally{c.destroy();terrain.destroy();views.close();delete view.passByBit[SHADOW];view.destroy();}
},15000);
