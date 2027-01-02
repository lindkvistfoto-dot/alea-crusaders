import {expect,it,vi} from 'vitest';
import {createScene} from '../features/map/prometheus/pixi-scene.js';
import {boardProfile,presets} from '../features/map/prometheus/quality.js';

// Exercise createScene.draw and the real MAX profiles without a hardware
// adapter. Observe which dimensions reach the renderer and each pass.
const {sky,effects,light}=vi.hoisted(()=>({sky:vi.fn(),effects:vi.fn(),light:vi.fn()}));
vi.mock('../features/map/prometheus/second-stage.js',()=>({
  secondStage:()=>Object.assign(sky,{prepare:()=>true,status:()=>'ready'})
}));
vi.mock('../features/map/prometheus/pixi-effects.js',()=>({film:()=>light,stageEffects:()=>effects}));
vi.mock('pixi.js',async original=>{
  const pixi=await original();
  return {...pixi,Application:class {
    canvas={width:16,height:16,style:{},getContext(){}};
    async init({gpu}){
      this.renderer={gpu,limits:{},type:pixi.RendererType.WEBGPU,
        resize:(width,height)=>Object.assign(this.canvas,{width,height})};
    }
    render(){}
    destroy(){}
  }};
});

it.each([[false,[2560,2560]],[true,[1412,1056]],[true,[706,528]],[true,null],[false,null]])(
  'keeps shadow sizing fixed while scaling the screen passes (lens=%s, raster=%j)',async(lens,raster)=>{
    const controller=new AbortController();
    const borrowedGPU={device:{features:new Set(['indirect-first-instance']),
      limits:{maxTextureDimension2D:8192},queue:{async onSubmittedWorkDone(){}}}};
    const profile=lens?{...presets.max3d.pixi,camera2:true}:boardProfile('max3d');
    const renderer=await createScene({profile,backend:'webgpu',signal:controller.signal,borrowedGPU,
      diagnostic:'noInlays',trial:{beforeRender(){}}});
    try{
      const rect=Object.freeze({w:lens?883:1014,h:lens?660:1014,r:1,width:10});
      // Original close-up and 174 B square-only experiment are controls.
      const sample=raster?{raster}:lens?{}:{rasterEdge:1888};
      renderer.draw([],rect,sample);
      expect([renderer.canvas.width,renderer.canvas.height]).toEqual(raster??(lens?[883,660]:[1888,1888]));
      expect(light.mock.lastCall[2]).toBe(rect);
      const screen=effects.mock.lastCall[1];
      expect([screen.w,screen.h]).toEqual(raster??[rect.w,rect.h]);
      if(lens)expect(sky.mock.lastCall[0]).toBe(screen);
    }finally{controller.abort();renderer.destroy();}
  });
