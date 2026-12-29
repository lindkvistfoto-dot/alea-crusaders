import {afterEach,expect,it,vi} from 'vitest';
import {battleOpening,openingMs} from '../features/map/prometheus/battle-opening.js';
import {framing,groundMatrix,project,screenPoint} from '../features/map/prometheus/pixi-camera.js';
import {cameraTransition} from '../features/map/prometheus/camera-transition.js';
import {roundPresentation} from '../features/map/arcane-initiative.js';
import {presets} from '../features/map/prometheus/quality.js';

const actors=[{id:'p',model:'astrid',x:420,y:510,r:40,angle:.82},
  {id:'q',model:'guard',x:600,y:550,r:40},{id:'r',model:'lyra',x:400,y:380,r:40}];
const box={x:170,y:100,width:1024,height:740};
const css={left:35,top:65,width:750,height:460};
const target=(mode='map',area=box)=>framing({viewBox:{baseVal:area},
  clientWidth:css.width,clientHeight:css.height},actors,presets.film3d.pixi,mode,'p','q',.36);
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});

// Project a known hex through both camera paths. The original ground must
// continue to own pointer hits even as the scale and view centre change.
function samePoint(cam,p){
  const [u,v]=project(cam,(p.x-cam.cx)/cam.r,0,(p.y-cam.cy)/cam.r);
  const x=cam.px+(p.x-cam.cx)*(cam.groundK??cam.k)/cam.r;
  const y=cam.py+(p.y-cam.cy)*(cam.groundK??cam.k)/cam.r;
  const m=groundMatrix(cam),component=i=>m[i]*x+m[i+4]*y+m[i+12];
  expect(component(0)/component(3)).toBeCloseTo(u,7);
  expect(component(1)/component(3)).toBeCloseTo(v,7);
  const hit=screenPoint(cam,css,u+css.left,v+css.top);
  expect(hit.x).toBeCloseTo(p.x,7);expect(hit.y).toBeCloseTo(p.y,7);
  return [u,v];
}

it.each(['map','fight','portrait'])('flies a full level circle at 38° and gives back the live %s framing',mode=>{
  const opening=battleOpening(()=>true),done=vi.fn(),skip=vi.fn(),rect=target(mode);
  const before=structuredClone(rect),cast=[...actors,{id:'hidden',x:9999,y:0}];
  expect(opening.begin(done,skip)).toBe(true);
  expect(opening.begin(done,skip)).toBe(false);
  let angle=0,previous;
  for(let now=0;now<=openingMs;now+=50){
    const sample=opening.frame(rect,cast,now,p=>p.id!=='hidden');
    if(now===0||now===openingMs)expect(sample).toBe(rect);
    if(now<1350||now>openingMs-1350)continue;
    const {cam}=sample;
    expect(cam.cx).toBe(500);expect(cam.cy).toBe(465);
    expect(cam.s).toBeCloseTo(Math.sin(38*Math.PI/180),8);
    expect(cam.ortho||cam.near||cam.face).toBe(false);
    expect([sample.w,sample.h]).toEqual([rect.w,rect.h]);
    if(previous){
      const step=Math.atan2(cam.tx*previous.tz-cam.tz*previous.tx,cam.tx*previous.tx+cam.tz*previous.tz);
      expect(step).toBeGreaterThan(0);expect(step).toBeLessThan(.04);
      angle+=step;
    }
    previous=cam;
    if(now%350===0)for(const p of actors){
      const [x,y]=samePoint(cam,p);
      expect(x>0&&x<css.width&&y>0&&y<css.height).toBe(true);
    }
  }
  expect(angle).toBeCloseTo(Math.PI*2,8);
  expect(done).toHaveBeenCalledOnce();expect(skip).not.toHaveBeenCalled();
  expect(done.mock.calls[0][0]).toBe(openingMs);
  expect(rect).toEqual(before);
  expect(opening.active).toBe(false);
});

it('waits for the first submitted cast, limits catch-up, honours manual navigation and has a fallback',()=>{
  vi.useFakeTimers();
  let permitted=false;
  const opening=battleOpening(()=>permitted),rect=target(),done=vi.fn(),skip=vi.fn();
  expect(opening.begin(done,skip)).toBe(false);
  permitted=true;
  const loaded=new Map();
  opening.begin(done,skip);
  expect(opening.frame(rect,actors,0,null,false,loaded)).toBe(rect);
  expect(opening.frame(rect,actors,2100,null,false,loaded)).toBe(rect);
  for(const p of actors)loaded.set(p.id,p.model);
  expect(opening.frame(rect,actors,2150,null,false,loaded)).toBe(rect);
  const sample=opening.frame(rect,actors,4150,null,false,loaded);
  expect(sample.cam.s).toBeGreaterThan(.98);
  expect(opening.elapsed).toBe(80);
  const next=target('low');
  expect(opening.frame(next,actors,4200)).toBe(next);
  expect(skip).toHaveBeenCalledOnce();
  opening.begin(done,skip);
  expect(opening.frame(rect,actors,5000,null,true)).toBe(rect);
  expect(skip).toHaveBeenCalledTimes(2);
  opening.begin(done,skip);
  vi.advanceTimersByTime(7500);
  expect(done).toHaveBeenCalledOnce();
  expect(opening.active).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

it.each(['map','fight'])('glides to an explicit zoom in %s, then gives priority to the wheel',mode=>{
  const move=cameraTransition(),a=target(mode),b=target(mode,{x:300,y:220,width:512,height:370});
  move.frame(a,0);
  const at=move.frame(b,1,false,true);
  expect(at.cx).toBe(a.cx);
  expect(at.height).toBeCloseTo(a.height);
  const sample=move.frame(b,541);
  expect(sample.height).toBeCloseTo(Math.sqrt(a.height*b.height));
  expect(sample.cx).toBeGreaterThan(b.cx);expect(sample.cx).toBeLessThan(a.cx);
  samePoint(sample.cam,actors[1]);
  expect(move.frame(a,570)).toBe(a);
  expect(move.active).toBe(false);
});

it('keeps the first initiative replay off the map until the opening finishes and aborts on a live turn',()=>{
  vi.useFakeTimers();
  const opening=battleOpening(()=>true);
  const layer={append(el){this.stage=el;el.isConnected=true;}};
  vi.stubGlobal('document',{getElementById:()=>layer,createElement:()=>({
    dataset:{},style:{},append(){},setAttribute(){},remove(){this.isConnected=false;}
  })});
  vi.stubGlobal('window',new EventTarget());
  vi.stubGlobal('combatDiceBusy',false);
  vi.stubGlobal('combatPositionDiceLayer',()=>true);
  vi.stubGlobal('combatHideInitiativeLegend',()=>{});
  vi.stubGlobal('cancelAnimationFrame',()=>{});
  const reveal=vi.fn();
  const view=roundPresentation(()=>false,reveal,opening);
  const rows=[{combatant_id:'a',rank:1,die:4,name:'Astrid',smi:6,total:10}];
  const play=round=>view.play({status:'active',round_number:round,active_actor_id:'a'},rows);
  expect(play(1)).toBe(true);
  expect(view.waiting(1)).toBe(true);
  expect(layer.stage.style.display).toBe('none');
  window.dispatchEvent(Object.assign(new Event('keydown'),{key:'Escape'}));
  expect(layer.stage.style.display).toBe('');
  expect(opening.active).toBe(false);
  expect(view.waiting(1)).toBe(true);
  view.stop();
  expect(play(2)).toBe(true);
  expect(opening.active).toBe(false);
  view.stop();
  expect(play(1)).toBe(true);
  window.dispatchEvent(new Event('pointerdown'));
  expect(opening.active).toBe(false);
  expect(view.waiting(1)).toBe(false);
  expect(reveal.mock.calls).toEqual([[1],[2],[1]]);
});
