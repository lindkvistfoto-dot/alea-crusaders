import {expect,it} from 'vitest';
import {Camera3D,Container3D,getCameraData} from '@pixi/3d';
import {SsaoEffect} from '@pixi/3d/extras';
import {framing} from '../features/map/prometheus/pixi-camera.js';
import {film} from '../features/map/prometheus/pixi-effects.js';
import {OrthoOcclusion} from '../features/map/prometheus/ortho-occlusion.js';
import {presets} from '../features/map/prometheus/quality.js';

const map={clientWidth:960,clientHeight:640,viewBox:{baseVal:{x:0,y:0,width:96,height:64}}};
const lyra={model:'lyra',id:'lyra',x:48,y:32,r:20,shown:true};

it.each(['real3d','film3d','max3d'])('selects one occlusion pass by projection, independent of orbit or zoom (%s)',mode=>{
  const view={root:new Container3D()},profile=presets[mode].pixi,paint=film(view,profile);
  const ortho=view.passes.find(pass=>pass instanceof OrthoOcclusion);
  const perspective=view.passes.find(pass=>pass instanceof SsaoEffect);
  try{
    for(const [lens,pitch] of [['map',80],['map',21],['fight',21],['portrait'],['duel'],['map',43]]){
      const rect=framing(map,[lyra],profile,lens,lyra.id,null,.83,{pitch,scale:2});
      paint(1,[lyra],rect);
      expect(ortho.enabled).toBe(lens==='map');
      expect(perspective.enabled).toBe(lens!=='map');
    }
    // The unframed board and 136C use createScene's implicit overhead camera.
    paint(2,[lyra],{cx:48,cy:32,r:20});
    expect(ortho.enabled).toBe(true);
    expect(perspective.enabled).toBe(false);
    expect(view.passes.filter(p=>p instanceof OrthoOcclusion)).toEqual([ortho]);
  }finally{view.root.destroy({children:true,geometry:true,material:true});}
});

it('keeps Camera 2 and the lightweight tiers on their original passes',()=>{
  for(const profile of [presets.base3d.pixi,presets.high3d.pixi,{...presets.max3d.pixi,camera2:true}]){
    const view={root:new Container3D(),passes:[]};
    try{
      const paint=film(view,profile);
      paint(1,[lyra],framing(map,[lyra],profile,'portrait',lyra.id));
      expect(view.passes.some(p=>p instanceof OrthoOcclusion)).toBe(false);
      expect(view.passes.some(p=>p instanceof SsaoEffect&&p.enabled)).toBe(!!profile.camera2);
    }finally{view.root.destroy({children:true,geometry:true,material:true});}
  }
});

it('uses linear depth and constant pixel size on WebGL and WebGPU at every orthographic zoom',()=>{
  const camera=new Camera3D(),data=getCameraData(camera);
  try{
    for(const gpu of [false,true])for(const size of [1.2,20,75]){
      camera.useOrthographic(size,.02,Math.max(45,6*size));
      camera.computeProjection(1.5,camera.projection);
      data.syncFromCamera(camera,false,gpu);
      const m=data.projection.elements;
      const depth=z=>(m[14]-z*m[10])*(gpu?1:.5)+(gpu?0:.5);
      expect((depth(10.04)-depth(10))*(data.nearFar.y-data.nearFar.x)).toBeCloseTo(.04,6);
      expect(2/960/Math.abs(m[0])).toBeCloseTo(2*size/960,6);
      expect(2/640/Math.abs(m[5])).toBeCloseTo(2*size/960,6);
    }
  }finally{camera.destroy();}
});
