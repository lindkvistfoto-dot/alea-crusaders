import {afterEach,expect,it,vi} from 'vitest';
import {Container,Texture} from 'pixi.js';
import {Container3D} from '@pixi/3d';
import {environment,filmGround,gradeMatrix} from '../features/map/prometheus/pixi-environment.js';
import {lighting,emission} from '../features/map/prometheus/pixi-light.js';
import {film,stageEffects} from '../features/map/prometheus/pixi-effects.js';
import {framing,project} from '../features/map/prometheus/pixi-camera.js';

const profile={shadows:'ultra'};
const actor={model:'guard',id:'a',x:320,y:240,r:40,angle:.6,shown:true};
const map={clientWidth:640,clientHeight:480,viewBox:{baseVal:{x:0,y:0,width:640,height:480}}};
const frame=(mode='map',yaw=0)=>framing(map,[actor],profile,mode,actor.id,null,yaw);
const fire={...actor,id:'f',model:'fire',angle:Math.PI*.5,scale:1.5,
  marker:{fire:{x:.08,y:1.2,z:.18,time:1.3,strength:1}}};
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});

it('matches campaign phase without tinting black or alpha and has a neutral default',()=>{
  const keys=['dawn','morning','afternoon','evening','night'];
  expect(new Set(keys.map(k=>environment(k).sun)).size).toBe(5);
  for(const key of keys){
    const a=gradeMatrix(key);
    expect([a[4],a[9],a[14],...a.slice(15)]).toEqual([0,0,0,0,0,0,1,0]);
  }
  expect(gradeMatrix(undefined)).toEqual([1,0,0,0,0,0,1,0,0,0,0,0,1,0,0,0,0,0,1,0]);
  expect(environment('toString')).toBe(environment(undefined));
});

it('releases the Film raster filter exactly and leaves Kartakademin alone',()=>{
  const element=()=>({append:vi.fn(),remove:vi.fn(),setAttribute(k,v){this[k]=v;},getAttribute(k){return this[k]??null;}});
  const image={...element(),ownerDocument:{createElementNS:element},filter:'url(#before)'};
  const svg={...element(),querySelector:q=>q.startsWith('image')?image:null};
  const cleanup=filmGround(svg,'night');
  expect(image.filter).toMatch(/^url\(#prometheus-film-ground-/);
  const defs=svg.append.mock.calls[0][0];
  cleanup();expect(defs.remove).toHaveBeenCalled();expect(image.filter).toBe('url(#before)');
  svg.querySelector=()=>image;
  filmGround(svg,'night')();
  expect(svg.append).toHaveBeenCalledTimes(1);
});

it('follows posed fire, held magic and lift in world coordinates, independent of orbit',()=>{
  const mage={...actor,lift:1.5,marker:{hand:[.12,1.31,-.27]},data:{charge:.7,clip:'water'}};
  for(const tilt of ['map','fight','low']){
    const rect=frame(tilt,1.12),a=emission(fire,rect),b=emission(mage,rect);
    expect(a.x).toBeCloseTo(.27);expect(a.y).toBeCloseTo(1.8);expect(a.z).toBeCloseTo(-.12);
    expect(b.y).toBeCloseTo(2.81);expect(b.color).toBe(0x249cff);
    expect(emission({...fire,shown:false},rect)).toBeUndefined();
    expect(emission({...mage,data:{charge:0}},rect)).toBeUndefined();
  }
});

it('moves the secondary shadow to a real light and keeps far actors out of the near shadow box',()=>{
  const root=new Container3D(),view={root},update=lighting(view,'film');
  const rect=frame();
  update(0,[actor,fire,{...actor,x:10000}],rect);
  const sun=root.children[0],plane=root.children[4],point=root.children[5],lamp=root.children[6];
  expect(sun.shadow.bounds.max.x).toBeLessThan(8);
  expect(lamp.castShadow).toBe(true);
  expect(lamp.position.x).toBeCloseTo(.27);
  expect(point.visible).toBe(false);
  const x=sun.shadow.bounds.min.x+plane.material.data.mapX;
  rect.cx+=20;
  const hit={...actor,t:1.23,beat:1.21,target:true,kind:'hit',contact:{x:1.41,y:.23,z:.46}};
  update(5,[hit,{...fire,marker:{}}],{...rect,timeOfDay:'night'});
  expect(lamp.visible).toBe(false);
  expect(sun.shadow.bounds.min.x+plane.material.data.mapX).toBeCloseTo(x);
  expect(view.environment.skyColor).toBe(environment('night').sky);
  expect(point.visible).toBe(true);expect(point.position.y).toBeCloseTo(.23);
  update(18,[{...hit,shown:false}],rect);
  expect(plane.visible).toBe(false);expect(point.visible).toBe(false);
  root.destroy({children:true,geometry:true,material:true});
});

it('enables Film SSAO only with perspective and depth of field only for closeups',()=>{
  const root=new Container3D(),view={root},update=film(view,profile);
  for(const tilt of ['map','fight','duel','portrait','map']){
    update(0,[actor],frame(tilt));
    expect(view.passes[0].enabled).toBe(tilt!=='map');
    expect(view.passes[1].enabled).toBe(['duel','portrait'].includes(tilt));
  }
  root.destroy({children:true,geometry:true,material:true});
});

it.each(['ultra','high',false])('projects contact and ground separately, then releases all sprites (%s)',shadows=>{
  vi.spyOn(Texture,'from').mockReturnValue(Texture.WHITE);
  vi.stubGlobal('document',{createElement:()=>({getContext:()=>({
    createRadialGradient:()=>({addColorStop(){}}),fillRect(){}
  })})});
  const stage=new Container(),draw=stageEffects(stage,new Container(),{shadows});
  const [floor,spill,,sparks]=stage.children;
  const contact={x:.4,y:.32,z:-.65};
  const hit={...actor,t:.75,beat:.75,target:true,kind:'hit',contact};
  for(const tilt of ['map','fight','low','duel']){
    const rect=frame(tilt,.75),{cam}=rect;
    draw([hit,fire],rect);
    const [x,y]=project(cam,contact.x,contact.y,contact.z);
    expect(sparks.children[0].x).toBeCloseTo(x*rect.w/cam.cw,3);
    expect(sparks.children[0].y).toBeCloseTo(y*rect.h/cam.ch,3);
    expect(floor.children.filter(s=>s.visible)).toHaveLength(2);
    expect(spill.children.filter(s=>s.visible)).toHaveLength(shadows==='ultra'?1:0);
  }
  draw([{...hit,kind:'miss'},{...fire,shown:false}],frame());
  expect([...sparks.children,...spill.children].every(s=>!s.visible)).toBe(true);
  stage.destroy({children:true});
});
