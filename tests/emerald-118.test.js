import {readFileSync} from 'node:fs';
import {expect,it,vi} from 'vitest';
import {Geometry3D,Vector3} from '@pixi/3d';
import faces from '../dev-tests/emerald-118/faces.json';
import {goldSurfaceDepth} from '../src/features/dice/initiative/material.js';
import {facePose,readStone} from '../src/features/dice/initiative/stone.js';

const glb=readFileSync(new URL('../dev-tests/emerald-118/emerald.glb',import.meta.url));
const stone=readStone(Uint8Array.from(glb).buffer);
const axes=faces.map(f=>new Vector3(...f.normal));

it('loads three indexed Blender surfaces as Pixi meshes with unit normals',()=>{
  expect(stone.map(({name})=>name).sort()).toEqual(['Emerald','Gold','Groove']);
  for(const part of stone){
    const geometry=new Geometry3D(part.geometry);
    const {indices,positions}=geometry;
    const {normals}=part.geometry; // Pixi packs these as snorm16x4 on upload.
    expect(indices.length).toBeGreaterThan(0);
    expect(indices.length%3).toBe(0);
    expect(positions.length).toBe(normals.length);
    expect(positions.every(Number.isFinite)).toBe(true);
    expect(indices.every(i=>i<positions.length/3)).toBe(true);
    const n=new Vector3();
    let error=0;
    for(let i=0;i<normals.length;i+=3){
      error=Math.max(error,Math.abs(n.fromArray(normals,i).magnitude()-1));
    }
    expect(error).toBeLessThan(.0001);
    geometry.destroy(true);
  }
});

it('has sunken gold on all twenty faces and bare stone along every edge',()=>{
  // Project each vertex onto the face normals. Edges have two equal
  // maximum depths. Gold must be inside one face and below its surface.
  const metal=new Array(20).fill(-Infinity),surface=new Array(20).fill(-Infinity);
  const p=new Vector3();
  let clearance=Infinity;
  for(const {name,geometry:{positions}} of stone){
    if(name==='Groove')continue;
    for(let i=0;i<positions.length;i+=3){
      p.fromArray(positions,i);
      const depths=axes.map(axis=>axis.dot(p));
      const d=Math.max(...depths),side=depths.indexOf(d);
      if(name==='Gold'){
        metal[side]=Math.max(metal[side],d);
        depths[side]=-Infinity;
        clearance=Math.min(clearance,d-Math.max(...depths));
      }else surface[side]=Math.max(surface[side],d);
    }
  }
  expect(clearance).toBeGreaterThan(.01);
  for(let i=0;i<20;i++){
    expect(metal[i]).toBeGreaterThan(.75);
    expect(metal[i]).toBeLessThan(surface[i]-.001);
  }
});

it('separates the satin tops from the patinated bevels on all 20 faces after normal packing',()=>{
  const {positions,normals}=stone.find(part=>part.name==='Gold').geometry;
  const p=new Vector3(),n=new Vector3();
  const tops=new Set(),bevels=new Set();
  let misclassified=0;
  for(let i=0;i<positions.length;i+=3){
    p.fromArray(positions,i);
    const depths=axes.map(axis=>axis.dot(p));
    const face=depths.indexOf(Math.max(...depths));
    // The true top is parallel to its facet and 0.006 below the stone.
    // Recessed tips can be parallel too, but are another 0.008 deeper.
    n.fromArray(normals,i);
    const isTop=n.dot(axes[face])>.999 && depths[face]>.795;
    const packed=j=>Math.round(normals[i+j]*32767)/32767;
    n.set(packed(0),packed(1),packed(2));
    const distance=Math.abs(p.dot(n)-goldSurfaceDepth);
    if(isTop ? distance>.001 : distance<.007)misclassified++;
    (isTop?tops:bevels).add(face);
  }
  expect(misclassified).toBe(0);
  expect(tops.size).toBe(20);
  expect(bevels.size).toBe(20);
});

it('places every requested number upright and closest to the camera with its complement opposite',()=>{
  expect(faces.map(f=>f.value).sort((a,b)=>a-b)).toEqual(Array.from({length:20},(_,i)=>i+1));
  for(const [i,face] of faces.entries()){
    const q=facePose(face);
    const z=axes.map(axis=>axis.clone().applyQuaternion(q).z);
    expect(z.indexOf(Math.max(...z))).toBe(i);
    expect(new Vector3(...face.up).applyQuaternion(q).y).toBeGreaterThan(.95);
    const back=faces.findIndex(f=>f.value===21-face.value);
    expect(axes[i].dot(axes[back])).toBeCloseTo(-1,5);
  }
});

it('includes the standalone T20 only in preview builds and guards the 3D import',async()=>{
  try{
    vi.stubEnv('CF_PAGES','1');
    async function config(branch){
      vi.stubEnv('CF_PAGES_BRANCH',branch);
      vi.resetModules();
      return (await import('../vite.config.js')).default;
    }
    expect((await config('main')).build.rollupOptions?.input?.emerald118).toBeUndefined();
    for(const branch of ['development','feat/dev-118-emerald']){
      const {build,plugins}=await config(branch);
      const entry=build.rollupOptions.input;
      expect(entry.emerald118).toMatch(/emerald-118[/\\]index.html$/);
      const chunks=Object.fromEntries(Object.keys(entry).map(name=>[name,{
        name,type:'chunk',fileName:name,isEntry:true,imports:[],dynamicImports:[]
      }]));
      const guard=plugins.find(p=>p.name==='alea-check-prometheus-trial');
      const verify=()=>guard.generateBundle.call({error:message=>{throw Error(message);}},null,chunks);
      expect(verify).not.toThrow();
      chunks.emerald118.dynamicImports.push('index');
      expect(verify).toThrow(/imports the main game/);
    }
  }finally{vi.unstubAllEnvs();vi.resetModules()}
});

it('animates only on demand, interrupts a roll on drag and releases the view',async()=>{
  // The actual Pixi scene, model, materials and rotations run in Node.
  // Replace only the UI surface, frame scheduler and GPU destination.
  const {Application}=await import('pixi.js');
  const {emerald}=await import('../dev-tests/emerald-118/view.js');
  const frames=new Map();
  let next=0,stage;
  const canvas=new EventTarget();
  canvas.setPointerCapture=vi.fn();
  const destroy=vi.fn(),render=vi.fn(),notify=vi.fn();
  const host={clientWidth:400,append:vi.fn()};
  try{
    vi.stubGlobal('devicePixelRatio',2);
    vi.stubGlobal('document',{hidden:false});
    vi.stubGlobal('matchMedia',()=>({matches:false}));
    vi.stubGlobal('removeEventListener',vi.fn());
    vi.stubGlobal('ResizeObserver',class {observe(){} disconnect(){}});
    vi.stubGlobal('fetch',async()=>({ok:true,arrayBuffer:async()=>Uint8Array.from(glb).buffer}));
    vi.stubGlobal('requestAnimationFrame',cb=>{frames.set(++next,cb);return next});
    vi.stubGlobal('cancelAnimationFrame',key=>frames.delete(key));
    vi.spyOn(Application.prototype,'init').mockImplementation(async function(options){
      expect(options.autoStart).toBe(false);
      this.renderer={canvas,gl:{getParameter:()=>'WebGL 2.0'},destroy,render,
        resize(w,h){canvas.width=w;canvas.height=h}};
      for(const plugin of Application._plugins)plugin.init.call(this,options);
      stage=this.stage;
    });
    const scene=await emerald(host,'stone.glb',faces,notify);
    expect(host.append).toHaveBeenCalledWith(canvas);
    expect(canvas.width).toBe(800);
    expect(render).toHaveBeenCalledOnce();
    expect(frames.size).toBe(0);
    const die=stage.children[0].root.children.find(o=>o.children.length===3);
    const top=()=>faces.map(f=>[f.value,new Vector3(...f.normal).applyQuaternion(die.quaternion).z])
      .sort((a,b)=>b[1]-a[1])[0][0];
    const pointer=(name,x)=>canvas.dispatchEvent(Object.assign(new Event(name),
      {pointerId:1,button:0,isPrimary:true,clientX:x,clientY:100}));
    function tick(offset){
      expect(frames.size).toBe(1);
      const cb=frames.get(next);
      frames.delete(next);
      cb(performance.now()+offset);
    }
    expect(top()).toBe(20);
    scene.roll(8);
    tick(280);
    tick(1400);
    expect(frames.size).toBe(0);
    expect(top()).toBe(8);
    expect(notify).toHaveBeenLastCalledWith(8);
    scene.roll(14);
    pointer('pointerdown',30);
    expect(frames.size).toBe(0);
    pointer('pointermove',241);
    pointer('lostpointercapture',241);
    tick(20);
    expect(notify).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenLastCalledWith(top());
    scene.roll(11);
    scene.dispose();
    expect(destroy).toHaveBeenCalledOnce();
    expect(frames.size).toBe(0);
  }finally{vi.unstubAllGlobals();vi.restoreAllMocks()}
});
