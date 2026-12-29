import {afterEach,expect,it,vi} from 'vitest';
import {Container3D} from '@pixi/3d';
import {boardProfile,presets} from '../features/map/prometheus/quality.js';
import {film} from '../features/map/prometheus/pixi-effects.js';
import {framing} from '../features/map/prometheus/pixi-camera.js';

afterEach(()=>vi.unstubAllGlobals());
const max={...presets.max3d.pixi,camera2:true};
const map={clientWidth:320,clientHeight:240,viewBox:{baseVal:{x:0,y:0,width:320,height:240}}};
function scene(profile){
  const view={root:new Container3D()};
  const draw=film(view,{...profile,hdrGuard:false});
  const sun=view.root.children[0],plane=view.root.children[4];
  const refresh=vi.spyOn(sun,'refreshShadows');
  const actors=['astrid','guard'].map((model,i)=>({model,id:model,shown:true,r:1,x:i*2,y:0,
    angle:0,kit:'right-dual',life:{time:0}}));
  const rect=framing(map,actors,profile,'duel','astrid','guard',0,{dpr:1,scale:1});
  Object.assign(rect,{principals:2,localLights:[],emitters:[],timeOfDay:'morning'});
  function tick(time,items=actors){
    const sample={};
    draw(time,items,rect,sample);
    return sample;
  }
  return {view,sun,plane,rect,actors,tick,refresh,close:()=>view.root.destroy({children:true,geometry:true,material:true})};
}

it('keeps a genuinely static room layer beyond the idle budget, refreshing every transition',()=>{
  const {rect,refresh,plane,tick,close}=scene(boardProfile('max3d'));
  delete rect.principals;
  rect.cam.near=false;
  rect.room={};
  rect.roomBounds={left:0,top:0,right:5,bottom:3,high:2};
  expect(tick(0,[])).toMatchObject({sunFitReuse:false,sunReuse:false});
  expect(tick(200,[])).toMatchObject({sunFitReuse:true,sunReuse:true});
  expect(refresh).toHaveBeenCalledOnce();
  rect.roomBounds.right++;
  expect(tick(201,[])).toMatchObject({sunFitReuse:false,sunReuse:false});
  expect(plane.scale.x).toBe(6);
  rect.timeOfDay='evening';
  expect(tick(202,[])).toMatchObject({sunFitReuse:true,sunReuse:false});
  rect.room.village={floor:true};
  expect(tick(203,[]).sunReuse).toBe(false);
  expect(plane.visible).toBe(false);
  expect(tick(500,[]).sunReuse).toBe(false);
  rect.gaiaTime=1;
  expect(tick(501,[]).sunReuse).toBe(false);
  expect(tick(900,[]).sunReuse).toBe(true);
  rect.gaiaTime=2;
  expect(tick(901,[]).sunReuse).toBe(false);
  rect.room={};
  expect(tick(902,[]).sunReuse).toBe(false);
  expect(plane.visible).toBe(true);
  expect(tick(0,[]).sunReuse).toBe(false);
  close();
});

it('retains the fit during movement without freezing a gesture or the final pose',()=>{
  const {rect,actors,refresh,tick,close}=scene(boardProfile('real3d'));
  delete rect.principals;
  rect.cam.near=false;
  tick(0);
  actors[0].life.time=.016;
  expect(tick(16)).toMatchObject({sunFitReuse:true,sunReuse:true});
  actors[0].target=true;
  for(const time of [17,20])expect(tick(time)).toMatchObject({sunFitReuse:true,sunReuse:false});
  actors[0].target=false;
  expect(tick(21).sunReuse).toBe(false);
  actors[0].terrainY=.05;
  expect(tick(22)).toMatchObject({sunFitReuse:false,sunReuse:false});
  rect.cam.F+=1;
  expect(tick(23)).toMatchObject({sunFitReuse:false,sunReuse:false});
  expect(refresh).toHaveBeenCalledTimes(6);
  close();
});

it('reuses a stopped principal clock, never a living K2 close-up or a moving coin',()=>{
  const {sun,rect,actors,tick,close}=scene(max);
  tick(0);
  expect(tick(100)).toMatchObject({sunFitReuse:true,sunReuse:true});
  expect(sun.shadow.update).toBe('manual');
  actors[1].life.time=.04;
  expect(tick(101).sunReuse).toBe(false);
  expect(sun.shadow.update).toBe(1);
  actors[1].kit='right-weapon';
  expect(tick(102).sunReuse).toBe(false);
  rect.coin={};
  expect(tick(103).sunReuse).toBe(false);
  expect(tick(105).sunReuse).toBe(false);
  close();
});

function hold(tick,start){
  for(let i=0;i<32;i++)tick(start+i*65);
  return tick(start+2080);
}

it('keeps the original filter and depth atlas through rapid cuts, pauses and clock resets',()=>{
  const {view,rect,tick,close}=scene(max);
  rect.cam.F*=.25;
  const filter=vi.fn();
  const original=view.shadowFilter;
  Object.defineProperty(view,'shadowFilter',{get:()=>original,set:filter});
  for(let i=0;i<540;i++){
    rect.cam.face=i%90===89;
    expect(tick(i*1000/60).sunSize).toBe(4096);
  }
  rect.cam.face=false;
  for(const time of [0,800,4000,0])expect(tick(time).sunSize).toBe(4096);
  expect(hold(tick,20).sunSize).toBe(2048);
  rect.cam.face=true;
  expect(tick(2120).sunSize).toBe(4096);
  expect(filter).not.toHaveBeenCalled();
  close();
});

it('limits the K2 atlas only for subpixel projected kernels with a protected path and hysteresis',()=>{
  const {view,rect,actors,tick,close}=scene(max);
  const a=tick(0);
  expect(a.sunSize).toBe(4096);
  const unit=rect.cam.F/a.sunTexelPx/2;
  rect.cam.F=unit*.7;
  expect(hold(tick,100).sunSize).toBe(2048);
  expect(view.shadowFilter).toBe('pcf-high');
  rect.cam.F=unit*.91;
  expect(tick(2200).sunSize).toBe(2048);
  rect.cam.F=unit*1.01;
  expect(tick(2210).sunSize).toBe(4096);
  rect.cam.F=unit*.91;
  expect(hold(tick,2300).sunSize).toBe(4096);
  rect.cam.F=unit*.7;
  for(const [obj,key,value] of [[rect.cam,'face',true],[rect,'wound',true],[rect,'blade',{}],
    [rect,'backdrop',{inspect:true}],[actors[0],'hitZone','head'],[actors[1],'shown',false],
    [rect,'roomBounds',{left:-10,top:-10,right:10,bottom:10,high:4}]]){
    const old=obj[key];
    expect(hold(tick,0).sunSize).toBe(2048);
    obj[key]=value;
    expect(tick(2100)).toMatchObject({sunSize:4096,sunReuse:false});
    expect(view.shadowQuality).toBe('ultra');
    expect(view.shadowFilter).toBe('pcf-high');
    obj[key]=old;
  }
  close();
});

it('respects native density, the K2 Realism baseline and the frozen 158 reference',()=>{
  const {rect,tick,close}=scene({...presets.real3d.pixi,camera2:true});
  rect.w*=2;rect.h*=2;
  vi.stubGlobal('devicePixelRatio',1);
  const unit=rect.cam.F/tick(0).sunTexelPx/2;
  rect.cam.F=unit*.7;
  expect(tick(10).sunSize).toBe(2048);
  expect(hold(tick,30).sunSize).toBe(1024);
  vi.stubGlobal('devicePixelRatio',2);
  expect(tick(2200).sunSize).toBe(2048);
  close();
  const reference=scene({...max,reference159:true});
  for(const time of [0,100]){
    expect(reference.tick(time)).toMatchObject({sunFitReuse:false,sunReuse:false,sunSize:4096});
    expect(reference.sun.shadow.update).toBe(1);
    expect(reference.view.shadowFilter).toBe('pcf-high');
  }
  reference.close();
});
