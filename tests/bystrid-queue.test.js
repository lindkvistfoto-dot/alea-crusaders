import {afterEach,expect,it,vi} from 'vitest';
import {Application,RendererType} from 'pixi.js';
import {createScene} from '../features/map/prometheus/pixi-scene.js';
import {presets} from '../features/map/prometheus/quality.js';

vi.mock('../features/map/prometheus/pixi-effects.js',()=>({film:()=>{},stageEffects:()=>{}}));
vi.mock('../features/map/prometheus/second-stage.js',()=>({secondStage:()=>{}}));
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});

function setup(){
  const features=new Set(['timestamp-query','indirect-first-instance']);
  const devices=[];
  const requestDevice=vi.fn(async()=>{
    const device={features,limits:{maxTextureDimension2D:8192},addEventListener:vi.fn(),
      lost:new Promise(()=>{}),destroy:vi.fn()};
    devices.push(device);
    return device;
  });
  const adapter={features,limits:{},requestDevice};
  vi.stubGlobal('navigator',{gpu:{requestAdapter:async()=>adapter}});
  vi.spyOn(Application.prototype,'init').mockImplementation(async function({gpu}){
    this.renderer={gpu,type:RendererType.WEBGPU,limits:{},canvas:{style:{}}};
  });
  vi.spyOn(Application.prototype,'destroy').mockImplementation(function(){
    this.stage.destroy({children:true});
  });
  const setup=profile=>({backend:'webgpu',profile,lost:vi.fn(),signal:new AbortController().signal});
  return {devices,board:setup(presets.max3d.pixi),lens:setup({...presets.real3d.pixi,camera2:true})};
}

it('keeps one owner for the paired WebGPU trial even after lens changes',async()=>{
  const {devices,board,lens}=setup();
  const scene=await createScene({...board,pairGPU:true});
  for(let i=0;i<2;i++){
    const camera=await scene.openCamera(lens);
    expect(camera.canvas).not.toBe(scene.canvas);
    expect(camera.paired).toBe(true);
    camera.destroy();
  }
  expect(devices).toHaveLength(1);
  expect(devices[0].addEventListener).toHaveBeenCalledOnce();
  expect(devices[0].destroy).not.toHaveBeenCalled();
  scene.destroy();scene.destroy();
  expect(devices[0].destroy).toHaveBeenCalledOnce();
  expect(()=>scene.openCamera(lens)).toThrow('Board closed');
});

it('keeps independent lifetimes when the queue is separate',async()=>{
  const {devices,board,lens}=setup();
  const scene=await createScene(board);
  const camera=await scene.openCamera(lens);
  expect(camera.paired).toBe(false);
  expect(devices).toHaveLength(2);
  camera.destroy();
  expect(devices[0].destroy).not.toHaveBeenCalled();
  expect(devices[1].destroy).toHaveBeenCalledOnce();
  scene.destroy();
  expect(devices[0].destroy).toHaveBeenCalledOnce();
});

it('shares the desktop queue only with the Realism lens and keeps MAX independent',async()=>{
  const {devices,board,lens}=setup();
  const scene=await createScene({...board,pairGPU:'realism'});
  const close=await scene.openCamera(lens);
  expect(close.paired).toBe(true);
  close.destroy();
  const max=await scene.openCamera({...lens,profile:{...board.profile,camera2:true}});
  expect(max.paired).toBe(false);
  max.destroy();
  expect(devices).toHaveLength(2);
  expect(devices[0].destroy).not.toHaveBeenCalled();
  expect(devices[1].destroy).toHaveBeenCalledOnce();
  scene.destroy();
  expect(devices[0].destroy).toHaveBeenCalledOnce();
});
