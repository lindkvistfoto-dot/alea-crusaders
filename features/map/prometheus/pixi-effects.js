import {BloomEffect,FxaaEffect,SsaoEffect,DepthOfFieldEffect} from '@pixi/3d/extras';
import {lighting} from './pixi-light.js';

// Same HDR passes and sampling grid as Bystrid 05. Do not rebuild passes
// per attack. Only the lens state changes when switching cameras.
export function film(view,profile){
  const full=profile.shadows==='ultra';
  const light=lighting(view,full?'film':profile.shadows?'real':'base');
  if(!profile.shadows)return light;
  const ao=new SsaoEffect({radius:.195,maxDistance:.19,intensity:.94,power:1.28,bias:.012,
    samples:full?32:12,resolution:full?1:.5,blurStep:1.3});
  const dof=full&&new DepthOfFieldEffect({focusDistance:7.8,focusRange:1.42,focusFalloff:2.6,maxBlur:9,quality:'high'});
  view.passes=[ao,...(dof?[dof]:[]),new BloomEffect({threshold:.87,intensity:.385,radius:.69,levels:5}),
    new FxaaEffect({edgeThreshold:.11,edgeSharpness:6})];
  return (now,items,rect)=>{
    const cam=rect.cam;
    ao.enabled=!!cam;
    if(dof){
      dof.enabled=!!cam?.near;
      if(dof.enabled){
        dof.focusDistance=cam.D;
        dof.focusRange=cam.face?.65:2.1;
        dof.maxBlur=Math.max(2,Math.min(17,rect.h*.012));
      }
    }
    light(now,items,rect);
  };
}
