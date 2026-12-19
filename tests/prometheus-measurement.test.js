import {test} from 'vitest';
import assert from 'node:assert/strict';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {bitmapRenderer} from '../features/map/prometheus/gpu-timer.js';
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
