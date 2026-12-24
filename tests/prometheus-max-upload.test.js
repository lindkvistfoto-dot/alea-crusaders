import {afterEach,expect,it,vi} from 'vitest';
import {Geometry3D} from '@pixi/3d';
import {maxUpload} from '../features/map/prometheus/pixi-timing.js';

afterEach(()=>vi.unstubAllGlobals());
const device=()=>({gpu:{device:{}},buffer:{getGPUBuffer:vi.fn()}});
const mesh=(...buffers)=>({geometry:{dynamic:true,buffers}});
const part=size=>({data:{byteLength:size*1024*1024}});

it('warms each original dynamic vertex or index buffer only once through Pixi',async()=>{
  const renderer=device(),signal=new AbortController().signal;
  const geometry=new Geometry3D({positions:new Float32Array([0,0,0,0,1,0,1,0,0]),
    indices:new Uint16Array([0,1,2]),dynamic:true});
  try{
    const warm=maxUpload(renderer,signal,()=>true);
    await warm({children:[{geometry},{geometry:{dynamic:false,buffers:[part(3)]}}]});
    await warm(mesh(geometry.indexBuffer));
    const calls=renderer.buffer.getGPUBuffer.mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0][0]).toBe(geometry.attributes.aPosition.buffer);
    expect(calls[1][0]).toBe(geometry.indexBuffer);
  }finally{geometry.destroy(true);}
});

it('yields between large buffers and rechecks ownership, cancellation and tab visibility',async()=>{
  for(const stop of ['owner','abort','hidden','destroy','none']){
    const renderer=device(),controller=new AbortController(),first=part(6),last=part(4);
    let active=true;
    vi.stubGlobal('document',{hidden:false});
    const pause=vi.fn(async()=>{
      if(stop==='owner')active=false;
      if(stop==='abort')controller.abort();
      if(stop==='hidden')document.hidden=true;
      if(stop==='destroy')last.destroyed=true;
    });
    vi.stubGlobal('scheduler',{yield:pause});
    await maxUpload(renderer,controller.signal,()=>active)(mesh(first,last));
    expect(pause).toHaveBeenCalledOnce();
    expect(renderer.buffer.getGPUBuffer).toHaveBeenCalledTimes(stop==='none'?2:1);
    expect(renderer.buffer.getGPUBuffer.mock.calls[0][0]).toBe(first);
  }
});

it('leaves GL, mobile and unavailable buffer support alone and never loops on errors',async()=>{
  const renderer=device(),signal=new AbortController().signal;
  expect(maxUpload({gl:{}},signal,()=>true)).toBeUndefined();
  expect(maxUpload({gpu:{device:{}}},signal,()=>true)).toBeUndefined();
  const warm=maxUpload(renderer,signal,()=>true);
  renderer.buffer.getGPUBuffer.mockImplementation(()=>{throw Error('lost device');});
  await warm(mesh(part(1),part(1)));
  await warm(mesh(part(1)));
  expect(renderer.buffer.getGPUBuffer).toHaveBeenCalledOnce();
  vi.stubGlobal('matchMedia',()=>({matches:true}));
  expect(maxUpload(renderer,signal,()=>true)).toBeUndefined();
});
