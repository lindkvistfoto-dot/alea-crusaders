import {afterEach,expect,it,vi} from 'vitest';
import {BufferImageSource,GpuBufferSystem,GpuTextureSystem,RendererType,Texture} from 'pixi.js';
import {Container3D,Geometry3D,Material3D,MaterialDataStoreBuffer,Mesh3D} from '@pixi/3d';
import {maxUpload} from '../features/map/prometheus/pixi-timing.js';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {roomStage} from '../features/map/prometheus/room-stage.js';
import {secondCamera} from '../features/map/prometheus/second-camera.js';
import {battleModels} from '../features/map/prometheus/pixi-scene.js';
import * as allies from '../features/map/prometheus/pixi-allies.js';

afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});

// Keep Pixi's real texture, material and buffer caches. Stub only the device
// boundary so this test runs without a browser or a physical GPU.
function renderer(uid){
  vi.stubGlobal('GPUTextureUsage',{TEXTURE_BINDING:4,COPY_DST:2,COPY_SRC:1,RENDER_ATTACHMENT:16});
  const device={
    createTexture:vi.fn(({size})=>({...size,destroy:vi.fn()})),
    createBuffer:vi.fn(({size})=>({getMappedRange:()=>new ArrayBuffer(size),unmap:vi.fn(),destroy:vi.fn()})),
    queue:{writeTexture:vi.fn(),writeBuffer:vi.fn()}
  };
  const store=new MaterialDataStoreBuffer({alignment:256,rendererType:RendererType.WEBGPU});
  const r={uid,gpu:{device},gc:{now:1,addResourceHash(){},addCollection(){}},material3d:{materialStoreBuffer:store}};
  r.texture=new GpuTextureSystem(r);
  r.buffer=new GpuBufferSystem(r);
  r.texture.contextChange(r.gpu);
  r.buffer.contextChange(r.gpu);
  r.destroy=()=>{store.destroy();r.buffer.destroy();r.texture.destroy();};
  return r;
}

function rig(){
  const texture=new Texture({source:new BufferImageSource({resource:new Uint8Array([33,44,55,255]),width:1,height:1})});
  const material=new Material3D({baseColorTexture:texture});
  const node=new Container3D();
  const [dynamic,atlas]=[true,false].map(dynamic=>{
    const geometry=new Geometry3D({dynamic,positions:new Float32Array([0,0,0,0,1,0,1,0,0]),indices:new Uint16Array([0,1,2])});
    node.addChild(new Mesh3D({geometry,material}));
    return geometry;
  });
  return {node,texture,material,dynamic,atlas,destroy(){
    node.destroy({children:true,geometry:true,material:true});
    texture.destroy(true);
  }};
}

it('warms each renderer cache, preserves texture updates and never steals another camera’s material row',async()=>{
  const a=renderer(1681),b=renderer(1682),actor=rig();
  const {texture,material,dynamic,atlas}=actor;
  const signal=new AbortController().signal;
  try{
    for(const r of [a,b]){
      const upload=maxUpload(r,signal,()=>true,{lens:r===b});
      await upload(actor.node);
      const {device}=r.gpu;
      expect(device.queue.writeTexture.mock.calls.some(([,data])=>data===texture.source.resource)).toBe(true);
      const creates=device.createTexture.mock.calls.length;
      expect(device.createBuffer).toHaveBeenCalledTimes(dynamic.buffers.length);
      expect(atlas.buffers.every(buf=>!buf._gpuData[r.uid])).toBe(true);
      // Reusing the same resources in a draw must be a cache hit.
      await upload(actor.node);
      r.texture.getGpuSource(texture.source);
      dynamic.buffers.forEach(buf=>r.buffer.getGPUBuffer(buf));
      expect(device.createTexture).toHaveBeenCalledTimes(creates);
      expect(device.createBuffer).toHaveBeenCalledTimes(dynamic.buffers.length);
    }
    expect(material._uploadQueue).toBe(a.material3d.materialStoreBuffer);
    expect(a.material3d.materialStoreBuffer.texture.source._gpuData[a.uid]).toBeTruthy();
    a.gpu.device.queue.writeTexture.mockClear();
    b.gpu.device.queue.writeTexture.mockClear();
    texture.source.update();
    for(const r of [a,b])expect(r.gpu.device.queue.writeTexture).toHaveBeenCalledOnce();
  }finally{actor.destroy();a.destroy();b.destroy();}
  expect(material.materialIndex).toBe(-1);
  for(const r of [a,b])for(const method of ['createBuffer','createTexture']){
    for(const {value} of r.gpu.device[method].mock.results)expect(value.destroy).toHaveBeenCalledOnce();
  }
});

it.each([false,true])('preloads detached Realism Evalin 136 before a first pose (camera2=%s)',async camera2=>{
  const r=renderer(1683),actor=rig(),view={root:new Container3D()};
  const load=vi.spyOn(allies,'createAlly').mockResolvedValue(actor);
  const models=battleModels(view,new AbortController().signal,{camera2,shadows:'high'},r);
  try{
    models.warm('evalin');
    await vi.waitFor(()=>expect(r.gpu.device.createBuffer).toHaveBeenCalledTimes(actor.dynamic.buffers.length));
    expect(load.mock.calls[0][2]).toMatchObject({evalin136:true,camera2});
    expect(view.root.children).toHaveLength(0);
    expect(actor.node.parent).toBeNull();
    expect(models.figureActor('evalin')).toBeUndefined();
  }finally{models.destroy();r.destroy();view.root.destroy();}
});

it('yields between uploads, stops on cancellation and skips hidden, touch and unsupported devices',async()=>{
  const abort=new AbortController(),actor=rig();
  const r={gpu:{device:{}},texture:{initSource:vi.fn()},buffer:{getGPUBuffer:vi.fn()}};
  const run=()=>maxUpload(r,abort.signal,()=>true,{lens:true});
  try{
    vi.stubGlobal('matchMedia',()=>({matches:true}));
    expect(run()).toBeUndefined();
    vi.stubGlobal('matchMedia',()=>({matches:false}));
    expect(maxUpload({gl:{}},abort.signal,()=>true,{lens:true})).toBeUndefined();
    vi.stubGlobal('document',{hidden:true});
    const upload=run();
    await upload(actor.node);
    expect(r.texture.initSource).not.toHaveBeenCalled();
    document.hidden=false;
    vi.stubGlobal('scheduler',{yield:vi.fn(async()=>{if(r.texture.initSource.mock.calls.length)abort.abort();})});
    const large={texture:{source:new BufferImageSource({resource:new Uint8Array(8*1024*1024),width:2048,height:1024})}};
    await upload({children:[actor.node,large]});
    expect(scheduler.yield).toHaveBeenCalledTimes(2);
    expect(r.texture.initSource).toHaveBeenCalledExactlyOnceWith(large.texture.source);
    expect(r.buffer.getGPUBuffer).not.toHaveBeenCalled();
    large.texture.source.destroy();
  }finally{actor.destroy();}
});

it('prepares the flat backdrop without accessing the removed Pixi 2D material alias',async()=>{
  const material=vi.fn(),source=new BufferImageSource({resource:new Uint8Array(4),width:1,height:1});
  const r={gpu:{device:{}},texture:{initSource:vi.fn()},buffer:{getGPUBuffer:vi.fn()}};
  const flat=Object.defineProperty({texture:{source}},'material',{get:material});
  await maxUpload(r,new AbortController().signal,()=>true,{lens:true})(flat);
  expect(r.texture.initSource).toHaveBeenCalledExactlyOnceWith(source);
  expect(material).not.toHaveBeenCalled();
  source.destroy();
});

it('times real material and image uploads on the active meter clock only, including after a yield',async()=>{
  let now=100;
  vi.spyOn(performance,'now').mockImplementation(()=>now);
  const meter=frameMeter(),r=renderer(1684),actor=rig();
  const getTextureMark=()=>meter.activeTextureMark;
  const upload=maxUpload(r,new AbortController().signal,()=>true,{lens:true,getTextureMark});
  const init=r.texture.initSource.bind(r.texture);
  vi.spyOn(r.texture,'initSource').mockImplementation(source=>{now+=3;return init(source);});
  try{
    expect(getTextureMark()).toBeUndefined();
    const pending=upload(actor.node);
    meter.start();
    await pending;
    const first=meter.stop();
    expect(first.textures).toEqual(expect.arrayContaining([
      expect.objectContaining({kind:'material',lens:true,warm:true,ms:3}),
      expect.objectContaining({kind:'buffer',lens:true,warm:true,ms:3})
    ]));
    expect(getTextureMark()).toBeUndefined();
    meter.start();
    await upload(actor.node);
    expect(meter.stop().textures).toBeUndefined();
  }finally{actor.destroy();r.destroy();}
});

it('uses only the current room lease for asynchronous texture diagnostics',async()=>{
  const open=vi.fn(async()=>({canvas:{remove(){}},empty(){},destroy(){}}));
  const stage=roomStage(open);
  const acquire=mark=>stage.acquire({backend:'webgpu',profile:{},signal:new AbortController().signal,getTextureMark:()=>mark});
  try{
    const first=await acquire('a');
    const {getTextureMark}=open.mock.calls[0][0];
    expect(getTextureMark()).toBe('a');
    const second=await acquire('b');
    first.destroy();
    expect(open).toHaveBeenCalledOnce();
    expect(getTextureMark()).toBe('b');
    second.destroy();
    expect(getTextureMark()).toBeUndefined();
  }finally{stage.dispose();}
});

it('warms only the public backdrop theme and permitted subject on a detached camera',async()=>{
  const stage={canvas:{setAttribute(){},remove(){}},warmModel:vi.fn(),warmBackdrop:vi.fn(),destroy:vi.fn(),draw:vi.fn()};
  const camera=secondCamera(async()=>stage);
  const section={dataset:{view:'camera',battleId:'1'},querySelector:()=>({clientWidth:320,clientHeight:240})};
  const state={cameraTheme:'village',root:{querySelector:()=>section},fight:{id:1,active_actor_id:'a'},
    focus:'b',cameraVisible:p=>p.id==='a'};
  try{
    camera.warm(state,[{id:'a',model:'evalin'},{id:'b',model:'lyra'}]);
    await Promise.resolve();
    expect(stage.warmBackdrop).toHaveBeenCalledExactlyOnceWith('village');
    expect(stage.warmModel).toHaveBeenCalledExactlyOnceWith('evalin');
    expect(stage.draw).not.toHaveBeenCalled();
  }finally{camera.stop();}
});
