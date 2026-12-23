import {afterEach,expect,it,vi} from 'vitest';
import {presets,validMode} from '../features/map/prometheus/quality.js';
import {outputSize} from '../features/map/prometheus/scene-output.js';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {showReport} from '../features/map/prometheus/measurement-ui.js';
import {roomStage} from '../features/map/prometheus/room-stage.js';

afterEach(()=>vi.unstubAllGlobals());

it('selects the MAX actor only on explicit request and rebuilds the scene for a different model',async()=>{
  expect(validMode('max3d')).toBe('max3d');
  expect(validMode('bogus')).not.toBe('max3d');
  expect(presets.max3d.pixi).toMatchObject({astridMax:true,shadows:'ultra'});
  for(const [key,p] of Object.entries(presets))if(key!=='max3d')expect(p.pixi?.astridMax).toBeFalsy();
  const open=vi.fn(()=>({canvas:{remove(){}},empty(){},destroy(){}}));
  const stage=roomStage(open);
  const acquire=mode=>stage.acquire({profile:presets[mode].pixi,backend:'webgpu',signal:new AbortController().signal});
  try{
    const film=await acquire('film3d');
    film.destroy();
    (await acquire('max3d')).destroy();
    (await acquire('max3d')).destroy();
    expect(open.mock.calls.map(([o])=>o.profile)).toEqual([presets.film3d.pixi,presets.max3d.pixi]);
  }finally{stage.dispose();}
});

it('keeps native or better pixels in MAX until hitting the actual device dimension',()=>{
  const size=options=>outputSize(2160,1080,presets.max3d.pixi,options);
  expect(size({dpr:1})).toEqual({w:5400,h:2700,constrained:false});
  expect(size({dpr:3})).toEqual({w:6480,h:3240,constrained:false});
  expect(size({dpr:1,scale:6.25,limit:16384})).toEqual({w:13500,h:6750,constrained:false});
  expect(size({dpr:2,scale:6.25,limit:16384})).toEqual({w:16384,h:8192,constrained:true});
  expect(size({dpr:1.5,scale:1})).toEqual({w:3240,h:1620,constrained:false});
  expect(outputSize(2160,1080,presets.film3d.pixi,{dpr:1}).w).toBe(3840);
});

it.each(['idle','duel','stress'])('reports the measured frame rate without asserting Labb 05 equivalence in %s',phase=>{
  let text='';
  const el=()=>({style:{},append(){},insertRow:el,set textContent(value){text+=value+'\n';}});
  vi.stubGlobal('document',{createElement:el});
  const m=frameMeter();
  m.start();
  for(let i=0;i<480;i++){
    const sample=m.sceneSample(phase,1,i*1000/120,60);
    Object.assign(sample,{camera:'fight',software:false,drawn:8,triangles:2e6});
    m.sceneFrame(sample,'WebGPU',3840,1945,8);
  }
  showReport(el(),m.stop(),{mode:'max3d'});
  expect(text).toContain('Astrid MAX');
  expect(text).toContain('fri bildtakt');
  expect(text).toContain('120,0 bilder/s');
  expect(text).not.toContain('Labb 05');
});
