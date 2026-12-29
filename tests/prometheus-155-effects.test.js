import {afterEach,expect,it,vi} from 'vitest';
import {Container3D} from '@pixi/3d';
import {BloomEffect,FxaaEffect,SsaoEffect} from '@pixi/3d/extras';
import {film} from '../features/map/prometheus/pixi-effects.js';
import {HdrGuard} from '../features/map/prometheus/hdr-guard.js';
import {OrthoOcclusion} from '../features/map/prometheus/ortho-occlusion.js';
import {boardProfile,presets} from '../features/map/prometheus/quality.js';

afterEach(()=>vi.unstubAllGlobals());

function effects(profile,diagnostic){
  const view={root:new Container3D(),passes:[]};
  const update=film(view,profile,diagnostic);
  return {
    frame(cam){
      update(0,[],{cam,w:1014,h:1014,r:1,cx:0,cy:0});
      return view.passes.filter(p=>p.enabled);
    },
    destroy(){view.root.destroy({children:true,geometry:true,material:true});}
  };
}

// Count the fullscreen writes that Pixi schedules before bloom, including
// their actual colour and depth dependencies. No graphics device required.
function writes(effects){
  const targets=[];
  const graph={sceneDepth:'depth',addPass(pass){
    const reads=[];
    try{
      pass.setup({sample:input=>reads.push(input),writeColor:()=>targets.push(reads)});
    }finally{pass.destroy();}
  }};
  for(const effect of effects){
    if(effect instanceof BloomEffect)break;
    effect.build(graph,{renderer:{renderPipes:{}},input:'color',output:'next'});
  }
  return targets;
}

it.each(['real3d','max3d'])('removes one full HDR target in mobile %s and restores the guard on camera changes',mode=>{
  vi.stubGlobal('matchMedia',q=>({matches:q==='(pointer: coarse)'}));
  const profile=boardProfile(mode);
  const current=effects(profile),baseline=effects({...profile,mobileBoard155:false});
  const map={ortho:true},perspective={ortho:false};
  try{
    const before=baseline.frame(map),after=current.frame(map);
    expect(writes(before)).toEqual([['color','depth'],['color']]);
    expect(writes(after)).toEqual([['color','depth']]);
    expect(after.map(p=>p.constructor)).toEqual([OrthoOcclusion,BloomEffect,FxaaEffect]);
    for(const lang of ['gl','gpu']){
      const shader=after[0].fragment[lang];
      expect(shader).toContain(lang==='gl'?'texelFetch(uTexture,p,0)':'textureLoad(uTexture,p,0)');
      expect(shader).toContain('finiteHDR(shaded)');
      expect(shader).not.toContain('sampleColor(');
      expect(shader.match(/horizon\(uv,/g)).toHaveLength(6);
    }
    expect(current.frame(perspective).map(p=>p.constructor)).toEqual([SsaoEffect,HdrGuard,BloomEffect,FxaaEffect]);
    expect(current.frame().at(0)).toBe(after[0]);
    expect(current.frame(map)).toEqual(after);
  }finally{current.destroy();baseline.destroy();}
});

it('leaves unguarded maps, camera 2 and the isolated no-effects diagnostic unchanged',()=>{
  const desktop=effects({...boardProfile('max3d'),hdrGuard:false});
  const lens=effects({...presets.max3d.pixi,camera2:true,hdrGuard:true});
  const probe=effects({...boardProfile('max3d'),hdrGuard:true},'noEffects');
  try{
    const map={ortho:true};
    expect(desktop.frame(map)[0].fragment.gpu).not.toContain('finiteHDR');
    expect(lens.frame({ortho:false}).map(p=>p.constructor)).toEqual([SsaoEffect,HdrGuard,BloomEffect,FxaaEffect]);
    expect(probe.frame(map).map(p=>p.constructor)).toEqual([HdrGuard]);
  }finally{desktop.destroy();lens.destroy();probe.destroy();}
});
