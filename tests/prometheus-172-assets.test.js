import {afterEach,expect,it,vi} from 'vitest';
import {BufferImageSource,DOMAdapter,GpuTextureSystem,Texture} from 'pixi.js';
import {Container3D,Geometry3D,Material3D,Mesh3D} from '@pixi/3d';
import {boardInlays} from '../features/map/prometheus/board-inlays.js';
import {secondCoin,coinPrimer} from '../features/map/prometheus/second-coin.js';
import {textureTrace} from '../features/map/prometheus/texture-trace.js';
import {battleModels} from '../features/map/prometheus/pixi-scene.js';
import {maxUpload} from '../features/map/prometheus/pixi-timing.js';
import * as allies from '../features/map/prometheus/pixi-allies.js';

afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();vi.useRealTimers();});

const art=()=>({naturalWidth:1254,naturalHeight:1254,complete:true});
const shot={r:1,cx:0,cy:0,cam:{tx:0,tz:1}};
const face=node=>node.children.at(-1).material.textures.baseColor;
const device=()=>({uid:172,gpu:{device:{}},texture:{initSource:vi.fn()},buffer:{getGPUBuffer:vi.fn()}});

it('shares the full artwork only inside one renderer, keeps independent poses and releases replaced stamps',()=>{
  const root=new Container3D(),other=new Container3D();
  const a=secondCoin({root}),b=secondCoin({root:other});
  const image=art(),pose={height:0,angle:0,alpha:1};
  const update=(pool,i,src=image)=>pool.update({...shot,coin:{image:src,x:i,y:0,pose}},i);
  try{
    update(a,0);update(a,1);update(a,2);update(b,0);
    const [first,second,third]=root.children,texture=face(first),source=texture.source;
    expect(face(second)).toBe(texture);
    expect(face(third)).toBe(texture);
    expect([first,second,third].map(n=>n.position.x)).toEqual([0,1,2]);
    expect(source).toMatchObject({pixelWidth:1254,pixelHeight:1254,autoGenerateMipmaps:true,mipmapFilter:'linear'});
    const separate=face(other.children[0]).source;
    expect(separate).not.toBe(source);
    expect(separate.resource).toBe(image);
    a.trim(1);
    expect(first.visible).toBe(true);
    expect(second.visible).toBe(false);
    update(a,1);
    expect(root.children[1]).toBe(second);
    expect(second.visible).toBe(true);
    const release=vi.spyOn(source,'destroy');
    update(a,0,art());
    expect(root.children).toHaveLength(1);
    expect(release).toHaveBeenCalledOnce();
    expect(source.resource).toBeNull();
    expect(separate.destroyed).toBe(false);
    expect(third.destroyed).toBe(true);
  }finally{a.destroy();b.destroy();root.destroy();other.destroy();}
});

it('survives Pixi converting an image resource to canvas and uploads all eleven mip levels once',()=>{
  vi.stubGlobal('GPUTextureUsage',{TEXTURE_BINDING:4,COPY_DST:2,COPY_SRC:1,RENDER_ATTACHMENT:16});
  vi.stubGlobal('HTMLImageElement',class {});
  vi.spyOn(console,'warn').mockImplementation(()=>{});
  const image=Object.assign(new HTMLImageElement(),art(),{width:1254,height:1254});
  const canvas={width:1254,height:1254,getContext:()=>({drawImage:vi.fn()})};
  vi.spyOn(DOMAdapter.get(),'createCanvas').mockReturnValue(canvas);
  const destroy=vi.fn(),copy=vi.fn();
  const createTexture=vi.fn(({size})=>({...size,destroy}));
  const r={uid:1720,gpu:{device:{createTexture,queue:{copyExternalImageToTexture:copy}}},
    gc:{now:1,addResourceHash(){},addCollection(){}}};
  const gpu=new GpuTextureSystem(r);
  gpu.contextChange(r.gpu);
  // Only the GPU boundary is stubbed. Real Pixi handles allocation,
  // conversion, cache lookup, mip count and lifetime.
  const mip=vi.spyOn(gpu,'onUpdateMipmaps').mockImplementation(()=>{});
  const root=new Container3D(),pool=secondCoin({root});
  try{
    const original=pool.texture(image).source;
    gpu.initSource(original);
    expect(original.resource).toBe(canvas);
    for(let i=0;i<4;i++){
      pool.update({...shot,coin:{image,x:i,y:0,pose:{height:0,angle:0,alpha:1}}},i);
      expect(face(root.children[i]).source).toBe(original);
      gpu.getGpuSource(original);
    }
    expect(createTexture).toHaveBeenCalledOnce();
    expect(createTexture.mock.calls[0][0]).toMatchObject({mipLevelCount:11,size:{width:1254,height:1254}});
    expect(copy).toHaveBeenCalledOnce();
    expect(mip).toHaveBeenCalledOnce();
  }finally{pool.destroy();root.destroy();gpu.destroy();}
  expect(destroy).toHaveBeenCalledOnce();
});

it('counts and draws only authorised coins on the board after visibility changes',()=>{
  const ctx={translate(){},createRadialGradient:()=>({addColorStop(){}}),fillRect(){},
    getImageData:()=>({data:new Uint8ClampedArray(384*384*4)})};
  vi.stubGlobal('document',{createElement:()=>({getContext:()=>ctx})});
  const root=new Container3D(),inlays=boardInlays({root});
  const fallen=['a','b','c'].map((tokenId,i)=>({parentNode:{dataset:{tokenId}},
    dataset:{x:i,y:1},isConnected:true,querySelector:()=>true}));
  const board={image:art(),markers:new Set(),svg:{querySelectorAll:()=>fallen},visible:p=>p.id!=='b'};
  try{
    inlays.update({...shot,board},[]);
    expect(board.coinCount).toBe(2);
    expect(board.markers).toEqual(new Set([fallen[0],fallen[2]]));
    const nodes=root.children.filter(n=>n.children?.length);
    expect(nodes).toHaveLength(2);
    expect(face(nodes[0])).toBe(face(nodes[1]));
    board.visible=()=>false;
    board.markers.clear();
    inlays.update({...shot,board},[]);
    expect(board.coinCount).toBe(0);
    expect([...board.markers]).toHaveLength(0);
    expect(nodes.every(n=>!n.visible)).toBe(true);
  }finally{inlays.destroy();root.destroy();}
});

it('primes the original texture only in quiet time, traces it and cancels pending work',()=>{
  vi.useFakeTimers();
  const root=new Container3D(),pool=secondCoin({root}),image=art(),r=device();
  const signal=new AbortController(),trace=textureTrace(0);
  let t=1;
  const mark=Object.assign(()=>++t,{texture:trace.record});
  const warm=coinPrimer(pool,r,signal.signal,{lens:true,getTextureMark:()=>mark});
  try{
    warm.plan(image,false);
    warm.plan(image,true);
    vi.runAllTimers();
    expect(r.texture.initSource).not.toHaveBeenCalled();
    warm.plan(image,false);warm.plan(image,false);vi.runAllTimers();
    warm.plan(image,false);vi.runAllTimers();
    const source=pool.texture(image).source;
    expect(r.texture.initSource).toHaveBeenCalledExactlyOnceWith(source);
    expect(trace.read()).toMatchObject([{id:1,part:'coin',warm:true,lens:true,width:1254,height:1254}]);
    expect(root.children).toHaveLength(0);
    trace.record(source,11,15,true,false,false,false,5);
    expect(trace.read()[0]).toMatchObject({id:1,part:'coin',warm:false,pulse:5});
    warm.plan(art(),false);warm.cancel();vi.runAllTimers();
    warm.plan(art(),false);signal.abort();vi.runAllTimers();
    expect(r.texture.initSource).toHaveBeenCalledOnce();
  }finally{pool.destroy();root.destroy();}
});

function rig(){
  const texture=new Texture({source:new BufferImageSource({resource:new Uint8Array(64),width:4,height:4})});
  const geometry=new Geometry3D({dynamic:true,positions:new Float32Array([0,0,0,0,1,0,1,0,0]),indices:new Uint16Array([0,1,2])});
  const node=new Container3D(),material=new Material3D({baseColorTexture:texture});
  node.addChild(new Mesh3D({geometry,material}));
  return {node,texture,pose(){},destroy(){node.destroy({children:true,geometry:true,material:true});texture.destroy(true);}};
}

it.each([false,true])('defers detached Lyra during movement without delaying a cut (promoted=%s)',async promoted=>{
  const r=device(),root=new Container3D(),actor=rig(),lead=rig();
  const calls=vi.spyOn(allies,'createAlly').mockImplementation(async model=>model==='lyra'?actor:lead);
  const scene=battleModels({root},new AbortController().signal,{camera2:true,shadows:'high'},r);
  const p={id:'a',model:'evalin',x:0,y:0,angle:0,moving:true};
  const q={id:'b',model:'lyra',x:0,y:1,angle:0,moving:true};
  const rect={...shot,principals:1};
  try{
    scene.update([p],rect);
    scene.warm('lyra');
    await vi.waitFor(()=>expect(r.texture.initSource).toHaveBeenCalledWith(lead.texture.source));
    expect(r.texture.initSource).not.toHaveBeenCalledWith(actor.texture.source);
    const trace=textureTrace(0);
    trace.record(actor.texture.source,51,55,true,false,false,false,8);
    expect(trace.read()[0]).toMatchObject({part:'lyra',pulse:8});
    expect(calls).toHaveBeenCalledTimes(2);
    if(promoted){
      expect(scene.update([q],rect)[0]).toBe(q);
      expect(scene.figureActor('b')).toBe(actor);
      expect(actor.node.parent).toBe(root);
      expect(calls).toHaveBeenCalledTimes(2);
    }else{
      scene.update([{...p,moving:false}],rect);
      await vi.waitFor(()=>expect(r.texture.initSource).toHaveBeenCalledWith(actor.texture.source));
      expect(actor.node.parent).toBeNull();
    }
  }finally{scene.destroy();root.destroy();}
});

it('observes movement resuming between upload chunks without restarting completed resources',async()=>{
  const r=device(),signal=new AbortController().signal;
  const sources=[1,2].map(()=>new BufferImageSource({resource:new Uint8Array(8*1024*1024),width:2048,height:1024}));
  const root={children:sources.map(source=>({texture:{source}}))};
  const upload=maxUpload(r,signal,()=>true,{lens:true});
  let busy=false;
  vi.stubGlobal('scheduler',{yield:async()=>{if(r.texture.initSource.mock.calls.length)busy=true;}});
  try{
    await upload(root,()=>busy);
    expect(r.texture.initSource).toHaveBeenCalledExactlyOnceWith(sources[1]);
    await upload(root,()=>false);
    expect(r.texture.initSource.mock.calls.map(([s])=>s)).toEqual([sources[1],sources[0]]);
  }finally{for(const s of sources)s.destroy();}
});
