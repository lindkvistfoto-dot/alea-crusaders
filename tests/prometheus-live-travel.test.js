import {afterEach,expect,it,vi} from 'vitest';
import {liveTravel} from '../features/map/adventure-live.js';
import {prometheus} from '../features/map/prometheus/controller.js';

afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});

// Use the live route, controller, presentation meter and model selection.
// Simulate SVG matrices and GPU submissions so a busy frame is repeatable.
function fixture(){
  vi.useFakeTimers();
  let tick;
  vi.stubGlobal('requestAnimationFrame',fn=>{tick=fn;return 1;});
  vi.stubGlobal('cancelAnimationFrame',()=>{tick=null;});
  vi.stubGlobal('CSS',{escape:String});
  vi.stubGlobal('matchMedia',()=>({matches:false}));
  vi.stubGlobal('DOMPoint',class{
    constructor(x,y){this.x=x;this.y=y;}
    matrixTransform({dx,dy}){return {x:this.x+dx,y:this.y+dy};}
  });
  const node=()=>({isConnected:true,style:{opacity:'1'},dataset:{},append(){},getAttribute(){},setAttribute(){},
    remove(){this.isConnected=false;},querySelector(){},closest(){},animate(){}});
  vi.stubGlobal('document',Object.assign(new EventTarget(),{hidden:false,createElementNS:node}));
  const actors=['Astrid Eldhjärta','Evalin Hugger','Lyra Gråväv'].map((name_snapshot,q)=>({
    id:['a','e','l'][q],name_snapshot,q,r:0,visible_to_players:true,status:'active',current_kp:9,
    source_type:'character',side:'heroes'}));
  const scene={canvas:node(),name:'WebGPU',destroy:vi.fn(),draw:vi.fn(items=>items)};
  const kit={key:'spear',armed:true,mirror:false};
  let map,tokens;
  const s={actors,actions:[],viewer:'gm',motion:true,enabled:true,root:{querySelector:()=>map},
    fight:{id:'f',campaign_id:'c',round_number:3,active_actor_id:'e'},
    evalinKit:()=>kit,acquireRoom:vi.fn(async()=>scene)};
  const engine=prometheus({mode:'max3d',kitsFor:()=>()=> 'right-dual',view:()=>s});
  const travel=liveTravel({motion:()=>80,alignToCue:true,onTravel:engine.travel});
  const grid={xPitch:100,rowPitch:80};
  function replace(){
    map?.remove();
    for(const old of Object.values(tokens||{})){old.remove();old.visual.remove();}
    tokens={};
    for(const {id,q,r} of actors){
      const token=tokens[id]=node(),visual=token.visual=node(),face=token.face=node();
      token.dataset.tokenId=id;
      token.planning=s.planning&&s.fight.active_actor_id===id;
      token.matrix={dx:0,dy:0};
      token.animate=(frames,options)=>{
        const {promise,resolve}=Promise.withResolvers();
        return token.animation={frames,options,finished:promise,finish:resolve,cancel(){}};
      };
      visual.dataset={size:50,x:(q+r/2)*100,y:r*80,icarus:'ground',preparing:'0'};
      visual.getCTM=()=>token.matrix;
      visual.closest=sel=>sel.includes('data-prometheus-moving')&&token.dataset.prometheusMoving?token:null;
      visual.querySelector=sel=>sel==='[data-face]'?face:null;
      token.querySelector=sel=>sel==='[data-icarus]'?visual:sel==='[data-face]'?face:null;
    }
    map={...node(),contains:v=>Object.values(tokens).some(t=>t.visual===v),
      getCTM:()=>({inverse:()=>({multiply:m=>m})}),
      querySelector(sel){
        const t=tokens[sel.match(/data-token-id="(.*?)"/)?.[1]];
        if(!t||t.planning&&sel.includes(':not(.movement-planning)'))return;
        return sel.includes('[data-icarus')?t.visual:t;
      }};
    travel.render(actors.map(({id,q,r})=>({id,cell:[q,r],token:tokens[id]})),grid);
  }
  async function frame(ms=16){
    await vi.advanceTimersByTimeAsync(ms);
    const fn=tick;tick=null;fn(performance.now());
    const [items,,sample]=scene.draw.mock.lastCall;
    return {actor:items.find(p=>p.id===s.fight.active_actor_id),sample};
  }
  replace();
  engine.measurement.start();engine.confirmed();
  return {s,kit,scene,engine,frame,travel,replace,token:id=>tokens[id],
    covered:()=>Object.values(tokens).every(t=>t.face.style.opacity==='0')};
}

it('keeps Evalin on the moving hex through GM confirmation, replacement and a busy MAX frame',async()=>{
  const {s,scene,engine,frame,travel,replace,token,covered}=fixture();
  await frame();
  s.enabled=false;s.planning=true;
  replace();engine.redraw();
  expect(covered()).toBe(true);
  expect(travel.move('e',[[1,0],[2,0],[2,1]])).toBe(true);
  const old=token('e');
  expect(old.dataset.prometheusMoving).toBeTruthy();
  old.matrix={dx:35,dy:0};
  s.enabled=true;s.planning=false;
  const first=await frame(60);
  expect(first.actor).toMatchObject({model:'evalin',x:135,y:0,moving:true});
  expect(first.actor.data.walk[1]).toBeGreaterThan(0);
  expect(first.actor.gait.weight).toBeGreaterThan(0);
  expect(first.actor.data.gait).toBe(first.actor.gait);
  expect(first.sample).toMatchObject({phase:'action',round:3,movement:'evalin'});
  Object.assign(s.actors[1],{q:2,r:1});
  replace();
  expect(old.dataset.prometheusMoving).toBeUndefined();
  const next=token('e');
  expect(next.animation.currentTime).toBe(60);
  next.matrix={dx:-115,dy:-80};
  engine.redraw();
  expect(covered()).toBe(true);
  scene.draw.mockReturnValueOnce(null);
  await frame();
  expect(covered()).toBe(true);
  next.matrix={dx:-25,dy:-40};
  const later=await frame(280);
  expect(later.actor).toMatchObject({x:225,y:40,moving:true});
  expect(later.actor.data.walk[0]).toBeGreaterThan(first.actor.data.walk[0]);
  expect(later.actor.gait.phase-first.actor.gait.phase).toBeCloseTo(.0013*(280+16));
  expect(later.actor.angle).toBeCloseTo(Math.atan2(50,80));
  next.animation.finish();await Promise.resolve();
  expect(next.dataset.prometheusMoving).toBeUndefined();
  const settled=(await frame(140)).actor;
  expect(settled).toMatchObject({x:250,y:80});
  expect(settled.gait).toBeUndefined();
  expect(settled.data.gait).toBeUndefined();
  expect(engine.measurement.stop().events).toMatchObject({flat:0,rebind:2,queue:1,start:1,stop:0});
  expect(s.acquireRoom).toHaveBeenCalledOnce();
  engine.stop();
});

it('holds Astrid at the end of the animation until a slow read confirms her cell',async()=>{
  const {s,engine,frame,travel,replace,token,covered}=fixture();
  s.fight.active_actor_id='a';
  await frame();
  expect(travel.move('a',[[0,0],[0,1]])).toBe(true);
  const t=token('a');
  t.matrix={dx:34,dy:54};
  expect((await frame(120)).actor.gait).toMatchObject({phase:.25,weight:1});
  t.matrix={dx:50,dy:80};
  t.animation.finish();await Promise.resolve();
  expect(t.dataset.prometheusMoving).toBeTruthy();
  const held=(await frame(450)).actor;
  expect(held).toMatchObject({x:50,y:80,moving:true});
  expect(held.gait).toBeUndefined();
  s.actors[0].r=1;
  replace();engine.redraw();
  expect(t.dataset.prometheusMoving).toBeUndefined();
  expect(covered()).toBe(true);
  expect((await frame()).actor).toMatchObject({x:50,y:80});
  // An unrelated relocation is never covered by the previous journey.
  s.actors[0].q=4;
  replace();engine.redraw();
  expect(covered()).toBe(false);
  expect(engine.measurement.stop().events).toMatchObject({flat:1,rebind:1});
  engine.stop();
});

it('retains the rest of the cast when a target is selected while Lyra hovers',async()=>{
  const {s,scene,engine,frame,replace,token,covered}=fixture();
  s.fight.active_actor_id='l';
  token('l').visual.dataset.icarus='air';
  token('l').matrix={dx:0,dy:-10};
  expect((await frame()).actor.y).toBe(-10);
  s.focus='a';
  replace();
  token('l').visual.dataset.icarus='air';
  token('l').matrix={dx:0,dy:-12};
  engine.redraw();
  expect(covered()).toBe(true);
  scene.draw.mockReturnValueOnce(null);
  await frame();
  expect(covered()).toBe(true);
  const landed=await frame();
  expect(landed.actor.y).toBe(-12);
  expect(landed.sample.movement).toBeUndefined();
  expect(engine.measurement.stop().events).toMatchObject({flat:0,rebind:1,queue:1});
  engine.stop();
});

it('allows a verified local replay on the destination SVG and drops an outdated hand or hidden actor',async()=>{
  const {s,kit,engine,frame,travel,replace,token,covered}=fixture();
  await frame();
  s.actors[1].q=3;
  replace();
  expect(travel.replay('e',[[1,0],[2,0],[3,0]])).toBe(true);
  token('e').matrix={dx:-200,dy:0};
  engine.redraw();
  expect(covered()).toBe(true);
  expect((await frame()).actor.x).toBe(100);
  kit.mirror=true;
  replace();engine.redraw();
  expect(covered()).toBe(false);
  await frame();
  s.actors[1].visible_to_players=false;
  replace();engine.redraw();
  expect(token('e').dataset.prometheusMoving).toBeUndefined();
  expect(covered()).toBe(false);
  expect((await frame()).actor).toBeUndefined();
  engine.stop();
});
