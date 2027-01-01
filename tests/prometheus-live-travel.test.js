import {afterEach,expect,it,vi} from 'vitest';
import {liveTravel} from '../features/map/adventure-live.js';
import {prometheus} from '../features/map/prometheus/controller.js';

afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});

// Use the live route, controller, presentation meter and model selection.
// Simulate SVG matrices and GPU submissions so a busy frame is repeatable.
function fixture(visual=false){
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
  const travel=liveTravel({motion:()=>80,alignToCue:!visual,steady:visual,onTravel:engine.travel,
    visualModel:visual?engine.travelModel:undefined});
  if(visual){
    s.travelFrame=(now,ready)=>travel.frame(now,ready,s.fight.active_actor_id);
    s.finishTravel=travel.finish;
  }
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
        return token.animation={frames,options,finished:promise,finish:resolve,pause:vi.fn(),cancel(){}};
      };
      visual.parentNode=token;
      token.hasAttribute=visual.hasAttribute=()=>false;
      visual.dataset={size:50,x:(q+r/2)*100,y:r*80,icarus:'ground',preparing:'0'};
      visual.getCTM=()=>{
        const anim=token.animation;
        if(!anim?.pause.mock.calls.length)return token.matrix;
        // Simulate the horizontal Web Animations transform on the token.
        const dx=key=>parseFloat(key.transform.slice(10));
        const start=dx(anim.frames[0]),end=dx(anim.frames.at(-1));
        return {dx:start+(end-start)*anim.currentTime/anim.options.duration,dy:0};
      };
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
    for(const token of Object.values(tokens))token.parentNode=map;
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

it('keeps the marker, Evalin gait and pose together through two long gaps and a replaced SVG',async()=>{
  const {s,scene,engine,frame,travel,replace,token}=fixture(true);
  await frame();
  travel.move('e',[[1,0],[2,0],[3,0]]);
  token('e').visual.getCTM=vi.fn(()=>{throw Error('forced layout');});
  const first=(await frame(183)).actor;
  expect(token('e').visual.getCTM).not.toHaveBeenCalled();
  // 171 ramps speed over 260 ms, capped to two poses on the first
  // submission and one on recovery. The SVG clock now measures distance.
  const cursor=t=>t*t/(2*260),step=1562.5;
  const firstTime=cursor(1000/30);
  expect(token('e').animation.currentTime).toBeCloseTo(firstTime,8);
  expect(first.x).toBeCloseTo(100+100*firstTime/step,8);
  scene.canDraw=()=>false;
  const submitted=scene.draw.mock.calls.length;
  await frame(1167);
  expect(scene.draw).toHaveBeenCalledTimes(submitted);
  expect(token('e').animation.currentTime).toBeCloseTo(firstTime,8);
  s.actors[1].q=3;
  replace();
  expect(token('e').animation.currentTime).toBeCloseTo(firstTime,8);
  scene.canDraw=()=>true;
  const next=(await frame()).actor;
  const nextTime=cursor(50);
  expect(next.x).toBeCloseTo(100+100*nextTime/step,8);
  expect((next.gait.phase-first.gait.phase)*2*next.gait.stride).toBeCloseTo((next.x-first.x)/50,8);
  expect(next.data.gait).toBe(next.gait);
  expect(next.data.walk[0]).toBeCloseTo(1.42*nextTime/step);
  expect(token('e').animation.currentTime).toBeCloseTo(nextTime,8);
  for(let i=0;i<208;i++)await frame(16);
  expect(token('e').dataset.prometheusMoving).toBeTruthy();
  await frame(8);
  expect(token('e').dataset.prometheusMoving).toBeUndefined();
  expect((await frame()).actor.x).toBe(300);
  engine.stop();
});

it('ends visual travel immediately for a new turn on an already confirmed destination',async()=>{
  const {s,engine,frame,travel,token,replace}=fixture(true);
  await frame();
  s.actors[1].q=2;
  replace();
  travel.replay('e',[[1,0],[2,0]]);
  await frame();
  expect(token('e').animation.currentTime).toBeCloseTo(16*16/520);
  s.fight.active_actor_id='a';
  await frame();
  expect(token('e').dataset.prometheusMoving).toBeUndefined();
  engine.stop();
});

it.each([['a',1125],['l',4*60000/168],['e',1562.5],['fire',600]])(
  'uses the visual pace for %s without changing the saved route',async(id,duration)=>{
    const {s,engine,frame,travel,token,replace}=fixture(true);
    if(id==='fire'){
      s.actors.push({id,q:3,r:0,status:'active',current_kp:9,source_type:'npc',visible_to_players:true,
        state:{summon_template_key:'eldsalamander_frammanad'}});
      replace();
    }
    s.fight.active_actor_id=id;
    await frame();
    const actor=s.actors.find(p=>p.id===id);
    const q=actor.q,cells=[[q,0],[q+1,0]];
    travel.move(id,cells);
    expect(token(id).animation.options.duration).toBeCloseTo(duration);
    expect(token(id).animation.pause).toHaveBeenCalledOnce();
    expect(cells).toEqual([[q,0],[q+1,0]]);
    expect(actor.q).toBe(q);
    travel.clear();
    engine.stop();
  });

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

it('submits the same live Evalin stride in both views on 120 successive 60 Hz pulses',async()=>{
  const {s,scene,engine,frame,travel,replace}=fixture(true);
  const feed={clientWidth:353,clientHeight:264,append(el){el.parentNode=this;}};
  const section={dataset:{view:'camera',battleId:'f',cameraMax:'true'},
    querySelector:k=>k==='.combat-camera-feed'?feed:{}};
  const select=s.root.querySelector;
  s.root.querySelector=k=>k==='#combatArtViewer'?section:select(k);
  s.cameraVisible=()=>true;
  const lens={name:'WebGPU',limit:8192,canvas:{setAttribute(){},remove(){}},
    draw:vi.fn(items=>items),destroy(){}};
  scene.openCamera=async()=>lens;
  scene.draw.mockImplementation(items=>items.map(p=>Object.assign(p,{shown:true})));
  await frame();
  travel.move('e',[[1,0],[2,0],[2,1],[2,2]]);
  for(let i=0;i<15;i++)await frame(1000/60);
  scene.draw.mockClear();lens.draw.mockClear();
  engine.measurement.start();
  for(let i=0;i<120;i++){
    if(i===46){
      s.actors[1].q=2;s.actors[1].r=2;
      replace();engine.redraw();
    }
    await frame(1000/60);
  }
  expect(scene.draw).toHaveBeenCalledTimes(120);
  expect(lens.draw).toHaveBeenCalledTimes(120);
  for(let i=0;i<120;i++){
    const actor=scene.draw.mock.calls[i][0].find(p=>p.id==='e');
    const subject=lens.draw.mock.calls[i][0][0];
    expect(subject.data.gait).toBe(actor.gait);
    expect([subject.x,subject.y,subject.angle]).toEqual([actor.x,actor.y,actor.angle]);
    expect(subject.data.gait.phase).toBeGreaterThan(0);
  }
  const walks=engine.measurement.stop().walks;
  expect(walks.map(row=>row.view)).toEqual(['map','camera','pair']);
  for(const row of walks){
    expect(row).toMatchObject({model:'evalin',frames:120,missed:0,over50:0});
    expect(row.fps).toBeCloseTo(60,0);
  }
  engine.stop();
});
