import {expect,it} from 'vitest';
import {framing,groundMatrix,project,screenPoint,unproject,cameraMode} from '../features/map/prometheus/pixi-camera.js';
import {presets} from '../features/map/prometheus/quality.js';

const map={viewBox:{baseVal:{x:105,y:170,width:1200,height:825}},clientWidth:932,clientHeight:643};
const bounds={left:19,top:22,width:932,height:643};
const items=[
  {id:'a',model:'astrid',x:655,y:640,r:57,angle:.89},
  {id:'b',model:'guard',x:743,y:691,r:57,angle:-2.25}
];
const film=presets.film3d.pixi;
it('keeps the original overhead camera available and bounds Film by pixels and dimensions',()=>{
  expect(cameraMode(null,film)).toBe('fight');
  expect(cameraMode('bogus',presets.high3d.pixi)).toBe('map');
  expect(framing(map,items,film,'map')).toBeUndefined();
  const {w,h}=framing({...map,clientWidth:4100,clientHeight:3000},items,film,'fight');
  expect(w*h).toBeLessThan(8300000);
  expect(Math.max(w,h)).toBeLessThanOrEqual(3840);
});
it.each(['fight','duel','portrait'])('projects the same points with the SVG matrix, lens and hit testing in %s',mode=>{
  const {cam}=framing(map,items,film,mode,'a','b');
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
