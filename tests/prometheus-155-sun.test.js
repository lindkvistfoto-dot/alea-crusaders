import {afterEach,expect,it,vi} from 'vitest';
import {Container3D} from '@pixi/3d';
import {boardProfile,presets} from '../features/map/prometheus/quality.js';
import {film} from '../features/map/prometheus/pixi-effects.js';

afterEach(()=>vi.unstubAllGlobals());

function setup(profile,coarse=true){
  vi.stubGlobal('matchMedia',query=>({matches:coarse&&query==='(pointer: coarse)'}));
  const view={root:new Container3D()};
  const update=film(view,{...profile,hdrGuard:false});
  const sun=view.root.children[0];
  const refresh=vi.spyOn(sun,'refreshShadows');
  const actor={id:'a',model:'astrid',shown:true,x:0,y:0,angle:0};
  const tick=(now,options={})=>{
    const sample={};
    update(now,[actor],{cx:0,cy:0,r:25,w:1014,h:1014,timeOfDay:'morning',...options},sample);
    return sample;
  };
  return {view,refresh,actor,tick};
}

it.each(['real3d','max3d'])('pairs mobile %s shadow size and filter across resizes and close-ups',mode=>{
  const {view,tick,refresh}=setup(boardProfile(mode));
  const check=(options,size,quality,filter)=>{
    refresh.mockClear();
    expect(tick(0,options)).toMatchObject({sunSize:size,sunReuse:false});
    expect(view.shadowQuality).toBe(quality);
    expect(view.shadowFilter).toBe(filter);
    expect(refresh).toHaveBeenCalledOnce();
  };
  check({},1024,'medium','pcf');
  check({h:1152},1024,'medium','pcf');
  check({h:1153},2048,'high','pcf-high');
  check({w:1081},2048,'high','pcf-high');
  check({w:1080},1024,'medium','pcf');
  for(const options of [{cam:{near:true}},{cam:{face:true}},{principals:1,emitters:[],localLights:[]},{w:1888}]){
    check(options,4096,'ultra','pcf-high');
    check({},1024,'medium','pcf');
  }
  view.root.destroy({children:true});
});

it('keeps quiet shadow age and redraws moving figures on every submission',()=>{
  const {view,tick,actor,refresh}=setup(boardProfile('max3d'));
  expect(tick(0).sunReuse).toBe(false);
  expect(tick(16).sunReuse).toBe(true);
  expect(tick(32).sunReuse).toBe(false);
  actor.moving=true;
  expect(tick(33).sunReuse).toBe(false);
  expect(tick(34).sunReuse).toBe(false);
  expect(refresh).toHaveBeenCalledTimes(4);
  view.root.destroy({children:true});
});

it('retains the reference filter and size for desktop, control, Film and either second lens',()=>{
  for(const [profile,coarse,quality] of [
    [boardProfile('max3d'),false,'high'],
    [{...boardProfile('max3d'),mobileBoard155:false},true,'high'],
    [presets.film3d.pixi,true,'ultra'],
    [{...presets.real3d.pixi,camera2:true},true,'high'],
    [{...presets.max3d.pixi,camera2:true},true,'ultra']
  ]){
    const {view,tick}=setup(profile,coarse);
    tick(0);
    expect(view.shadowQuality).toBe(quality);
    expect(view.shadowFilter).toBe('pcf-high');
    view.root.destroy({children:true});
  }
});
