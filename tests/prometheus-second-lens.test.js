import {expect,it} from 'vitest';
import {secondLens,subjectHeights} from '../features/map/prometheus/second-lens.js';
import {framing,project,unproject} from '../features/map/prometheus/pixi-camera.js';
import {presets} from '../features/map/prometheus/quality.js';

const viewport={clientWidth:360,clientHeight:270,viewBox:{baseVal:{width:360,height:270,x:0,y:0}}};
const a=Object.freeze({id:'hero',x:10,y:12,r:27,model:'astrid',angle:Math.PI/2});
const b=Object.freeze({id:'target',x:10+Math.sqrt(3)*27,y:12,r:27,model:'guard',angle:-Math.PI/2,target:true,beat:1.3});
function shot(actors,{lens=secondLens(),now=0,inspect=false,reduced=false,cue}={}){
  const [first,other]=actors;
  const rect=framing(viewport,actors,presets.real3d.pixi,other?'duel':'portrait',first.id,other?.id,0,{fullBody:inspect});
  lens.frame(rect,actors,cue,now,inspect,reduced);
  return rect;
}
function inFrame({cam},actor){
  const x=(actor.x-cam.cx)/cam.r,z=(actor.y-cam.cy)/cam.r;
  const [u,v]=project(cam,x,0,z);
  expect(unproject(cam,u,v)[0]).toBeCloseTo(x);
  expect(unproject(cam,u,v)[1]).toBeCloseTo(z);
  const top=subjectHeights[actor.model]*(actor.scale||1)+(actor.lift||0);
  for(const height of [actor.lift||0,top]){
    const [px,py]=project(cam,x,height,z);
    expect(px/cam.cw).toBeGreaterThan(.08);
    expect(px/cam.cw).toBeLessThan(.92);
    expect(py/cam.ch).toBeGreaterThan(.04);
    expect(py/cam.ch).toBeLessThan(.96);
  }
  expect(cam.ch/2-cam.F*cam.s/cam.c).toBeGreaterThan(.19*cam.ch);
}

it.each(Object.keys(subjectHeights))('keeps %s framed on the ground during walking and inspection',model=>{
  const subject={...a,model,scale:model==='fire' ? .63 : 1,lift:model==='lyra' ? .48 : 0};
  const walk=shot([{...subject,moving:true}]);
  const inspect=shot([subject],{inspect:true});
  for(const rect of [walk,inspect]){
    expect(rect.cam.face).toBe(false);
    inFrame(rect,subject);
  }
  expect(shot([subject]).cam.face).toBe(true);
});

it('tracks moving feet without swinging the camera around at a hex corner',()=>{
  const lens=secondLens();
  const first=shot([{...a,moving:true}],{lens});
  const next=shot([{...a,moving:true,x:49,angle:-Math.PI/2}],{lens,now:17});
  expect(next.cx).toBe(49);
  expect(Math.abs(next.cam.tx-first.cam.tx)).toBeLessThan(.08);
  expect(Math.abs(next.cam.tz-first.cam.tz)).toBeLessThan(.08);
  const settle=shot([a],{lens,now:67});
  expect(settle.height).toBeLessThan(next.height);
  expect(settle.cam.face).toBe(false);
  lens.reset();
  expect(shot([a],{lens,now:82})).toEqual(shot([a]));
});

it('pushes in on contact only, then releases the lens without changing board timing',()=>{
  const idle=shot([a,b]);
  const view=(kind,t,cameraZone)=>shot([a,Object.freeze({...b,kind,t,cameraZone})]);
  expect(view('hit',1.29)).toEqual(idle);
  expect(view('miss',1.5)).toEqual(idle);
  const parry=view('parry',1.49);
  expect(parry.height).toBeLessThan(idle.height);
  expect(parry.cx).toBe(idle.cx);
  const head=view('hit',1.62,'head'),leg=view('hit',1.62,'left_leg');
  expect(head.cx).toBeGreaterThan(idle.cx);
  expect(head.cam.mid).toBeGreaterThan(leg.cam.mid);
  const down=view('down',2.8);
  expect(down.cam.mid).toBeLessThan(leg.cam.mid);
  for(const rect of [idle,parry,head,leg,down]){
    inFrame(rect,a);inFrame(rect,b);
    expect(rect.cx).toBe(rect.cam.cx);
    expect(rect.cam.F).toBeCloseTo(rect.cam.ch/(2*Math.tan(rect.cam.fov*Math.PI/360)));
  }
  expect(view('hit',2.9)).toEqual(idle);
});

it('keeps reduced-motion framing still across contact and follows the pair when swapped',()=>{
  const target={...b,t:1.63,kind:'down'};
  expect(shot([a,target],{reduced:true})).toEqual(shot([a,b]));
  const reverse=shot([target,a]);
  expect(reverse.cx).toBeGreaterThan((a.x+b.x)/2);
  inFrame(reverse,a);inFrame(reverse,target);
});
