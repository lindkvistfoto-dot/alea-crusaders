import {afterEach,expect,it,vi} from 'vitest';
import {Application} from 'pixi.js';
import {Mesh3D} from '@pixi/3d';
import {makePixiDice} from '../src/features/dice/initiative/pixi-dice.js';
import {createScene} from '../src/features/dice/initiative/scene.js';

afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks()});

function surface(){
  const gradient={addColorStop(){}};
  const ctx=new Proxy({measureText:()=>({width:53,actualBoundingBoxAscent:80,actualBoundingBoxDescent:1,
    actualBoundingBoxLeft:1,actualBoundingBoxRight:51}),
    createLinearGradient:()=>gradient,createRadialGradient:()=>gradient},{get:(obj,key)=>obj[key]??(()=>{})});
  return {dataset:{},width:540,height:540,getContext:()=>ctx,setAttribute(){},remove(){},style:{}};
}

// Keep Pixi's real meshes, materials, UV textures and transforms in this
// test. Only replace the pixel destination, which requires a graphics device.
it('shares a T10 atlas, renders on demand and keeps a borrowed demo renderer alive',async()=>{
  vi.stubGlobal('document',{createElement:surface});
  vi.stubGlobal('Path2D',class {});
  vi.stubGlobal('removeEventListener',vi.fn());
  vi.stubGlobal('cancelAnimationFrame',vi.fn());
  const render=vi.fn(),destroy=vi.fn();
  let view;
  vi.spyOn(Application.prototype,'init').mockImplementation(async function(options){
    expect(options.autoStart).toBe(false);
    const canvas=surface();
    this.renderer={canvas,gl:{getParameter:()=>'WebGL 2.0',isContextLost:()=>false},
      resize(w,h){canvas.width=w;canvas.height=h},render,destroy};
    for(const plugin of Application._plugins)plugin.init.call(this,options);
    view=this.stage;
  });
  const a=await makePixiDice();
  const host={dataset:{},append(el){el.parentElement=this},isConnected:true};
  const base=['#0b3522','#641b1d','#102e52'];
  const entries=base.map((color,i)=>({base:color,die:10-i,shine:'#efdabb',accent:'#ffffff',
    name:'Actor',rank:i+1,smi:10,total:20-i}));
  const canvas=surface();
  host.append(canvas);
  const paint=createScene(canvas,1,entries,false,a);
  expect(render).not.toHaveBeenCalled();
  expect(paint(.2)).toBe(false);
  expect(paint(2)).toBe(false);
  expect(host.dataset.renderer).toBe('pixi3d');
  const meshes=()=>view.children[0].root.children.filter(child=>child instanceof Mesh3D);
  expect(meshes()).toHaveLength(3);
  expect(new Set(meshes().map(m=>m.material.textures.baseColor)).size).toBe(1);
  expect(new Set(meshes().map(m=>m.geometry)).size).toBe(1);
  expect(meshes().every(m=>m.visible&&m.material.alpha===1)).toBe(true);
  expect(paint(3.75)).toBe(true);
  expect(render).toHaveBeenCalledTimes(3);
  paint.dispose();
  expect(destroy).not.toHaveBeenCalled();
  a.attach(host,[{type:'d100',value:100,base:base[0],x:220,y:120,size:90}],440,240);
  a.preview(.78);
  expect(meshes()).toHaveLength(2);
  const buffer=meshes()[0].geometry.buffers[0];
  a.dispose();a.dispose();
  expect(buffer.destroyed).toBe(true);
  expect(destroy).toHaveBeenCalledOnce();
});
