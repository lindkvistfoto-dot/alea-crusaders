import {afterEach,expect,it,vi} from 'vitest';
import {boardSize} from '../features/map/prometheus/board-size.js';
import {tracedRender} from '../features/map/prometheus/render-trace.js';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {lensDetail} from '../features/map/prometheus/actor-overview.js';
import {Geometry3D} from '@pixi/3d';

afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});

it('links slow texture calls in both cameras by run-local ID without copying labels or URLs',()=>{
  vi.useFakeTimers();
  const meter=frameMeter();
  meter.start();
  const source={label:'secret-label',resource:{url:'private-url'},format:'rgba32float',
    pixelWidth:2048,pixelHeight:32,mipLevelCount:2,sampleCount:1};
  const init=vi.fn(s=>{vi.advanceTimersByTime(4);return s;});
  const renderer={gpu:{device:{}},texture:{_initSource:init},material3d:{materialStoreBuffer:{texture:{source}}}};
  function trace(s,lens){
    const sample=lens?meter.secondSample(0,true,60):meter.sceneSample('action',null,0,60);
    return tracedRender(renderer,()=>renderer.texture._initSource(s),sample?.mark,lens);
  }
  expect(trace(source,false)).toBe(source);
  trace(source,true);
  expect(renderer.texture._initSource).toBe(init);
  trace({...source,format:'private-format',uploadMethodId:'private-id'},true);
  const first=meter.snapshot();
  expect(first.textures).toMatchObject([
    {id:1,kind:'material',lens:false,ms:4,width:2048,height:32,format:'rgba32float'},
    {id:1,lens:true,ms:4},{id:2,lens:true,kind:'gpu',format:'–'}]);
  expect(JSON.stringify(first)).not.toMatch(/secret|private/);
  for(let i=0;i<20;i++)trace({},false);
  expect(meter.stop().textures).toHaveLength(8);
  expect(first.textures).toHaveLength(3);
  meter.start();
  expect(meter.snapshot().textures).toBeUndefined();
  trace({},false);
  expect(meter.stop().textures[0].id).toBe(1);
});

it('keeps the original GPU failure and unwinds tracing even for unreadable source metadata',()=>{
  const meter=frameMeter();
  meter.start();
  const error=new Error('GPU lost');
  function init(){throw error;}
  const renderer={gpu:{device:{}},texture:{_initSource:init},get material3d(){throw Error('disposed');}};
  const sample=meter.sceneSample('idle',null,1,60);
  expect(()=>tracedRender(renderer,()=>renderer.texture._initSource({}),sample.mark,false)).toThrow(error);
  expect(renderer.texture._initSource).toBe(init);
});

it('avoids synchronous reflow only on the same connected observed full board and clears a stale transfer before paint',()=>{
  const observers=[],discard=vi.fn(),size=boardSize(discard);
  const cam={cw:960,ch:680};
  class Observer{
    constructor(receive){this.receive=receive;observers.push(this);}
    disconnect=vi.fn();
    observe(target){this.target=target;}
    resize(width){this.receive([{target:this.target,contentRect:{width,height:680}}]);}
  }
  const map={isConnected:true,ownerDocument:{defaultView:{ResizeObserver:Observer}},parentElement:{}};
  const layout=vi.fn(()=>42);
  Object.defineProperty(map,'clientWidth',{get:layout});
  size.submitted(map,true);
  expect(size.accepts(map,cam)).toBe(false);
  observers[0].resize(960);
  expect(size.accepts(map,cam)).toBe(true);
  expect(layout).toHaveBeenCalledOnce();
  observers[0].resize(801);
  expect(discard).toHaveBeenCalledOnce();
  observers[0].resize(960);
  expect(size.accepts(map,cam)).toBe(true);
  size.submitted(map,true);
  observers[0].resize(931);
  expect(discard).toHaveBeenCalledOnce();
  observers[0].resize(960);
  expect(size.accepts(map,cam)).toBe(true);
  expect(size.accepts({clientWidth:960,clientHeight:680},cam)).toBe(true);
  observers[0].resize(0);
  expect(discard).toHaveBeenCalledOnce();
  map.parentElement={};
  expect(size.accepts(map,cam)).toBe(false);
  size.clear();
  expect(observers[0].disconnect).toHaveBeenCalledOnce();
  observers[0].resize(960);
  size.submitted(map,false);
  expect(size.accepts(map,cam)).toBe(false);
});

it.each([['lyra','131/cap'],['evalin','body/featherCoverts']])(
  'uses the existing Film surface only for a passive %s in the background', (model,label)=>{
    let reply;
    vi.stubGlobal('Worker',class{
      postMessage(){reply=()=>this.onmessage({data:new Uint16Array([0,1,2])});}
      terminate(){}
    });
    const full=new Geometry3D({positions:new Float32Array(9),indices:new Uint16Array(30000),
      dynamic:true,interleave:false,quantizeNormals:false});
    const mesh={label,geometry:full},eye={label:'body/eyes',geometry:full};
    const detail=lensDetail({children:[mesh,eye]},model,{camera2:true,shadows:'high'},new AbortController().signal);
    const rect={cam:{face:false,D:6,mid:1,s:0,c:1,F:890,tx:0,tz:1,ch:528},principals:1,h:528};
    const update=(change={})=>detail.update(rect,{x:0,y:0,z:-3},{id:'a',background:true,model,...change});
    update();expect(reply).toBeTypeOf('function');
    update({background:false});reply();
    expect(mesh.geometry).toBe(full);
    update();
    expect(mesh.geometry).not.toBe(full);
    expect(mesh.geometry.attributes.aPosition.buffer).toBe(full.attributes.aPosition.buffer);
    expect(eye.geometry).toBe(full);
    update({target:true});
    expect(mesh.geometry).toBe(full);
    detail.destroy();full.destroy(true);
  });
