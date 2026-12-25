import {readFileSync} from 'node:fs';
import {Vector3} from '@pixi/3d';
import {Application} from 'pixi.js';
import {expect,it,vi} from 'vitest';
import {initiativeEntries} from '../features/map/arcane-initiative.js';
import {emerald} from '../dev-tests/emerald-118/view.js';
import {facePose,readStone} from '../src/features/dice/initiative/stone.js';
import {jewelMaterial} from '../src/features/dice/initiative/material.js';
import {rotationPlayer} from '../dev-tests/emerald-118/rotation.js';
import faces from '../src/features/dice/initiative/t10-faces.json';

const glb=readFileSync(new URL('../src/features/dice/initiative/t10.glb',import.meta.url));
const parts=readStone(Uint8Array.from(glb).buffer);
const axes=faces.map(f=>new Vector3(...f.normal));
const up=faces.map(f=>new Vector3(...f.up));
const right=up.map((u,i)=>u.clone().cross(axes[i]));

it('preserves a paused frame without range support and ignores stale downloads',async()=>{
  const film={
    paused:true,readyState:0,duration:8,currentTime:0,
    set src(url){this.url=url;this.currentTime=0;this.readyState=1;this.onloadedmetadata()},
    async play(){this.paused=false},pause(){this.paused=true},
    removeAttribute:vi.fn(),load:vi.fn()
  };
  const player=rotationPlayer(film);
  let finish;
  const response=name=>({ok:true,blob:async()=>name});
  vi.stubGlobal('fetch',vi.fn(name=>name==='green'
    ?new Promise(resolve=>{finish=()=>resolve(response(name))}):response(name)));
  vi.spyOn(URL,'createObjectURL').mockImplementation(name=>'blob:'+name);
  vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{});
  try{
    await player.show('blue',true,true);
    film.currentTime=2.875;
    film.pause();
    const loading=player.show('green',undefined,true);
    await player.show('red',undefined,true);
    finish();
    await loading;
    expect(film.url).toBe('blob:red');
    expect(film.paused).toBe(true);
    expect(film.currentTime).toBe(2.875);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:blue');
    await player.show('red',true,true);
    expect(film.paused).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(3);
    player.dispose();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:red');
  }finally{vi.unstubAllGlobals();vi.restoreAllMocks()}
});

it('can show each recorded initiative die upright, with 10 in full and opposite faces adding to 11',()=>{
  const fight={status:'active',round_number:1,phase:'movement',active_actor_id:'1'};
  const actors=Array.from({length:12},(_,i)=>({id:String(i),visible_to_players:true}));
  const logs=actors.map(({id},die)=>({
    actor_id:id,round_number:1,event_type:'initiative',player_visible:true,
    created_at:new Date(0).toISOString(),details:{rank:12-die,die,smi:13,total:13+die}
  }));
  const values=initiativeEntries(fight,actors,logs,false,0).map(e=>e.die).sort((a,b)=>a-b);
  expect(values).toEqual([1,2,3,4,5,6,7,8,9,10]);
  expect(faces.map(f=>f.value).sort((a,b)=>a-b)).toEqual(values);
  for(const [i,face] of faces.entries()){
    const pose=facePose(face);
    const z=axes.map(n=>n.clone().applyQuaternion(pose).z);
    expect(z.indexOf(Math.max(...z))).toBe(i);
    expect(up[i].clone().applyQuaternion(pose).y).toBeGreaterThan(.95);
    expect(axes[i].dot(axes[faces.findIndex(f=>f.value===11-face.value)])).toBeCloseTo(-1,5);
  }
});

it('has ten kites, twenty rounded edges, two poles and an alternating waist',()=>{
  const {positions,normals}=parts.find(p=>p.name==='Emerald').geometry;
  const edges=new Set(),poles=[],waist=[];
  const corners=faces.map(()=>0),surface=faces.map(()=>-Infinity);
  for(let j=0;j<positions.length;j+=3){
    const p=new Vector3().fromArray(positions,j);
    const depths=axes.map(n=>n.dot(p)),d=Math.max(...depths);
    // At a corner three or five faces share the largest projection.
    const sides=depths.flatMap((v,i)=>d-v<.00001?[i]:[]);
    const first=sides[0];
    surface[first]=Math.max(surface[first],d);
    if(sides.length===2 && new Vector3().fromArray(normals,j).dot(axes[first])<.98){
      edges.add(sides.join('/'));
    }
    if(sides.length>=3){
      for(const i of sides)corners[i]++;
      (sides.length===5?poles:waist).push(p);
    }
  }
  expect(edges.size).toBe(20);
  expect(corners).toEqual(Array(10).fill(4));
  for(const d of surface)expect(d).toBeCloseTo(faces[0].goldDepth+.006,5);
  expect(poles).toHaveLength(2);
  expect(waist).toHaveLength(10);
  expect(poles[0].magnitude()).toBeCloseTo(poles[1].magnitude(),5);
  const axis=poles[0].normalize();
  expect(axis.dot(poles[1].normalize())).toBeCloseTo(-1,5);
  const x=axis.clone().cross(waist[0]).normalize(),y=axis.clone().cross(x);
  const angle=p=>Math.atan2(y.dot(p),x.dot(p));
  waist.sort((a,b)=>angle(a)-angle(b));
  expect(Math.abs(axis.dot(waist[0]))).toBeGreaterThan(.01);
  for(const [i,p] of waist.entries()){
    expect(p.magnitude()).toBeCloseTo(waist[0].magnitude(),5);
    expect(angle(p)-angle(waist[0])).toBeCloseTo(i*Math.PI/5,5);
    expect(axis.dot(p)).toBeCloseTo((-1)**i*axis.dot(waist[0]),5);
  }
});

it('keeps satin gold and patinated cuts inside the stone on every face',()=>{
  expect(parts.map(p=>p.name).sort()).toEqual(['Emerald','Gold','Groove']);
  const {positions,normals}=parts.find(p=>p.name==='Gold').geometry;
  const tops=new Set(),bevels=new Set();
  let clearance=Infinity,topError=0,bevelGap=Infinity,highest=-Infinity;
  for(let j=0;j<positions.length;j+=3){
    const p=new Vector3().fromArray(positions,j);
    const depths=axes.map(n=>n.dot(p)),d=Math.max(...depths),i=depths.indexOf(d);
    depths[i]=-Infinity;
    clearance=Math.min(clearance,d-Math.max(...depths));
    const n=new Vector3().fromArray(normals,j);
    const depth=faces[i].goldDepth;
    highest=Math.max(highest,d);
    const packed=k=>Math.round(normals[j+k]*32767)/32767;
    const error=Math.abs(p.dot(new Vector3(packed(0),packed(1),packed(2)))-depth);
    if(n.dot(axes[i])>.999 && d>depth-.001){
      tops.add(i);
      topError=Math.max(topError,error);
    }else{
      bevels.add(i);
      bevelGap=Math.min(bevelGap,error);
    }
  }
  expect(tops.size).toBe(10);
  expect(bevels.size).toBe(10);
  expect(highest).toBeCloseTo(faces[0].goldDepth,5);
  expect(clearance).toBeGreaterThan(.01);
  expect(topError).toBeLessThan(.0001);
  expect(bevelGap).toBeGreaterThan(.0002);
});

function dominantChannel({baseColor}){
  const rgb=[baseColor>>16 & 255,baseColor>>8 & 255,baseColor & 255];
  return rgb.indexOf(Math.max(...rgb));
}

it('distinguishes ruby, emerald and sapphire in Pixi while sharing the T10 satin inlay',()=>{
  const colors=['ruby','emerald','sapphire'];
  const crystal=colors.map(color=>jewelMaterial('Emerald',faces[0].goldDepth,color));
  const gold=colors.map(color=>jewelMaterial('Gold',faces[0].goldDepth,color));
  const original=jewelMaterial('Emerald');
  try{
    expect(crystal.map(dominantChannel)).toEqual([0,1,2]);
    expect(crystal[1].baseColor).toBe(original.baseColor);
    expect(crystal[1].extraBits).toEqual(original.extraBits);
    const bits=crystal.map(m=>m.extraBits[0]);
    expect(new Set(bits.map(b=>b.name)).size).toBe(3);
    // The fragment shader replaces the base albedo with two mineral tints.
    for(const [channel,bit] of bits.entries()){
      const source=bit.gl.fragment.material.replace(/\s/g,'');
      const tones=source.match(/mix\(vec3\(([^)]+)\),vec3\(([^)]+)\),garden118\)/);
      expect(tones).not.toBeNull();
      for(const tone of tones.slice(1)){
        const rgb=tone.split(',').map(Number);
        expect(rgb.indexOf(Math.max(...rgb))).toBe(channel);
      }
    }
    for(const inlay of [gold[0],gold[2]]){
      expect(inlay.baseColor).toBe(gold[1].baseColor);
      expect(inlay.roughness).toBe(gold[1].roughness);
      expect(inlay.metallic).toBe(gold[1].metallic);
      expect(inlay.extraBits).toEqual(gold[1].extraBits);
    }
  }finally{for(const m of [...crystal,...gold,original])m.destroy()}
});

it('opens on 10, shows all outcomes and preserves the pose and gold when switching stones',async()=>{
  let stage,scene;
  const notify=vi.fn(),render=vi.fn();
  const fetchModel=vi.fn(async()=>({ok:true,arrayBuffer:async()=>Uint8Array.from(glb).buffer}));
  const t20=jewelMaterial('Gold');
  try{
    vi.stubGlobal('devicePixelRatio',1);
    vi.stubGlobal('matchMedia',()=>({matches:true}));
    vi.stubGlobal('removeEventListener',vi.fn());
    vi.stubGlobal('cancelAnimationFrame',vi.fn());
    vi.stubGlobal('ResizeObserver',class {observe(){} disconnect(){}});
    vi.stubGlobal('fetch',fetchModel);
    vi.spyOn(Application.prototype,'init').mockImplementation(async function(options){
      this.renderer={canvas:new EventTarget(),gl:{getParameter:()=>'WebGL 2.0'},
        resize:vi.fn(),render,destroy:vi.fn()};
      for(const plugin of Application._plugins)plugin.init.call(this,options);
      stage=this.stage;
    });
    scene=await emerald({clientWidth:320,append:vi.fn()},'emerald.glb',faces,notify,'ruby');
    const die=stage.children[0].root.children.find(o=>o.children.length===3);
    const shown=()=>{
      const z=axes.map(n=>n.clone().applyQuaternion(die.quaternion).z);
      return faces[z.indexOf(Math.max(...z))].value;
    };
    expect(shown()).toBe(10);
    for(let n=1;n<=10;n++){
      scene.roll(n);
      expect(shown()).toBe(n);
      expect(notify).toHaveBeenNthCalledWith(n,n);
    }
    expect(()=>scene.roll(0)).toThrow(RangeError);
    expect(()=>scene.roll(11)).toThrow(RangeError);
    expect(notify).toHaveBeenCalledTimes(10);
    const inlay=die.children.find(mesh=>mesh.material.metallic>.9);
    const gold=inlay.material;
    const [bit]=gold.extraBits;
    expect(bit.name).not.toBe(t20.extraBits[0].name);
    expect(bit.gl.vertex.afterTransform.replace(/\s/g,'')).toContain(
      'smoothstep(.0001,.0002,abs(depth118-'+faces[0].goldDepth+'))'
    );
    const body=die.children.find(mesh=>mesh.material.metallic===0 && mesh.material.extraBits.length);
    const groove=die.children.find(mesh=>!mesh.material.extraBits.length);
    const channels=()=>[dominantChannel(body.material),dominantChannel(groove.material)];
    expect(channels()).toEqual([0,0]);
    scene.roll(6);
    const pose=die.quaternion.clone(),geometry=body.geometry;
    const replaced=[body.material,groove.material];
    render.mockClear();
    scene.setStone('ruby');
    expect(()=>scene.setStone('invalid')).toThrow(RangeError);
    expect(render).not.toHaveBeenCalled();
    scene.setStone('sapphire');
    expect(channels()).toEqual([2,2]);
    replaced.push(body.material,groove.material);
    scene.setStone('emerald');
    expect(channels()).toEqual([1,1]);
    expect(replaced.every(m=>m.destroyed)).toBe(true);
    expect(inlay.material).toBe(gold);
    expect(render).toHaveBeenCalledTimes(2);
    expect(body.geometry).toBe(geometry);
    expect(die.quaternion).toEqual(pose);
    expect(notify).toHaveBeenCalledTimes(11);
    expect(fetchModel).toHaveBeenCalledOnce();
    expect(Application.prototype.init).toHaveBeenCalledOnce();
  }finally{scene?.dispose();t20.destroy();vi.unstubAllGlobals();vi.restoreAllMocks()}
});

// Count separated bands of gold by merging the projected triangle spans.
function bands(triangles,axis){
  const spans=triangles.map(t=>t.map(p=>axis.dot(p))).map(s=>[Math.min(...s),Math.max(...s)]);
  let end=-Infinity,count=0;
  for(const [a,b] of spans.sort((a,b)=>a[0]-b[0])){
    if(a>end+.00001)count++;
    end=Math.max(end,b);
  }
  return count;
}

it('engraves separate underlines for 6 and 9 and both digits below the compass on 10',()=>{
  const {positions,indices}=parts.find(p=>p.name==='Gold').geometry;
  const glyphs=faces.map(()=>[]);
  for(let j=0;j<indices.length;j+=3){
    const tri=Array.from(indices.subarray(j,j+3),index=>new Vector3().fromArray(positions,index*3));
    const depths=axes.map(n=>n.dot(tri[0]));
    glyphs[depths.indexOf(Math.max(...depths))].push(tri);
  }
  for(const [i,{value}] of faces.entries()){
    expect(bands(glyphs[i],up[i])).toBe([6,9].includes(value)?3:2);
    if(value===10){
      const digits=glyphs[i].filter(t=>up[i].dot(t[0])<.15);
      expect(bands(digits,right[i])).toBe(2);
      expect(bands(glyphs[i].filter(t=>up[i].dot(t[0])>.15),right[i])).toBe(3);
    }
  }
});

it('keeps the T10 preview out of production and rejects indirect game startup imports',async()=>{
  try{
    vi.stubEnv('CF_PAGES','1');
    async function config(branch){
      vi.stubEnv('CF_PAGES_BRANCH',branch);
      vi.resetModules();
      return (await import('../vite.config.js')).default;
    }
    expect((await config('main')).build.rollupOptions?.input?.emerald119).toBeUndefined();
    for(const branch of ['development','feat/dev-119-emerald-d10']){
      const {build,plugins}=await config(branch);
      const entries=build.rollupOptions.input;
      expect(entries.emerald119).toMatch(/emerald-119[/\\]index.html$/);
      const chunks=Object.fromEntries(Object.keys(entries).map(name=>[name,{
        name,type:'chunk',fileName:name,isEntry:true,imports:[],dynamicImports:[]
      }]));
      chunks.emerald119.dynamicImports.push('studio');
      chunks.studio={type:'chunk',imports:[],dynamicImports:[]};
      const guard=plugins.find(p=>p.name==='alea-check-prometheus-trial');
      const verify=()=>guard.generateBundle.call({error:message=>{throw Error(message);}},null,chunks);
      expect(verify).not.toThrow();
      chunks.studio.imports.push('index');
      expect(verify).toThrow(/imports the main game/);
    }
  }finally{vi.unstubAllEnvs();vi.resetModules()}
});
