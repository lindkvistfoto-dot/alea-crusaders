import {afterEach,expect,it,vi} from 'vitest';
import {cameraTransition} from '../features/map/prometheus/camera-transition.js';
import {framing,groundMatrix,project,screenPoint} from '../features/map/prometheus/pixi-camera.js';
import {maskPolygon} from '../features/map/prometheus/scene-mask.js';
import {presets} from '../features/map/prometheus/quality.js';

const actors=[{id:'p',model:'astrid',x:420,y:510,r:40,angle:.82},
  {id:'q',model:'guard',x:490,y:550,r:40}];
const box={x:170,y:100,width:1024,height:740};
const css={left:35,top:65,width:750,height:460};
const target=(mode,yaw=.4,area=box)=>framing({viewBox:{baseVal:area},
  clientWidth:css.width,clientHeight:css.height},actors,presets.film3d.pixi,mode,'p','q',yaw);
afterEach(()=>vi.unstubAllGlobals());

it.each([['map','fight'],['fight','low'],['low','duel'],['duel','portrait'],
  ['portrait','map'],['map','portrait']])('projects one consistent scene from %s to %s',(a,b)=>{
  const move=cameraTransition(),src=target(a),dst=target(b);
  expect(move.frame(src,10)).toBe(src);
  move.frame(dst,20);
  for(const time of [21,33,67,156,223,285,306,380,610,870,915,1100]){
    const rect=move.frame(dst,time),{cam}=rect;
    const {cw,ch,px,py,cx,cy,r,k}=cam;
    expect([rect.cx,rect.cy,rect.w,rect.h]).toEqual([cx,cy,dst.w,dst.h]);
    expect(rect.width/rect.height).toBeCloseTo(cw/ch,7);
    expect(rect.height/r).toBeCloseTo(cam.ortho?ch/k:cam.D*ch/cam.F,7);
    expect(Math.hypot(cam.s,cam.c)).toBeCloseTo(1,8);
    expect(Math.hypot(cam.tx,cam.tz)).toBeCloseTo(1,8);
    expect(px).toBeCloseTo(cw/2+(cx-box.x-box.width/2)*k/r,7);
    expect(py).toBeCloseTo(ch/2+(cy-box.y-box.height/2)*k/r,7);
    const m=groundMatrix(cam);
    const poly=[[cx,cy],[cx+.6*r,cy+.2*r],[cx+.1*r,cy-.5*r]];
    const mask=maskPolygon(poly,cam);
    for(const [i,[x,y]] of poly.entries()){
      const [u,v]=project(cam,(x-cx)/r,0,(y-cy)/r);
      const screen=j=>m[j]*(px+(x-cx)*k/r)+m[j+4]*(py+(y-cy)*k/r)+m[j+12];
      expect(screen(0)/screen(3)).toBeCloseTo(u,7);
      expect(screen(1)/screen(3)).toBeCloseTo(v,7);
      expect(mask[i][0]).toBeCloseTo(u,7);expect(mask[i][1]).toBeCloseTo(v,7);
      const hit=screenPoint(cam,css,u+css.left,v+css.top);
      expect(hit.x).toBeCloseTo(x,7);expect(hit.y).toBeCloseTo(y,7);
    }
  }
  expect(move.frame(dst,1210)).toBe(dst);
  expect(move.active).toBe(false);
});

it('takes the short direction across north, resumes from the visible pose and honours drag input immediately',()=>{
  const move=cameraTransition();
  const a=target('map',11*Math.PI/6),b=target('map',Math.PI/6);
  move.frame(a,0);move.frame(b,1);
  const mid=move.frame(b,361);
  expect(mid.cam.tx).toBeCloseTo(0);expect(mid.cam.tz).toBeCloseTo(1);
  expect(mid.cam.ortho).toBe(true);
  const next=target('fight',Math.PI/6);
  const start=move.frame(next,375);
  expect(groundMatrix(start.cam)).toEqual(groundMatrix(mid.cam));
  const dragged=target('fight',.51);
  expect(move.frame(dragged,400)).toBe(dragged);
  expect(move.active).toBe(false);
});

it('retains the pointer anchor when a zoom interrupts a transition',()=>{
  const move=cameraTransition(),a=target('map'),b=target('low');
  move.frame(a,0);move.frame(b,1);
  const mid=move.frame(b,134).cam;
  expect(move.active).toBe(true);
  const point=(cam,ratio)=>screenPoint(cam,css,420,214,ratio);
  const before=point(mid,1),after=point(mid,1.9);
  const width=box.width/1.9,height=box.height/1.9;
  const zoom=target('low',.4,{width,height,x:b.cx+before.x-after.x-width/2,y:b.cy+before.y-after.y-height/2});
  const result=point(move.frame(zoom,145).cam,1);
  expect(result.x).toBeCloseTo(before.x,6);
  expect(result.y).toBeCloseTo(before.y,6);
  expect(move.active).toBe(false);
});

it('clears transitions on detach, planning, reduced motion and missing scene data',()=>{
  const media={matches:false};
  vi.stubGlobal('matchMedia',()=>media);
  const move=cameraTransition(),a=target('map'),b=target('portrait');
  move.frame(a,0);move.frame(b,10);
  expect(move.active).toBe(true);
  media.matches=true;
  expect(move.frame(b,120)).toBe(b);
  media.matches=false;
  expect(move.frame(a,121,true)).toBe(a);
  move.reset();
  expect(move.frame(b,122)).toBe(b);
  expect(move.frame(undefined,132)).toBeUndefined();
  expect(move.frame(a,142)).toBe(a);
  const legacy={width:64};
  expect(move.frame(legacy,145)).toBe(legacy);
  expect(move.active).toBe(false);
});

it('continues a portrait turn when the actor rotates through the opposite bearing',()=>{
  const move=cameraTransition();
  const varying=angle=>framing({viewBox:{baseVal:box},clientWidth:css.width,clientHeight:css.height},
    [{...actors[0],angle:Math.PI-.29+angle}],presets.film3d.pixi,'portrait','p');
  move.frame(target('map',0),0);
  move.frame(varying(-.02),1);
  const a=move.frame(varying(-.005),590).cam,b=move.frame(varying(.005),592).cam;
  expect(a.tx).toBeGreaterThan(.99);
  expect(b.tx).toBeGreaterThan(.99);
  expect(Math.abs(a.tz-b.tz)).toBeLessThan(.05);
});
