import {afterEach,expect,it,vi} from 'vitest';

// Differentiate a lightmap pass from presenting its cached texture. Run the
// real separate-board adapter, lighting updates and event handlers.
const app=vi.hoisted(()=>({}));
vi.mock('pixi.js',()=>{
  class Node {
    children=[];
    scale={set(){},copyFrom(){}};
    anchor={set(){}};
    position={set(){}};
    addChild(...nodes){this.children.push(...nodes);}
    removeChildAt(i){return this.children.splice(i,1)[0];}
    clear(){return this;} destroy(){}
    rect(){return this;} poly(){return this;} fill(){return this;}
  }
  class Application {
    constructor(){
      const canvas=Object.assign(new EventTarget(),{isConnected:true,setAttribute(){}});
      Object.assign(app,{canvas,stage:new Node(),render:vi.fn(),destroy:vi.fn(),init:vi.fn(),
        renderer:{resize:vi.fn(),render:vi.fn(),gpu:{device:{limits:{maxTextureDimension2D:4096}}}}});
      return app;
    }
  }
  return {Application,BlurFilter:Node,Graphics:Node,Container:Node,Sprite:Node,
    RenderTexture:{create:()=>new Node()},Texture:{from:()=>new Node()}};
});

afterEach(()=>{vi.unstubAllGlobals();vi.resetModules();});

async function battle(){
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
  await import('../features/map/kartakademin.js');
  const update=window.aleaKartakademin.battleLighting({id:'m',image_url:'map',width:64,height:64},false);
  await vi.dynamicImportSettled();
  expect(scene.image.after).toHaveBeenCalledOnce();
  return {scene,update,frames,step(){
    const [id,fn]=frames.entries().next().value;
    frames.delete(id);fn(performance.now());
  }};
}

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
