import {expect,it} from 'vitest';
import {cinematicFocus} from '../features/map/prometheus/cinematic-focus.js';
import {eldPath} from '../features/combat/eld-path.js';
import {coinPose,IMPACT} from '../features/map/prometheus/coin.js';

const lyra={id:'a',model:'lyra',angle:0,x:0,y:0,marker:{hand:[.25,1.3,0]}};
const guard={id:'b',model:'guard',angle:0,x:400,y:-200};
function frame(now=1000){
  return {r:100,cx:0,cy:0,cam:{near:true,tx:0,tz:1,s:0,c:1,D:9,mid:1},
    backdrop:{now},principals:2,supportFocus:1};
}
it('covers the entire duel, eases focus during movement and ignores a passing extra',()=>{
  const follow=cinematicFocus(),r=frame();
  follow(r,[lyra,guard,{...guard,y:-950}]);
  expect(r.focusDistance).toBe(10);
  expect(r.supportFocus).toBeGreaterThan(1.7);
  const next=frame(1017);
  follow(next,[{...lyra,y:60},guard]);
  expect(next.focusDistance).toBeLessThan(10);
  expect(next.focusDistance).toBeGreaterThan(9.7);
  expect(next.focusDistance-next.supportFocus).toBeLessThan(8.4);
  expect(next.focusDistance+next.supportFocus).toBeGreaterThan(11);
  const solo={...frame(1020),principals:1};
  follow(solo,[{...guard,y:100}]);
  expect(solo.focusDistance).toBe(8);
});
it.each(['hit','block','reflect'])('follows the map timing and interception for %s without a second clock',kind=>{
  const follow=cinematicFocus(),to=[400,0],path=eldPath({from:[0,0],to,kind,barrier:.4});
  const mage={...lyra,cue:{target:'b',success:true,flight:{start:0,path,to}}};
  function shot(t,target=guard,flags={}){
    const r=frame(1000*t);
    Object.assign(r.backdrop,flags);
    follow(r,[mage,target]);
    return r;
  }
  expect(shot(.1).projectile).toBeUndefined();
  expect(shot(path.release).projectile.point).toEqual([.25,1.3,0]);
  const approach=shot(path.land-.001);
  expect(approach.projectile.point[0]).toBeCloseTo(kind==='block'?1.75:kind==='reflect'?3.2875:4,1);
  if(kind==='reflect'){
    const end=shot(path.impact-.001);
    expect(end.projectile.point[0]).toBeCloseTo(0,1);
  }
  expect(shot(path.impact+.01).projectile).toBeUndefined();
  expect(shot(.3,{...guard,id:'other'}).projectile).toBeUndefined();
  expect(shot(.3,guard,{reduced:true}).projectile).toBeUndefined();
  expect(shot(.3,guard,{inspect:true}).projectile).toBeUndefined();
  const low=shot(.3,guard,{constrained:true});
  expect(low.projectile).toBeDefined();
  expect(low.focusDistance).toBeUndefined();expect(low.supportFocus).toBe(0);
});
it('cuts to the actual landing plane as the defeated guard is replaced by a seal',()=>{
  const r=frame();
  r.cam.s=.6;r.cam.c=.8;
  r.coin={x:guard.x,y:guard.y,t:IMPACT,pose:coinPose(IMPACT)};
  cinematicFocus()(r,[lyra,guard]);
  expect(r.focusDistance).toBeCloseTo(9+.6+2*.8);
  expect(r.supportFocus).toBeLessThan(1);
});
