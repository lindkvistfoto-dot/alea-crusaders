import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {afterEach,expect,it,vi} from 'vitest';
import {prometheus} from '../features/map/prometheus/controller.js';

// Exercise the real loadActiveCombat and controller, with a delayed GM read.
// Only the transport, DOM and device are simulated. No write can occur here.
const runtime=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});

function fixture(initiallyInert=false){
  vi.useFakeTimers();
  let tick;
  vi.stubGlobal('requestAnimationFrame',fn=>{tick=fn;return 1;});
  vi.stubGlobal('cancelAnimationFrame',id=>{if(id===1)tick=null;});
  vi.stubGlobal('CSS',{escape:String});
  const node=()=>({style:{},dataset:{},isConnected:true,append(){},remove(){this.isConnected=false;},
    closest(){},querySelector(){},setAttribute(){},getAttribute(){}});
  const doc=Object.assign(new EventTarget(),{hidden:false,createElementNS:node});
  vi.stubGlobal('document',doc);
  const coins=[];
  let map,visuals;
  function replace(dead=false){
    if(map)map.isConnected=false;
    const tokens={a:node(),b:node()};
    tokens.a.dataset={x:0,y:0,size:40};
    tokens.b.dataset={x:40*Math.sqrt(3),y:0,size:40};
    if(dead){
      const art={...node(),hasAttribute:k=>k==='data-arcane-coin',removeAttribute(){}};
      tokens.b.querySelector=sel=>sel==='image.combat-defeated-art'?art:null;
      tokens.b.parentNode={insertBefore(){}};
    }
    visuals=tokens;
    map={...node(),contains:v=>Object.values(tokens).includes(v),
      append(...nodes){coins.push(...nodes.filter(v=>v.dataset.prometheusCoin));},
      querySelector(sel){
        const id=sel.match(/data-token-id="(.*?)"/)?.[1];
        return dead&&id==='b'&&sel.includes(':not(.defeated)')?null:tokens[id];
      }};
  }
  replace();
  const root={querySelector:()=>map};
  const common={r:0,status:'active',current_kp:9,visible_to_players:true};
  const actors=[{...common,id:'a',q:0,name_snapshot:'Astrid Eldhjärta',source_type:'character',side:'heroes'},
    {...common,id:'b',q:1,name_snapshot:'Skelettvakt 1',source_type:'monster',side:'enemies'}];
  const fight={id:'f',campaign_id:'c',status:'active',active_actor_id:'a',round_number:1,settings:{}};
  const action={id:'one',action_type:'attack',status:'planned',combat_id:'f',round_number:1,
    combatant_id:'a',target_combatant_id:'b',player_visible:true};
  const resolved={...action,status:'resolved',result:{weapon_key:'one',weapon_name:'Dödsbringaren',attack_mode:'melee',
    resolution_id:'hit',success:true,outcome:'success',parry_decision:'unavailable',awaiting_parry:false,
    hit_resolved:true,damage:{kp_before:10,kp_after:9,net_damage:1,defeated:false}}};
  let saved=action;
  const dbJson=async(path,opt)=>{
    if(opt?.method&&opt.method!=='GET')throw Error('Unexpected write');
    if(path.startsWith('combat_instances?')){
      await new Promise(resolve=>setTimeout(resolve,500));
      return [{...fight}];
    }
    if(path.startsWith('combatants?'))return actors.map(a=>a.id==='b'&&saved.result?.damage?.defeated
      ?{...a,status:'dead',current_kp:0}:{...a});
    if(path.startsWith('combat_actions?'))return [saved];
    return [];
  };
  const scene={canvas:node(),name:'WebGPU',draw:vi.fn(items=>items),destroy:vi.fn()};
  const acquireRoom=vi.fn(async()=>scene),idle=()=>{};
  const win={document:doc,console,addEventListener:idle,activeCombat:fight,centralCampaignId:'c',
    combatants:actors,combatActions:[],combatSelectedTargetId:'b',dbJson,activeUser:()=>({admin:true})};
  win.window=win;
  runInNewContext(runtime,win);
  runInNewContext("combatEffectRegistry=[{id:'known'}]",win);
  Object.assign(win,{combatActiveSceneId:idle,combatLoadActorImageSources:idle,combatHydrateFigureIdentity:idle,
    combatMagicCarouselRecordCasts:idle,combatObserveIndicatorRows:idle,combatExpireElapsedEffects:idle,
    loadCombatRuntimeBackground:idle,renderCombat(){replace(win.combatants[1]?.status==='dead');engine.redraw();},renderCombatGmControls:idle});
  const engine=win.aleaPrometheus=prometheus({mode:'max3d',kitsFor:()=>()=> 'left-dual',
    view:()=>win.centralCampaignId==='c'&&win.activeCombat?.status==='active'&&win.activeCombat.id==='f'?{root,fight:win.activeCombat,actors:win.combatants,
      actions:win.combatActions,viewer:'gm',motion:true,enabled:!doc.hidden&&!initiallyInert,suspended:doc.hidden,acquireRoom}:null,
    canRefresh:()=>win.centralCampaignId==='c'&&(!win.activeCombat||win.activeCombat.id==='f'&&win.activeCombat.status==='active')});
  engine.confirmed();
  if(initiallyInert){
    initiallyInert=false;
    engine.redraw();
  }
  engine.measurement.start();
  async function frame(ms=16){
    await vi.advanceTimersByTimeAsync(ms);
    const fn=tick;tick=null;
    fn?.(performance.now());
    return visuals.a.style.opacity==='0'&&visuals.b.style.opacity==='0';
  }
  return {win,engine,acquireRoom,scene,frame,doc,coins,action,
    resolve(overrides){saved={...resolved,result:{...resolved.result,...overrides}};},
    visible:()=>visuals.a.style.opacity==='0',guard:()=>visuals.b};
}

it.each([[true,false],[false,false],[false,true]])('keeps the guard until the confirmed killing blow, then lands one coin (local damage write=%s, inert start=%s)',async(local,inert)=>{
  const {win,engine,scene,frame,resolve,action,coins,guard}=fixture(inert);
  const [astrid,target]=win.combatants;
  target.current_kp=2;
  win.combatActions=[action];
  expect(await frame()).toBe(true);
  if(local){
    expect(engine.handles(astrid,target,{name:'Dödsbringaren'},action)).toBe(true);
    // combatResolveDamage updates the live row before the action and log
    // writes finish. A remote observer first sees death during hydration.
    Object.assign(target,{status:'dead',current_kp:0});
    for(let i=0;i<6;i++)expect(await frame()).toBe(true);
  }
  resolve({hit_location:{key:'left_arm'},damage:{kp_before:2,kp_after:0,net_damage:14,defeated:true}});
  win.combatHydrateFigureIdentity=()=>new Promise(done=>setTimeout(done,200));
  const read=win.loadActiveCombat();
  // The read takes 500 ms, hydration another 200 ms. The command rows
  // have changed by 680 ms, but the live SVG has not been replaced yet.
  for(let elapsed=0;elapsed<680;elapsed+=20)expect(await frame(20)).toBe(true);
  expect(win.combatants[1].status).toBe('dead');
  expect(scene.draw.mock.lastCall[0].map(p=>p.id)).toContain('b');
  expect(coins).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(20);
  await read;
  const pose=id=>scene.draw.mock.lastCall[0].find(p=>p.id===id);
  const start=performance.now();
  const at=ms=>frame(start+ms-performance.now());
  expect(await at(120)).toBe(true);
  expect(pose('a')).toMatchObject({kind:'down',target:false});
  expect(pose('a').t).toBeGreaterThan(0);
  expect(pose('a').t).toBeLessThan(1.3);
  await at(810);
  expect(pose('b')).toMatchObject({kind:'down',target:true,hitZone:'left_arm',t:1.3});
  await at(2090);
  expect(coins).toHaveLength(1);
  expect(+coins[0].style.opacity).toBeGreaterThan(0);
  expect(guard().style.opacity).toBe('0');
  await at(2430);
  expect(guard().style.opacity).toBe('1');
  expect(coins[0].style.opacity).toBe('0');
  await at(3280);
  expect(coins[0].isConnected).toBe(false);
  expect(pose('b')).toBeUndefined();
  const reread=win.loadActiveCombat('f');
  await vi.advanceTimersByTimeAsync(700);
  await reread;
  await frame();
  expect(pose('b')).toBeUndefined();
  expect(guard().querySelector('image.combat-defeated-art')).toBeTruthy();
  expect(coins).toHaveLength(1);
  expect(engine.measurement.stop().events).toMatchObject({start:1,stop:0,duel:1,fallback:0});
  engine.stop();
});

it('keeps a MAX scene through delayed GM selection, attack and reread and plays the confirmed duel once',async()=>{
  const {win,engine,acquireRoom,scene,frame,resolve,visible}=fixture();
  expect(await frame()).toBe(true);
  for(const phase of ['select','attack','refresh']){
    if(phase==='attack')resolve();
    const read=win.loadActiveCombat(phase==='refresh'?'f':null,{preserveSelectedTarget:true});
    // Graphics must never give old game data to a second command.
    expect(win.activeCombat).toBeNull();
    let flat=0;
    for(let i=0;i<30;i++)if(!await frame())flat++;
    await vi.advanceTimersByTimeAsync(20);
    await read;
    expect.soft(flat).toBe(0);
    expect.soft(visible()).toBe(true);
    expect(await frame(),phase).toBe(true);
    if(phase==='attack')for(let i=0;i<125;i++)await frame();
  }
  expect.soft(acquireRoom).toHaveBeenCalledOnce();
  expect.soft(scene.destroy).not.toHaveBeenCalled();
  const report=engine.measurement.stop();
  expect.soft(report.gaps.reasons.scene).toBe(0);
  expect(report.events).toEqual({start:1,stop:0,suspend:0,rebind:3,flat:0,retry:0,fallback:0,duel:1,queue:0});
  expect(report.duel.gpu).toBeGreaterThan(0);
  expect(scene.draw.mock.lastCall[0].some(p=>p.t)).toBe(false);
  engine.stop();
});

it.each(['campaign','fight'])('drops the picture when the %s changes during a GM read',async change=>{
  const {win,frame,scene,engine}=fixture();
  await frame();
  const read=win.loadActiveCombat(change==='fight'?'other':'f');
  if(change==='campaign')win.centralCampaignId='another';
  await frame();
  expect(scene.destroy).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(500);
  await read;
  engine.stop();
});

it('keeps a confirmed duel through delayed actor hydration, then ends on a turn change',async()=>{
  const {win,engine,scene,frame,resolve}=fixture();
  await frame();
  resolve();
  const attack=win.loadActiveCombat();
  await vi.advanceTimersByTimeAsync(500);
  await attack;
  await frame();
  const striking=()=>scene.draw.mock.lastCall[0].some(p=>p.t>0);
  expect(striking()).toBe(true);
  win.combatHydrateFigureIdentity=()=>new Promise(done=>setTimeout(done,200));
  const read=win.loadActiveCombat('f');
  for(let i=0;i<32;i++)await frame();
  expect(win.combatants).toHaveLength(2);
  expect(striking()).toBe(true);
  for(let i=0;i<15;i++)await frame();
  await read;
  expect(striking()).toBe(true);
  win.activeCombat.active_actor_id='b';
  win.renderCombat();engine.confirmed();
  expect(await frame()).toBe(true);
  expect(striking()).toBe(false);
  expect(engine.measurement.stop().events).toMatchObject({start:1,stop:0,duel:1});
  engine.stop();
});

it('pauses the same scene in a hidden tab, with no replay or GPU timeout on return',async()=>{
  const {engine,scene,frame,win,resolve,doc,acquireRoom}=fixture();
  await frame();
  doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
  resolve();
  const read=win.loadActiveCombat('f');
  await frame(20000);
  await read;
  expect(scene.draw).toHaveBeenCalledOnce();
  doc.hidden=false;doc.dispatchEvent(new Event('visibilitychange'));
  expect(await frame()).toBe(true);
  engine.confirmed();await frame();
  expect(acquireRoom).toHaveBeenCalledOnce();
  expect(scene.destroy).not.toHaveBeenCalled();
  const report=engine.measurement.stop();
  expect(report.events).toMatchObject({start:1,suspend:1,stop:0,duel:0,retry:0,fallback:0});
  expect(report.gaps.reasons).toMatchObject({hidden:1,scene:0});
  engine.stop();
});

it('isolates renderer and cleanup failures from an otherwise successful read',async()=>{
  const {engine,win,frame}=fixture();
  await frame();engine.stop();
  const fail=vi.fn(()=>{throw Error('GPU unavailable');});
  win.aleaPrometheus={beginRefresh:()=>fail,redraw:fail,confirmed:fail,stop:fail};
  win.renderCombat=()=>win.combatUpdatePrometheus('redraw');
  win.console={warn:vi.fn()};
  win.aleaEncounterRendered=vi.fn();
  const read=win.loadActiveCombat('f');
  await vi.advanceTimersByTimeAsync(500);
  expect((await read).id).toBe('f');
  expect(win.console.warn).toHaveBeenCalledTimes(2);
  expect(win.aleaEncounterRendered).toHaveBeenCalledWith(true);
});

it('resumes the authorised picture even when the GM read began in the background',async()=>{
  const {win,engine,doc,scene,frame}=fixture();
  await frame();
  doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
  const read=win.loadActiveCombat('f');
  await frame(250);
  expect(win.activeCombat).toBeNull();
  doc.hidden=false;doc.dispatchEvent(new Event('visibilitychange'));
  expect(await frame()).toBe(true);
  await vi.advanceTimersByTimeAsync(250);
  await read;
  expect(await frame()).toBe(true);
  expect(scene.destroy).not.toHaveBeenCalled();
  engine.stop();
});
