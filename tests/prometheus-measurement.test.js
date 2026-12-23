import {test,vi} from 'vitest';
import assert from 'node:assert/strict';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {bitmapRenderer} from '../features/map/prometheus/gpu-timer.js';
import {gpuTimer,timedDevice} from '../features/map/prometheus/pixi-timing.js';
import {prometheus} from '../features/map/prometheus/controller.js';

test('local measurement uses the existing controller without starting workers or changing the preset',()=>{
  let workers=0;
  const engine=prometheus({mode:'auto',view:()=>null,createWorker:()=>{workers++;}});
  const before=engine.stats();
  engine.measurement.start();
  assert.equal(engine.measurement.snapshot().active,true);
  const report=engine.measurement.stop();
  assert.equal(report.gpuStatus,'none');
  assert.equal(report.cpu,null);
  assert.deepEqual(engine.stats(),before);
  assert.equal(workers,0);
});

test('no idle gaps, hidden-tab returns, stale replies or new-session carryover',()=>{
  const m=frameMeter();
  m.pair(0,1,1,30,1,2,1);
  assert.equal(m.snapshot().cpu,null);
  m.start();
  const first=m.token;
  m.tick(1,10);m.tick(1,26);
  m.pair(first,1,33,30,10,12,1);
  m.pair(first,1,100,30,16,19,3);
  m.tick(2,5000);
  m.pair(first,2,5100,30,7,9,2);
  m.interrupt();
  m.tick(2,10000);
  m.pair(first,2,10001,30,900,901,10);
  m.pair(m.token,2,10002,20,20,22,3);
  m.pair(m.token,2,10057,20,2,3,1);
  const report=m.stop();
  assert.equal(report.interval.count,2);
  assert.equal(report.interval.max,67);
  assert.equal(report.late,1);
  assert.equal(report.raf.max,16);
  assert.equal(report.cpu.max,20);
  assert.equal(report.roundTrip.max,22);
  assert.equal(report.put.max,3);
  m.pair(m.token,2,99999,20,400,410,40);
  assert.deepEqual(m.snapshot(),report);
  m.start();
  m.webgl(first,12,13,{supported:true,ms:4});
  assert.equal(m.snapshot().cpu,null);
  assert.equal(m.snapshot().gpu,null);
});

test('bounded window computes numeric median rank, P95, maximum and GPU availability independently',()=>{
  const m=frameMeter();m.start();
  m.webgl(m.token,999,999,{supported:false});
  assert.equal(m.snapshot().gpuStatus,'unavailable');
  m.webgl(m.token,888,888,{supported:true});
  assert.equal(m.snapshot().gpuStatus,'pending');
  for(let n=1;n<=300;n++)m.webgl(m.token,n,n+5,{supported:true,ms:n/2});
  const result=m.stop();
  assert.deepEqual(result.webglWorker,{count:302,samples:300,median:150,p95:285,max:300});
  assert.equal(result.gpu.p95,142.5);
  assert.equal(result.gpuStatus,'measured');
  assert.equal(result.webglTrip.max,305);
});

function clock(){
  const gl={TIME_ELAPSED_EXT:1,GPU_DISJOINT_EXT:2,QUERY_RESULT_AVAILABLE:3,QUERY_RESULT:4,
    checks:0,opened:0,deleted:0,ready:false,disjoint:false,read:0,
    getExtension(name){assert.equal(name,'EXT_disjoint_timer_query_webgl2');this.checks++;return this;},
    createQuery(){return {};},deleteQuery(){this.deleted++;},
    beginQuery(){this.opened++;this.running=true;},endQuery(){this.running=false;},
    getParameter(){return this.disjoint;},
    getQueryParameter(q,k){
      if(k===this.QUERY_RESULT_AVAILABLE)return this.ready;
      this.read++;
      assert.ok(this.ready&&!this.disjoint);
      return 2350000;
    }
  };
  return gl;
}
test('timer never waits, polls one query per context and excludes transfer, disjoint results and earlier sessions',()=>{
  const gl=clock(),canvas={transferToImageBitmap(){assert.ok(!gl.running);return 'bitmap';}};
  const draw=bitmapRenderer(gl,canvas,(_frame,marker)=>{marker.palm=[1,2];});
  const sample=measure=>{
    const marker={};
    assert.equal(draw({measure},marker),'bitmap');assert.deepEqual(marker.palm,[1,2]);
    return marker.timing;
  };
  assert.equal(sample(0),undefined);assert.equal(gl.checks,0);
  sample(1);sample(1);
  assert.equal(gl.opened,1);assert.equal(gl.read,0);
  gl.ready=true;assert.equal(sample(1).ms,2.35);
  gl.disjoint=true;assert.equal(sample(1).ms,undefined);
  gl.disjoint=false;sample(1);
  assert.equal(sample(2).ms,undefined);assert.equal(gl.read,1);
  sample(0);assert.equal(gl.deleted,gl.opened);
});

test('missing or faulty timers do not affect draw calls and never invent a GPU time',()=>{
  for(const gl of [{getExtension:()=>null},{getExtension(){throw Error('disabled');}},
      {...clock(),endQuery(){throw Error('unavailable');}}]){
    const marker={};
    const draw=bitmapRenderer(gl,{transferToImageBitmap:()=>7},()=>{marker.drawn=true;});
    assert.equal(draw({measure:1},marker),7);
    assert.equal(marker.drawn,true);
    assert.deepEqual(marker.timing,{supported:false});
  }
});

test('measures accepted scene submissions by backend, phase and clip without splicing busy or idle time',()=>{
  const meter=frameMeter();
  const submit=(phase,id,now,name='WebGPU',goal=60)=>{
    const sample=meter.sceneSample(phase,id,now,goal);
    meter.sceneFrame(sample,name,1510,906,3);
    meter.sceneFrame(sample,name,1510,906,3);
    return sample;
  };
  assert.equal(submit('idle',0,0),undefined);
  meter.start();
  submit('idle',0,0);submit('idle',0,50);
  submit('duel',1,2000);submit('duel',1,2016);submit('duel',1,2033);
  submit('idle',0,5000);
  submit('duel',1,5300);submit('duel',1,5360);
  submit('duel',2,8000);submit('duel',2,8017);
  submit('action',3,8020);submit('action',3,8037);
  meter.pair(meter.token,4,8500,30,18,19,.1,'CPU',560);
  meter.pair(meter.token,4,8534,30,18,19,.1,'CPU',560);
  submit('duel',5,9000,'WebGL2');
  const r=meter.stop();
  assert.equal(r.scene.length,5);
  const [idle,duel,action,fallback,webgl]=r.scene;
  assert.equal(idle.interval.count,1);
  assert.equal(idle.over50,0);
  assert.equal(duel.interval.count,4);
  assert.equal(duel.interval.p95,60);
  assert.equal(duel.steady.interval.count,4);
  assert.equal(duel.over50,1);
  assert.equal(duel.fps,4000/110);
  assert.equal(duel.goal,60);
  assert.equal(action.interval.max,17);
  assert.equal(fallback.backend,'CPU');
  assert.equal(fallback.width,560);
  assert.equal(fallback.goal,30);
  assert.equal(fallback.interval.max,34);
  assert.equal(webgl.interval,null);
  assert.equal(webgl.backend,'PixiJS 3D · WebGL2');
  assert.equal(r.duel.cpu,2);
  assert.equal(r.duel.gpu,8);
});

test('one-minute scene report retains all frame intervals and offers Labb 05 warm-up exclusion',()=>{
  const meter=frameMeter();meter.start();
  for(let i=0;i<=3720;i++){
    const sample=meter.sceneSample('duel',1,1000*i/60,60);
    meter.sceneFrame(sample,'WebGPU',3840,1945,8);
  }
  const [r]=meter.stop().scene;
  assert.equal(r.interval.count,3720);
  assert.equal(r.steady.interval.samples,3600);
  assert.equal(r.steady.fps,60);
  assert.ok(Math.abs(r.steady.interval.p95-1000/60)<1e-8);
  assert.equal(r.gpu,null);
});

test('accepts drained GPU results only on submitted frames and excludes invalid or late readings',async()=>{
  const meter=frameMeter();meter.start();
  const sample=meter.sceneSample('duel',1,0,60);
  sample.method='test';
  sample.drain=async()=>{sample.receiveGPU(0);sample.receiveGPU(NaN);sample.receiveGPU(4.5);};
  meter.sceneFrame(sample,'WebGPU',960,744,2);
  const skipped=meter.sceneSample('duel',1,15,60);
  meter.interrupt();meter.sceneFrame(skipped,'WebGPU',960,744,2);
  const report=await meter.finish();
  assert.equal(report.scene[0].gpu.median,4.5);
  assert.equal(report.scene[0].frames,1);
  assert.equal(report.scene[0].attempts,1);
  meter.start();
  const old=meter.sceneSample('idle',undefined,100,60);
  old.drain=async()=>{};
  meter.sceneFrame(old,'WebGPU',960,744,2);
  const done=meter.stop();
  old.receiveGPU(9);
  assert.deepEqual(meter.snapshot(),done);
  assert.equal(done.scene[0].gpu,null);
});

test('shared WebGL timer samples only on request, skips busy scopes and discards all disjoint queries',async()=>{
  const gl={...clock(),getQuery(_,key){return key===this.CURRENT_QUERY?this.running:64;},
    CURRENT_QUERY:17,QUERY_COUNTER_BITS_EXT:18,isContextLost:()=>false};
  const timer=gpuTimer({gl}),m=frameMeter();
  timer.begin();timer.end();assert.equal(gl.checks,0);
  m.start();
  function frame(t){
    const sample=m.sceneSample('duel',2,t,60);
    timer.begin(sample);timer.end();m.sceneFrame(sample,'WebGL2',960,744,2);
  }
  for(let i=0;i<12;i++)frame(i*16);
  assert.equal(gl.opened,2);
  assert.equal(gl.read,0);
  gl.disjoint=true;frame(201);
  gl.disjoint=false;gl.ready=true;
  const [row]=(await m.finish()).scene;
  assert.equal(row.gpu.samples,1);
  assert.equal(row.gpu.median,2.35);
  assert.equal(row.attempts,3);
  timer.destroy();
  assert.equal(gl.deleted,2);
});

test('missing timestamps keep the Pixi renderer usable without fabricating a GPU time',async()=>{
  let requests=0;
  const adapter={features:new Set(['indirect-first-instance']),limits:{},requestDevice(){requests++;throw Error('disabled');}};
  assert.equal(await timedDevice(adapter),null);assert.equal(requests,0);
  adapter.features.add('timestamp-query');
  assert.equal(await timedDevice(adapter),null);assert.equal(requests,1);
  const timer=gpuTimer({gpu:{device:{features:adapter.features}}}),m=frameMeter();m.start();
  const sample=m.sceneSample('duel',1,10,60);
  timer.begin(sample);timer.end();m.sceneFrame(sample,'WebGPU',500,400,2);
  const [r]=(await m.finish()).scene;
  assert.equal(r.method,null);
  assert.equal(r.gpu,null);
  timer.destroy();
});

test('WebGPU timestamps bracket one Pixi submission and async results are attributed to the submitted phase',async()=>{
  vi.stubGlobal('GPUBufferUsage',{QUERY_RESOLVE:1,COPY_SRC:2,COPY_DST:4,MAP_READ:8});
  vi.stubGlobal('GPUMapMode',{READ:1});
  try{
    let destroyed=0,unmapped=0;
    const commands=[];
    const cmd={
      beginComputePass({timestampWrites:w}){return {end:()=>commands.push('stamp'+w.endOfPassWriteIndex)};},
      resolveQuerySet(){commands.push('resolve');},copyBufferToBuffer(){commands.push('copy');}
    };
    const encoder={
      renderStart(){commands.push('start');this.commandEncoder=cmd;},
      finishRenderPass(){commands.push('finish');},
      postrender(){commands.push('submit');this.commandEncoder=null;}
    };
    function runner(){
      return {items:[encoder],remove(h){this.items=this.items.filter(x=>x!==h);}};
    }
    const runners={renderStart:runner(),postrender:runner()};
    function resource(){
      return {destroy(){destroyed++;},mapAsync:async()=>{},mapState:'mapped',
        getMappedRange:()=>new BigUint64Array([100000n,2690000n]).buffer,unmap(){unmapped++;}};
    }
    const device={features:new Set(['timestamp-query']),createQuerySet:resource,createBuffer:resource};
    const timer=gpuTimer({gpu:{device},encoder,runners});
    const m=frameMeter();m.start();
    for(const phase of ['duel','idle']){
      const sample=m.sceneSample(phase,1,1,60);
      timer.begin(sample);
      for(const h of runners.renderStart.items)h.renderStart();
      commands.push('draw');
      for(const h of runners.postrender.items)h.postrender();
      timer.end();
      m.sceneFrame(sample,'WebGPU',400,300,2);
    }
    const one=['start','stamp0','draw','finish','stamp1','resolve','copy','submit'];
    assert.deepEqual(commands,[...one,...one]);
    assert.equal(m.snapshot().scene[0].gpu,null);
    const rows=(await m.finish()).scene;
    assert.deepEqual(rows.map(row=>row.gpu.median),[2.59,2.59]);
    timer.destroy();
    assert.equal(destroyed,5);assert.equal(unmapped,2);
    assert.deepEqual(runners.renderStart.items,[encoder]);
    assert.deepEqual(runners.postrender.items,[encoder]);
  }finally{vi.unstubAllGlobals();}
});

test('separates opt-in board timings and occupied queue counts from rendered frames',()=>{
  const engine=prometheus({mode:'max3d',view:()=>null});
  const m=engine.measurement;
  assert.equal(m.board,null);
  m.start();
  m.board(12.5);m.board(19);
  const report=m.stop();
  assert.equal(report.board.count,2);
  assert.equal(report.board.max,19);
  assert.equal(report.cpu,null);
  assert.deepEqual(report.scene,[]);
  assert.equal(m.board,null);
  m.start();
  assert.equal(m.stop().board,null);
  const meter=frameMeter();
  meter.start();
  meter.sceneNote('queue');meter.sceneNote('map');meter.sceneNote('queue');
  assert.equal(meter.stop().events.queue,2);
  meter.sceneNote('queue');
  assert.equal(meter.snapshot().events.queue,2);
  meter.start();
  assert.equal(meter.stop().events.queue,0);
});
