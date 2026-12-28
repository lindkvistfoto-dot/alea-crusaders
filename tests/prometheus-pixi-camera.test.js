import {expect,it} from 'vitest';
import {perspectiveLayer,framing,groundMatrix,project,screenPoint,unproject,cameraMode} from '../features/map/prometheus/pixi-camera.js';
import {presets} from '../features/map/prometheus/quality.js';

const map={viewBox:{baseVal:{x:105,y:170,width:1200,height:825}},clientWidth:932,clientHeight:643};
const bounds={left:19,top:22,width:932,height:643};
const items=[
  {id:'a',model:'astrid',x:655,y:640,r:57,angle:.89},
  {id:'b',model:'guard',x:743,y:691,r:57,angle:-2.25}
];
const film=presets.film3d.pixi;
it('uses native pixels beyond 4K in Film with an independent default lens',()=>{
  expect(cameraMode(null,film)).toBe('map');
  expect(cameraMode('bogus',presets.high3d.pixi)).toBe('map');
  const big={...map,clientWidth:5100,clientHeight:3000};
  for(const mode of ['map','fight','low','duel','portrait']){
    const {w,h}=framing(big,items,film,mode);
    expect([w,h]).toEqual([5100,3000]);
    const capped=framing(big,items,film,mode,null,null,0,{dpr:2,limit:8192});
    expect(capped.w).toBe(8192);
    expect(capped.constrained).toBe(true);
    expect(capped.h).toBe(Math.round(8192*3000/5100));
  }
});
it('keeps the subject sharp as actors move offscreen and zooms with the ground',()=>{
  const {w,h,cam}=framing(map,items,film,'map');
  const far=framing(map,[items[0],{...items[1],x:220000}],film,'map');
  expect([far.w,far.h,far.cam.k,far.cx,far.cy]).toEqual([w,h,cam.k,cam.cx,cam.cy]);
  const box=map.viewBox.baseVal;
  const zoomed={...map,viewBox:{baseVal:{...box,width:box.width/4,height:box.height/4}}};
  const next=framing(zoomed,items,film,'map');
  expect(next.cam.k).toBeCloseTo(cam.k*4);
  expect(next.w).toBe(w);
  expect(framing(map,items,film,'map',null,null,0,{dpr:2,scale:2}).w).toBe(4*map.clientWidth);
});
it.each(['map','fight','low','duel','portrait'].flatMap(mode=>[0,17,60,120,180,240,300,359].map(d=>[mode,d])))('projects the same points with the SVG matrix, lens and hit testing in %s at %i°',(mode,degrees)=>{
  const yaw=degrees*Math.PI/180;
  const {cam}=framing(map,items,film,mode,'a','b',yaw);
  if(!cam.near){
    expect(cam.cx).toBe(705);
    expect(cam.cy).toBe(582.5);
    expect(cam.tx).toBeCloseTo(Math.sin(yaw),7);
    expect(cam.tz).toBeCloseTo(Math.cos(yaw),7);
  }else expect(cam).toEqual(framing(map,items,film,mode,'a','b').cam);
  const matrix=groundMatrix(cam);
  for(const p of items){
    const x=(p.x-cam.cx)/p.r,z=(p.y-cam.cy)/p.r;
    const px=x*cam.k+cam.px,py=z*cam.k+cam.py;
    const at=i=>matrix[i]*px+matrix[i+4]*py+matrix[i+12];
    const [u,v]=project(cam,x,0,z);
    expect(at(0)/at(3)).toBeCloseTo(u,7);
    expect(at(1)/at(3)).toBeCloseTo(v,7);
    const point=screenPoint(cam,bounds,u+bounds.left,v+bounds.top);
    expect(point.x).toBeCloseTo(p.x,7);
    expect(point.y).toBeCloseTo(p.y,7);
    expect(unproject(cam,u,v)[1]).toBeCloseTo(z,7);
  }
});
it('preserves the zoom anchor across the perspective distance limit',()=>{
  const {cam}=framing(map,items,film,'fight','a');
  const next=screenPoint(cam,bounds,230,167,1.9);
  const former=screenPoint(cam,bounds,230,167);
  const box=map.viewBox.baseVal;
  const small={width:box.width/1.9,height:box.height/1.9};
  const shifted={...map,viewBox:{baseVal:{...small,
    x:cam.cx-small.width/2+former.x-next.x,y:cam.cy-small.height/2+former.y-next.y}}};
  const check=framing(shifted,items,film,'fight','a').cam;
  expect(screenPoint(check,bounds,230,167).x).toBeCloseTo(former.x,6);
  expect(screenPoint(check,bounds,230,167).y).toBeCloseTo(former.y,6);
});

it('insets the separate GAIA scene without measuring a transformed SVG on each turn',()=>{
  let reads=0;
  function bounds(){reads++;return {left:0,top:0};}
  const parent={matches:selector=>selector==='#combatPage #combatBody .combat-board',getBoundingClientRect:bounds};
  const svg={...map,parentElement:parent,style:{},classList:{contains:c=>c==='combat-map-svg'},
    closest:()=>({gaia:{}}),getBoundingClientRect:bounds,querySelector(){},after(){},
    ownerDocument:{createElement:()=>({style:{},dataset:{},append(){},remove(){},querySelector(){},setAttribute(){}})}};
  const layer=perspectiveLayer(svg,{});
  expect(layer.holder.style.inset).toBe('0');
  const first=framing(svg,items,film,'fight',null,null,0,{pitch:20}).cam;
  layer.place(first);
  const initial=svg.style.transform;
  layer.place(framing(svg,items,film,'fight',null,null,1,{pitch:20}).cam);
  expect(svg.style.transform).not.toBe(initial);
  expect(reads).toBe(0);
  layer.remove();
  expect(svg.prometheusProjection).toBeUndefined();
});
