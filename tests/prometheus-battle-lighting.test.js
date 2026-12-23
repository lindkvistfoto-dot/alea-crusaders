import {afterEach,expect,it,vi} from 'vitest';
import {groundMatrix} from '../features/map/prometheus/pixi-camera.js';

// Differentiate a lightmap pass from presenting its cached texture. Run the
// real lighting adapters, camera, lighting updates and event handlers.
const app=vi.hoisted(()=>({}));
vi.mock('pixi.js',()=>{
  class Node {
    children=[];
    scale={set(){},copyFrom(){}};
    anchor={set(){}};
    position={set:vi.fn()};
    addChild(...nodes){this.children.push(...nodes);}
    removeChildAt(i){return this.children.splice(i,1)[0];}
    clear(){return this;} destroy(){}
    rect(){return this;} poly(){return this;} fill(){return this;}
  }
  class Application {
    constructor(){
      const canvas=Object.assign(new EventTarget(),{style:{},isConnected:true,setAttribute(){}});
      const screen={width:1,height:1};
      const resize=vi.fn((w,h,dpr=1)=>{
        screen.width=Math.round(w*dpr)/dpr;
        screen.height=Math.round(h*dpr)/dpr;
        app.renderer.resolution=dpr;
      });
      Object.assign(app,{canvas,screen,stage:new Node(),render:vi.fn(),destroy:vi.fn(),init:vi.fn(),
        renderer:{resize,render:vi.fn(),gpu:{device:{limits:{maxTextureDimension2D:4096}}}}});
      return app;
    }
  }
  return {Application,BlurFilter:Node,Graphics:Node,Container:Node,Sprite:Node,
    RenderTexture:{create:()=>new Node()},Texture:{from:()=>new Node()}};
});

afterEach(()=>{vi.unstubAllGlobals();vi.resetModules();});

function environment(){
  const image=()=>({after:vi.fn(function(node){this.nextElementSibling=node;})});
  const scene={image:image(),replace(){this.image=image();}};
  const frames=new Map();
  let serial=0;
  vi.stubGlobal('requestAnimationFrame',fn=>{frames.set(++serial,fn);return serial;});
  vi.stubGlobal('cancelAnimationFrame',id=>frames.delete(id));
  vi.stubGlobal('window',new EventTarget());
  vi.stubGlobal('document',Object.assign(new EventTarget(),{
    hidden:false,querySelector:()=>scene.image,
    createElementNS:()=>({setAttribute(){},style:{},append(){},remove(){}}),
    createElement:()=>({style:{},dataset:{},prepend(){},getContext:()=>({
      createRadialGradient:()=>({addColorStop(){}}),fillRect(){}
    })})
  }));
  vi.stubGlobal('fetch',vi.fn(async()=>({blob:()=>({})})));
  vi.stubGlobal('createImageBitmap',async()=>({width:64,height:64,close(){}}));
  vi.stubGlobal('dbJson',vi.fn(async()=>({geometry:[],pixelsPerMeter:1,darkness:.4,lights:[],
    freeSight:{width:1,height:1,runs:[[0,1]]}})));
  return {scene,frames,step(){
    const now=performance.now();
    for(const [id,fn] of [...frames])if(frames.delete(id))fn(now);
  }};
}

async function battle(){
  const env=environment();
  await import('../features/map/kartakademin.js');
  const update=window.aleaKartakademin.battleLighting({id:'m',image_url:'map',width:64,height:64},false);
  await vi.dynamicImportSettled();
  expect(env.scene.image.after).toHaveBeenCalledOnce();
  return {...env,update};
}

async function campaign(){
  const env=environment();
  const camera={width:360,height:780,x:-400,y:-260,scale:20};
  const host=document.createElement('div');
  host.prometheusGroundMatrix=groundMatrix({ortho:true,cw:360,ch:780,px:180,py:390,
    D:20,mid:0,tx:0,tz:1,s:Math.sin(80*Math.PI/180),k:20});
  vi.stubGlobal('ResizeObserver',class {observe(){} disconnect(){}});
  window.devicePixelRatio=3;
  document.getElementById=id=>id==='mapViewport'?host:null;
  vi.stubGlobal('adventureCameraFrame',()=>camera);
  vi.stubGlobal('adventureCanManage',()=>false);
  await import('../features/map/kartakademin.js');
  const api=window.aleaKartakademin;
  await api.syncCampaign({id:'m',image_url:'map',width:64,height:64},[]);
  expect(app.renderer.resize).toHaveBeenLastCalledWith(364,798,3);
  app.render.mockClear();
  app.renderer.render.mockClear();
  return {...env,api,camera,host};
}

it('skips unchanged projected pixels, preserving subpixel pans and fractional mobile DPR',async()=>{
  const {step,api,camera,host}=await campaign();
  for(let i=0;i<60;i++){
    host.prometheusGroundMatrix=[...host.prometheusGroundMatrix];
    api.syncCamera();step();
  }
  expect(app.render).not.toHaveBeenCalled();
  camera.x+=.001;
  api.syncCamera();step();
  expect(app.render).toHaveBeenCalledOnce();
  expect(app.stage.children[0].position.set).toHaveBeenLastCalledWith(camera.x+2,camera.y+9);
  window.devicePixelRatio=2.625;
  api.syncCamera();step();
  api.syncCamera();step();
  expect(app.renderer.resize).toHaveBeenLastCalledWith(364,798,2.625);
  expect(app.renderer.resize).toHaveBeenCalledTimes(2);
  delete host.prometheusGroundMatrix;
  api.syncCamera();step();
  expect(app.canvas.style.width).toBe('');
  expect(app.renderer.resize).toHaveBeenLastCalledWith(360,780,2.625);
  expect(app.render).toHaveBeenCalledTimes(3);
  expect(app.renderer.render).not.toHaveBeenCalled();
  api.clearCampaign();
});

it('presents the latest camera and animated lighting together once per frame',async()=>{
  const {step,frames,api,camera}=await campaign();
  api.setFire('m',true,[{on:true,type:'magiskt',color:'#abcdef',position:[32,32],
    radiusPixels:14,intensity:1,motion:.12,aperture:360}]);
  app.render.mockClear();
  app.renderer.render.mockClear();
  for(let i=0;i<60;i++){
    camera.y+=.25;
    api.syncCamera();step();
  }
  expect(app.renderer.render).toHaveBeenCalledTimes(60);
  expect(app.render).toHaveBeenCalledTimes(60);
  expect(app.stage.children[0].position.set).toHaveBeenLastCalledWith(camera.x+2,camera.y+9);
  expect(frames.size).toBe(1);
  camera.y+=.25;
  api.syncCamera();
  api.setFire('m',true,[]);
  step();
  expect(app.stage.children[0].position.set).toHaveBeenLastCalledWith(camera.x+2,camera.y+9);
  expect(app.render).toHaveBeenCalledTimes(61);
  expect(frames.size).toBe(0);
  api.clearCampaign();
});

it('replays a static campaign after reparenting, hidden camera changes and context restoration',async()=>{
  const {step,frames,api,camera}=await campaign();
  app.canvas.parentNode={};
  api.syncCamera();step();
  expect(app.render).toHaveBeenCalledOnce();
  document.hidden=true;
  camera.y-=.5;
  api.syncCamera();step();
  expect(frames.size).toBe(0);
  expect(app.render).toHaveBeenCalledOnce();
  document.hidden=false;
  document.dispatchEvent(new Event('visibilitychange'));
  expect(app.stage.children[0].position.set).toHaveBeenLastCalledWith(camera.x+2,camera.y+9);
  expect(app.render).toHaveBeenCalledTimes(2);
  app.canvas.dispatchEvent(new Event('webglcontextrestored'));
  expect(app.render).toHaveBeenCalledTimes(3);
  expect(app.renderer.render).toHaveBeenCalledOnce();
  api.syncCamera();
  api.clearCampaign();
  expect(frames.size).toBe(0);
});

it('keeps the light layer mounted and presents its cached texture on a new SVG',async()=>{
  const {scene,update}=await battle();
  const layer=scene.image.nextElementSibling;
  update([]);await Promise.resolve();
  expect(scene.image.after).toHaveBeenCalledOnce();
  expect(app.render).toHaveBeenCalledOnce();
  scene.replace();update([]);await Promise.resolve();
  expect(scene.image.nextElementSibling).toBe(layer);
  expect(app.render).toHaveBeenCalledTimes(2);
  expect(app.renderer.render).toHaveBeenCalledOnce();
  expect(fetch).toHaveBeenCalledOnce();
  expect(dbJson).toHaveBeenCalledOnce();
});

it('restores a lost static lightmap, survives page cache, and stops on disposal',async()=>{
  await battle();
  window.dispatchEvent(Object.assign(new Event('pagehide'),{persisted:true}));
  app.canvas.dispatchEvent(new Event('webglcontextrestored'));
  expect(app.renderer.render).toHaveBeenCalledTimes(2);
  expect(app.render).toHaveBeenCalledTimes(2);
  window.dispatchEvent(new Event('pagehide'));
  app.canvas.dispatchEvent(new Event('webglcontextrestored'));
  document.dispatchEvent(new Event('visibilitychange'));
  expect(app.render).toHaveBeenCalledTimes(2);
  expect(app.destroy).toHaveBeenCalledOnce();
});

it('resumes one light animation after detachment and a hidden tab',async()=>{
  const {scene,update,step,frames}=await battle();
  const lights=[{on:true,type:'magiskt',color:'#abcdef',position:[32,32],
    radiusPixels:14,intensity:1,motion:.12,aperture:360}];
  update(lights);await Promise.resolve();
  expect(frames.size).toBe(1);
  app.canvas.isConnected=false;step();
  expect(frames.size).toBe(0);
  app.canvas.isConnected=true;
  scene.replace();update(lights);await Promise.resolve();
  expect(frames.size).toBe(1);
  document.hidden=true;step();
  expect(frames.size).toBe(0);
  document.hidden=false;
  document.dispatchEvent(new Event('visibilitychange'));
  app.canvas.dispatchEvent(new Event('webglcontextrestored'));
  step();
  expect(frames.size).toBe(1);
  window.dispatchEvent(new Event('pagehide'));
  expect(frames.size).toBe(0);
});
