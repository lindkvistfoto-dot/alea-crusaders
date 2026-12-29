import {afterEach,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {Container3D} from '@pixi/3d';
import {battleModels} from '../features/map/prometheus/pixi-scene.js';
import {createAlly} from '../features/map/prometheus/pixi-allies.js';
import {tileSource} from '../features/map/prometheus/tile-source.js';
import {fireForecast,fireResources,firePipelines} from '../features/map/prometheus/summon-warmup.js';
import {tracedRender} from '../features/map/prometheus/render-trace.js';
import {shot} from '../dev-tests/prometheus-161/shot.js';
import {summary} from '../dev-tests/prometheus-161/bench.js';
import {mageFrame} from '../features/map/prometheus/magic-events.js';

afterEach(()=>vi.unstubAllGlobals());
const local=()=>vi.stubGlobal('fetch',vi.fn(url=>new Response(readFileSync(url))));
const find=(node,label)=>node.children.find(child=>child.label===label);

it('stages the real hand rig once, dark until the visible pose, with separate combat geometry',async()=>{
  local();
  const ctrl=new AbortController();
  const actor=await createAlly('lyra',ctrl.signal);
  const effect=actor.prepareFire();
  const elemental=await createAlly('fire',ctrl.signal);
  try{
    expect(effect).toBe(actor.prepareFire());
    await vi.waitUntil(()=>effect.figure);
    expect(effect.root.visible).toBe(false);
    expect(effect.figure.visible).toBe(false);
    expect(effect.figure).not.toBe(elemental.node);
    expect(effect.figure.children[0].skeleton).not.toBe(elemental.node.children[0].skeleton);
    expect(effect.figure.children[0].geometry.dynamic).toBe(true);
    actor.pose(mageFrame(1600,0,{start:0,clip:'fire',kind:'spirit'}),{});
    expect(effect.root.visible).toBe(true);
    expect(effect.figure.visible).toBe(true);
    actor.pose(mageFrame(1700,0),{});
    expect(effect.root.visible).toBe(false);
    expect(effect.figure.visible).toBe(false);
    expect(find(actor.node,'MA01C')).toBe(effect.root);
    expect(fetch.mock.calls.filter(([url])=>String(url).includes('element-41'))).toHaveLength(1);
  }finally{ctrl.abort();actor.destroy();elemental.destroy();}
});

it('promotes only an authorised map pose, then reuses the detached fire rig after dismissal',async()=>{
  local();
  const {pose,profiles}=shot('small');
  const root=new Container3D(),ctrl=new AbortController(),cast=battleModels({root},ctrl.signal,profiles[0]);
  const draw=t=>{const [{items,rect}]=pose(t);return cast.update(items,rect);};
  try{
    await vi.waitUntil(()=>draw(0).length===1);
    await vi.waitUntil(()=>cast.warmFire(null,true)===false);
    expect(root.children).toHaveLength(1);
    expect(draw(2500)).toHaveLength(2);
    const previous=root.children[1];
    draw(8700);
    expect(root.children).toHaveLength(1);
    expect(draw(2700)).toHaveLength(2);
    expect(root.children[1]).toBe(previous);
  }finally{ctrl.abort();cast.destroy();}
});

it('bounds each preparation step and cancels work on teardown',()=>{
  let fire;
  vi.stubGlobal('requestIdleCallback',fn=>{fire=fn;return 7;});
  vi.stubGlobal('cancelIdleCallback',vi.fn());
  const get=vi.fn(),renderer={gpu:{device:{}},buffer:{getGPUBuffer:get}};
  const a={data:new Uint8Array(3)},b={data:new Uint8Array(6)};
  const node={geometry:{dynamic:true,buffers:[a,a,b]}};
  const stream=fireResources({},renderer,node);
  stream.next();expect(get).toHaveBeenCalledTimes(1);
  stream.next();expect(get).toHaveBeenCalledTimes(2);
  expect(stream.next().done).toBe(true);
  const task=fireForecast({},renderer,new AbortController().signal),lookup=vi.fn();
  task.schedule(lookup);
  task.destroy();fire({timeRemaining:()=>10});
  expect(cancelIdleCallback).toHaveBeenCalledWith(7);
  expect(lookup).not.toHaveBeenCalled();
});

it('avoids a canvas upload while preserving premultiplied white and coloured pixels',()=>{
  const data=new Uint8ClampedArray([255,255,255,45,165,73,0,128,255,128,150,0]);
  const source=tileSource({width:3,height:1,getContext:()=>({getImageData:()=>({data})})},'test');
  expect(source.uploadMethodId).toBe('buffer');
  expect([...source.resource]).toEqual([45,45,45,45,83,37,0,128,0,0,0,0]);
  expect(source.alphaMode).toBe('premultiplied-alpha');
  source.destroy();
});

it('restores renderer methods and reports the costly texture even if rendering fails',()=>{
  const init=vi.fn(()=>{throw Error('device');});
  const texture=Object.create({_initSource:init});
  const renderer={gpu:{device:{}},texture};
  const mark=vi.fn(()=>4);
  expect(()=>tracedRender(renderer,()=>texture._initSource(),mark,true)).toThrow('device');
  expect(mark).toHaveBeenCalledWith('lensTexture',4);
  expect(Object.hasOwn(texture,'_initSource')).toBe(false);
  expect(texture._initSource).toBe(init);
});

it.each(['film','max','mobile','small'])('replays the same ordered summon and departure for %s',mode=>{
  const {pose}=shot(mode);
  const both=pose(500);
  expect(both.length).toBe(mode==='mobile'?1:2);
  expect(both[0].items[0].data.preparation.kind).toBe('spirit');
  if(mode==='film'){
    expect(both[0].rect.w).toBe(1888);
    expect(both[1].rect.w).toBe(706);
  }
  if(mode==='mobile')expect(both[0].rect.w).toBe(1014);
  for(const [t,clip] of [[2500,6],[5500,7]]){
    for(const frame of pose(t))expect(frame.items.find(a=>a.model==='fire').data.clip).toBe(clip);
  }
  for(const frame of pose(8500))expect(frame.items.some(a=>a.model==='fire')).toBe(false);
});

it('cannot report 60/60 for missing answers, drops, one slow camera or software',()=>{
  const data=Array.from({length:540},(_,i)=>({t:i,start:i*1000/60,answers:[i*1000/60+4,i*1000/60+7]}));
  expect(summary(data,0,true).goal).toBe(true);
  expect(summary(data,1,true).goal).toBe(false);
  expect(summary(data,0,false).goal).toBeNull();
  data.at(-1).answers[0]+=100;
  expect(summary(data,0,true).goal).toBe(false);
  delete data[2].answers[1];
  expect(()=>summary(data,0,true)).toThrow('Saknad kvittens');
});

it('warms a single matching pipeline without binding, drawing or retaining a detached model',()=>{
  const renderer={pipeline:{getPipeline:vi.fn()}};
  const geometry={dynamic:true,topology:'triangle-list'};
  const mesh={geometry,material:{state:{depthMask:true}}};
  const shader={gpuProgram:{}};
  const original=vi.fn();
  const pipe={draw:original};
  const warm=firePipelines({_meshPipe:pipe},renderer);
  const draw=bit=>pipe.draw({passBit:bit},{renderer});
  warm.offer(mesh,{bit:2},shader);
  warm.offer(mesh,{bit:2},shader);
  warm.render(()=>{draw(4);expect(renderer.pipeline.getPipeline).not.toHaveBeenCalled();draw(2);draw(2);});
  expect(renderer.pipeline.getPipeline).toHaveBeenCalledOnce();
  expect(renderer.pipeline.getPipeline).toHaveBeenCalledWith(geometry,shader.gpuProgram,mesh.material.state,'triangle-list',undefined);
  expect(original).toHaveBeenCalledTimes(3);
  expect(pipe.draw).toBe(original);
  mesh.destroyed=true;
  warm.render(()=>draw(2));
  expect(renderer.pipeline.getPipeline).toHaveBeenCalledOnce();
});
