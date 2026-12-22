import {afterEach,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {prometheus} from '../features/map/prometheus/controller.js';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {KICK_FRAMES} from '../features/map/prometheus/coin.js';

// Keep one module binding. Replacing the mock factory across dynamic
// imports can race the previous unmock when the suite runs in parallel.
const device=vi.hoisted(()=>vi.fn());
vi.mock('../features/map/prometheus/duel-gpu.js',()=>({createDuelGPU:device}));
afterEach(()=>{
  vi.useRealTimers();
  vi.unstubAllGlobals();
  device.mockReset();
  vi.resetModules();
});
const bitmap=()=>({width:736,height:736,close:vi.fn()});

it('reports actual accepted duel frames and leaves older measurements unchanged',()=>{
  const meter=frameMeter();
  meter.start();
  const token=meter.token;
  meter.pair(token,1,1,30,1,2,1,'CPU',368);
  const old=meter.snapshot();
  meter.pair(token,1,34,30,1,2,1,'Astrid 77 · GPU',1120);
  meter.interrupt();
  meter.pair(token,2,67,30,1,2,1,'CPU',256);
  expect(meter.stop().duel).toEqual({cpu:1,gpu:1,width:1120,last:'Astrid 77 · GPU'});
  expect(old.duel).toEqual({cpu:1,gpu:0,width:368,last:'CPU'});
  meter.start();
  expect(meter.stop().duel).toEqual({cpu:0,gpu:0});
});

it('releases stale bitmaps even after switching to 2D and for discarded idle and end poses',()=>{
  vi.stubGlobal('document',{addEventListener(){}});
  vi.stubGlobal('cancelAnimationFrame',vi.fn());
  const worker={postMessage:vi.fn(),terminate:vi.fn()};
  const base={status:'active',visible_to_players:true,q:0,r:0};
  const state={enabled:true,motion:true,viewer:'P',actions:[],actors:[
    {...base,id:'a',source_type:'character',side:'heroes',name_snapshot:'Astrid Eldhjärta'},
    {...base,id:'b',source_type:'monster',side:'enemies',name_snapshot:'Skelettvakt',q:1}
  ],fight:{id:'f',status:'active',campaign_id:'game',round_number:1,active_actor_id:'a'}};
  const app=prometheus({mode:'auto',view:()=>state,loadout:()=> 'right-shield',createWorker:()=>worker});
  app.confirmed();
  expect(worker.postMessage).toHaveBeenCalledOnce();
  const frames=[bitmap(),bitmap(),bitmap(),bitmap()];
  worker.onmessage({data:{id:5,idle:true,buffer:frames[0]}});
  worker.onmessage({data:{id:5,endPose:true,buffer:frames[1],frames:[frames[2]]}});
  app.configure('flat');
  worker.onmessage({data:{id:5,buffer:frames[3]}});
  for(const frame of frames)expect(frame.close).toHaveBeenCalledOnce();
  expect(app.stats().mode).toBe('flat');
});

async function setupGPU(createDuelGPU){
  device.mockImplementation(createDuelGPU);
  vi.stubGlobal('fetch',async()=>new Response(readFileSync('features/map/prometheus/astrid-05.bin')));
  const replies=[];
  const scope={postMessage:(data,transfers)=>replies.push({data,transfers})};
  vi.stubGlobal('self',scope);
  await import('../features/map/prometheus/worker.js');
  return {replies,send:data=>scope.onmessage({data})};
}

const warm={warm:['right-shield'],ceiling:560};
const frame={kind:'down',id:1,t:3.96,angle:1.2,kit:'right-shield',width:368};
it('transfers a GPU pair and separate victim frames and survives a mid-settle context loss',async()=>{
  const made=[];
  const draw=vi.fn(({pass})=>{
    if(pass==='guard'&&made.length>=6)throw Error('GPU lost');
    const image=bitmap();
    made.push(image);
    return image;
  });
  draw.dispose=vi.fn();
  const {send,replies}=await setupGPU(async()=>draw);
  await send(warm);
  expect(replies[0].data).toMatchObject({gpuReady:true,rest:{'right-shield':[]}});
  for(const probe of made)expect(probe.close).toHaveBeenCalledOnce();
  await send({...frame,endPose:true});
  const {data,transfers}=replies[1];
  expect(data.buffer).toBe(made[4]);
  expect(data.frames[0]).toBe(made[5]);
  expect(data.frames).toHaveLength(KICK_FRAMES.length);
  expect(transfers).toEqual([data.buffer,...data.frames]);
  for(const crop of data.frames.slice(1))expect(crop.byteLength).toBe(184*184*4);
  expect(draw.dispose).toHaveBeenCalledOnce();
  expect(data.gpuReason).toBe('gpu-frame');
  await send({...frame,id:2});
  expect(replies[2].data.backend).toBe('CPU');
},20000);

it('unavailable GPU retains the full CPU pose',async()=>{
  const create=vi.fn(async()=>{throw Error('No WebGL');});
  const {send,replies}=await setupGPU(create);
  await send(warm);
  expect(replies[0].data.gpuReason).toBe('gpu-load');
  expect(replies[0].data.rest['right-shield']).toHaveLength(6);
  await send(frame);
  expect(replies[1].data.buffer.byteLength).toBe(368*368*4);
  expect(replies[1].data.backend).toBe('CPU');
  expect(create).toHaveBeenCalledOnce();
},20000);

it('low mode does not request the GPU',async()=>{
  const create=vi.fn();
  const low=await setupGPU(create);
  await low.send({...warm,ceiling:256});
  expect(low.replies[0].data.gpuReason).toBe('low');
  expect(create).not.toHaveBeenCalled();
},20000);

it('late GPU loading upgrades idle and new attacks, never an attack already in progress',async()=>{
  const ready=Promise.withResolvers(),started=Promise.withResolvers();
  const {send,replies}=await setupGPU(()=>{started.resolve();return ready.promise;});
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
  const preparing=send(warm);
  await started.promise;
  await vi.advanceTimersByTimeAsync(1201);
  await preparing;
  expect(replies[0].data.gpuReason).toBe('loading');
  await send(frame);
  ready.resolve(bitmap);
  await vi.advanceTimersByTimeAsync(1);
  expect(replies[2].data).toMatchObject({upgrade:true,gpuReady:true});
  await send(frame);
  expect(replies[3].data.backend).toBe('CPU');
  await send({...frame,idle:true});
  expect(replies[4].data.backend).toBe('Astrid 77 · GPU');
  await send({...frame,id:2});
  expect(replies[5].data.backend).toBe('Astrid 77 · GPU');
},20000);

it('rejects a stalled GPU before queuing more poses and falls back to CPU',async()=>{
  const draw=vi.fn(bitmap);
  draw.complete=vi.fn(async()=>false);
  draw.dispose=vi.fn();
  const {send,replies}=await setupGPU(async()=>draw);
  await send(warm);
  expect(draw).toHaveBeenCalledOnce();
  expect(draw.complete).toHaveBeenCalledWith(1000);
  expect(draw.dispose).toHaveBeenCalledOnce();
  expect(replies[0].data).toMatchObject({gpuReady:false,gpuReason:'gpu-slow'});
  await send(frame);
  expect(replies[1].data.backend).toBe('CPU');
},20000);

it('keeps special poses available without a second GPU model when Pixi owns the board',async()=>{
  const create=vi.fn();
  const {send,replies}=await setupGPU(create);
  await send({...warm,shared:true});
  expect(create).not.toHaveBeenCalled();
  expect(replies[0].data.rest['right-shield']).toHaveLength(6);
  await send(frame);
  expect(replies[1].data.backend).toBe('CPU');
  expect(replies[1].data.buffer.byteLength).toBe(368*368*4);
},20000);
