import {afterEach,expect,it,vi} from 'vitest';
import {initiativeEntries,roundPresentation} from '../features/map/arcane-initiative.js';
import {makeJewelDice} from '../src/features/dice/initiative/jewel-dice.js';
import {makeDice} from '../src/features/dice/initiative/dice.js';

vi.mock('../src/features/dice/initiative/jewel-dice.js',()=>({makeJewelDice:vi.fn()}));
vi.mock('../src/features/dice/initiative/dice.js',()=>({makeDice:vi.fn()}));

const fight={id:'village',status:'active',phase:'movement',round_number:2,active_actor_id:'a'};
const actors=[
  {id:'a',side:'heroes',source_type:'character',name_snapshot:'Astrid',visible_to_players:true},
  {id:'b',side:'heroes',source_type:'npc',name_snapshot:'Ande',visible_to_players:true},
  {id:'c',side:'enemies',source_type:'monster',name_snapshot:'Vakt',visible_to_players:true},
  {id:'d',side:'enemies',source_type:'monster',name_snapshot:'Dold',visible_to_players:false}
];
const rolls=actors.map(({id},i)=>({
  combat_id:fight.id,event_type:'initiative',actor_id:id,round_number:2,
  created_at:new Date(0).toISOString(),player_visible:i!==3,
  details:{rank:i+1,smi:12,die:10-i,total:22-i}
}));

// Exercise the real map presentation and its clock. Only the DOM, canvas
// primitives and the two GPU drivers are replaced.
async function board({gm=false,still=false,init,lobby=false}={}){
  const text=[];
  const gradient=()=>({addColorStop(){}});
  const context={
    clearRect(){text.length=0},fillText(value){text.push(value)},strokeText(){},
    createLinearGradient:gradient,createRadialGradient:gradient,
    setTransform(){},save(){},restore(){},rotate(){},translate(){},scale(){},drawImage(){},
    beginPath(){},closePath(){},rect(){},arc(){},clip(){},lineTo(){},moveTo(){},fill(){},stroke(){}
  };
  function element(tag){
    return {tag,getBoundingClientRect:()=>({width:720,height:720}),dataset:{},children:[],classList:{add(){}},setAttribute(){},getContext:()=>context,
      append(child){this.children.push(child);child.parentElement=this;child.isConnected=true},
      remove(){this.isConnected=false;this.parentElement=null},
      querySelectorAll(type){return this.children.filter(c=>c.tag===type)}};
  }
  const layer={...element('div'),clientWidth:720,clientHeight:720};
  vi.stubGlobal('document',{getElementById:()=>layer,createElement:element,
    querySelector:key=>key==='#combatPage .combat-board'?layer:null});
  vi.stubGlobal('window',Object.assign(new EventTarget(),{visualViewport:Object.assign(new EventTarget(),{scale:1})}));
  vi.stubGlobal('Path2D',class {});
  vi.stubGlobal('Image',class {async decode(){}});
  vi.stubGlobal('devicePixelRatio',1);
  vi.stubGlobal('combatDiceBusy',false);
  vi.stubGlobal('combatPositionDiceLayer',()=>true);
  vi.stubGlobal('combatHideInitiativeLegend',()=>{});
  vi.spyOn(performance,'now').mockReturnValue(0);
  let frame;
  vi.stubGlobal('requestAnimationFrame',cb=>{frame=cb;return 1});
  vi.stubGlobal('cancelAnimationFrame',()=>{frame=null});
  const canvas=element('canvas');
  const gpu={canvas,warm:vi.fn(),detach:vi.fn(()=>canvas.remove()),attach:vi.fn(host=>host.append(canvas)),render:vi.fn(),pose:vi.fn(),
    lost:vi.fn(()=>false),dispose:vi.fn(()=>canvas.remove())};
  makeJewelDice.mockImplementation(init??(async()=>gpu));
  const reveal=vi.fn(),view=roundPresentation(()=>still,reveal);
  // Warm the three stones once, before Play.
  await vi.dynamicImportSettled();
  expect(makeJewelDice).toHaveBeenCalledTimes(still?0:1);
  expect(makeDice).not.toHaveBeenCalled();
  if(lobby){
    window.devicePixelRatio=2;
    view.prepare(actors.filter(a=>a.visible_to_players));
    await vi.dynamicImportSettled();
  }
  const entries=initiativeEntries(fight,actors,rolls,gm,0);
  expect(view.play(fight,entries)).toBe(true);
  await vi.dynamicImportSettled();
  return {view,reveal,gpu,text,stage:layer.children[0],tick:ms=>frame(ms)};
}

afterEach(async()=>{
  window.dispatchEvent(new Event('pagehide'));
  await vi.dynamicImportSettled();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

// Exercise the normal landing with actual pulses between the two samples.
// A 900 ms jump across the whole throw now exercises recovery instead.
function rollToContact(tick){
  for(let i=1;i<=42;i++)tick(1100+i*1000/60);
}

it.each([true,false])('presents the recorded initiative in Pixi with only visible roles (GM %s)',async gm=>{
  const {tick,stage,gpu,view,reveal}=await board({gm});
  tick(1100);
  expect(stage.dataset.renderer).toBe('pixi3d');
  expect(view.waiting(2)).toBe(true);
  expect(reveal).not.toHaveBeenCalled();
  expect(makeDice).not.toHaveBeenCalled();
  const expected=[['player',10],['foe',8],...(gm?[['foe',7]]:[]),['npc',9]];
  const rows=gpu.attach.mock.calls.at(-1)[1];
  expect(rows.map(row=>[row.role,row.die])).toEqual(expected);
  rollToContact(tick);
  gpu.pose.mockClear();
  tick(2000);
  const faces=gpu.pose.mock.calls.map(([i,die])=>[i,die]).sort(([a],[b])=>a-b);
  expect(faces).toEqual(expected.map(([,die],i)=>[i,die]));
  const landed=gpu.render.mock.calls.length;
  tick(2040);tick(2100);
  expect(gpu.render).toHaveBeenCalledTimes(landed);
  tick(3500);tick(3600);
  expect(gpu.render).toHaveBeenCalledTimes(landed+1);
  expect(view.waiting(2)).toBe(false);
  expect(stage.children[0].textContent.includes('Dold')).toBe(gm);
  view.stop();
  expect(reveal).toHaveBeenCalledExactlyOnceWith(2);
  expect(gpu.detach).toHaveBeenCalledOnce();
  expect(gpu.dispose).not.toHaveBeenCalled();
  expect(gpu.canvas.parentElement).toBeNull();
  expect(view.play({...fight,round_number:3},rows.slice(0,2))).toBe(true);
  await vi.dynamicImportSettled();
  tick(1100);
  expect(makeJewelDice).toHaveBeenCalledOnce();
  expect(gpu.warm).toHaveBeenCalledOnce();
  expect(gpu.attach).toHaveBeenCalledTimes(2);
  view.suspend();
  await vi.dynamicImportSettled();
  expect(gpu.dispose).toHaveBeenCalledOnce();
});

it('warms only the eligible finishes at the actual motion size before Play and never takes a live canvas',async()=>{
  const {view,gpu}=await board({lobby:true});
  expect(gpu.warm.mock.calls).toEqual([[],[['player','foe','npc'],1440]]);
  const [,entries,side]=gpu.attach.mock.lastCall;
  expect(gpu.warm.mock.lastCall).toEqual([entries.map(e=>e.role),side]);
  expect(gpu.warm.mock.invocationCallOrder.at(-1)).toBeLessThan(gpu.attach.mock.invocationCallOrder[0]);
  view.prepare(actors.slice(0,1));
  await vi.dynamicImportSettled();
  expect(gpu.warm).toHaveBeenCalledTimes(2);
  expect(makeJewelDice).toHaveBeenCalledOnce();
  view.suspend();
});

it.each(['init','lost','pose','render'])('keeps the faces and original clock on GPU failure (%s)',async failure=>{
  const init=failure==='init'?async()=>{throw Error('WebGL 2 unavailable')}:undefined;
  const {tick,stage,gpu,view,reveal,text}=await board({init});
  tick(1100);
  if(failure!=='init')expect(stage.dataset.renderer).toBe('pixi3d');
  rollToContact(tick);
  if(failure==='lost')gpu.lost.mockReturnValue(true);
  if(failure==='pose')gpu.pose.mockImplementationOnce(()=>null).mockImplementationOnce(()=>{throw Error('Invalid pose')});
  if(failure==='render')gpu.render.mockImplementationOnce(()=>{throw Error('WebGL lost')});
  tick(2000);
  expect(stage.dataset.renderer).toBe('fallback');
  expect(text).toEqual(expect.arrayContaining(['10','9','8']));
  expect(reveal).not.toHaveBeenCalled();
  expect(gpu.canvas.parentElement).toBeFalsy();
  tick(3500);
  expect(reveal).toHaveBeenCalledExactlyOnceWith(2);
  expect(makeDice).not.toHaveBeenCalled();
  view.stop();
  await vi.dynamicImportSettled();
  expect(gpu.dispose).toHaveBeenCalledTimes(failure==='init'?0:1);
});

it.each(['skip','timeout'])('disposes late renderers without switching a roll to 3D (%s)',async reason=>{
  const pending=Promise.withResolvers();
  const {tick,view,reveal,gpu,stage,text}=await board({init:()=>pending.promise});
  tick(350);
  expect(makeJewelDice).toHaveBeenCalledOnce();
  if(reason==='skip')window.dispatchEvent(new Event('click'));
  else tick(1100);
  pending.resolve(gpu);
  await vi.dynamicImportSettled();
  if(reason==='timeout'){
    rollToContact(tick);
    tick(2000);
    expect(text).toEqual(expect.arrayContaining(['10','9','8']));
    tick(3500);
    view.stop();
  }
  expect(stage.isConnected).toBe(false);
  expect(gpu.attach.mock.calls.some(([host])=>host===stage)).toBe(false);
  view.suspend();
  await vi.dynamicImportSettled();
  expect(gpu.dispose).toHaveBeenCalledOnce();
  expect(reveal).toHaveBeenCalledExactlyOnceWith(2);
  expect(makeDice).not.toHaveBeenCalled();
});

it('reveals the order without allocating either 3D renderer for reduced motion',async()=>{
  const {tick,view,reveal}=await board({still:true});
  tick(16);
  expect(reveal).toHaveBeenCalledExactlyOnceWith(2);
  expect(makeJewelDice).not.toHaveBeenCalled();
  expect(makeDice).not.toHaveBeenCalled();
  view.stop();
});

it('keeps a public attack replay independent of the Pixi initiative layer',async()=>{
  const {gpu,view,stage,tick}=await board();
  tick(1100);
  const {prepareReplay,replayDice}=await import('../src/features/dice/initiative/scene.js');
  const canvas=document.createElement('canvas'),replay=vi.fn();
  makeDice.mockResolvedValue({canvas,replay,lost:()=>false,dispose:vi.fn(),attach:host=>host.append(canvas)});
  await prepareReplay();
  const host=document.createElement('div'),dice=[{type:'d20',value:16,base:'#24543d'}];
  host.isConnected=true;
  const stop=replayDice(host,dice,false,0,true);
  expect(replay).toHaveBeenLastCalledWith(dice,245,false);
  expect(gpu.canvas.parentElement).toBe(stage);
  view.stop();
  expect(canvas.parentElement).toBe(host);
  stop();
  expect(canvas.parentElement).toBeNull();
});

it('releases a renderer that finishes loading after the map was suspended',async()=>{
  const pending=Promise.withResolvers();
  const {view,gpu,stage}=await board({init:()=>pending.promise});
  view.suspend();
  await vi.dynamicImportSettled();
  pending.resolve(gpu);
  await vi.dynamicImportSettled();
  expect(stage.isConnected).toBe(false);
  expect(gpu.warm).not.toHaveBeenCalled();
  expect(gpu.attach).not.toHaveBeenCalled();
  expect(gpu.dispose).toHaveBeenCalledOnce();
});

it('does not skip alternate animation frames at a 60 Hz cadence',async()=>{
  const {tick,gpu,view}=await board();
  for(let i=0;i<30;i++)tick(1100+i*1000/60);
  expect(gpu.render).toHaveBeenCalledTimes(30);
  view.stop();
});

it('warms a fresh layer on resume without opening another stage or replaying a roll',async()=>{
  const {view,gpu,stage,reveal}=await board();
  view.suspend();
  await vi.dynamicImportSettled();
  expect(gpu.dispose).toHaveBeenCalledOnce();
  view.prepare();view.prepare();
  await vi.dynamicImportSettled();
  expect(makeJewelDice).toHaveBeenCalledTimes(2);
  expect(gpu.warm).toHaveBeenCalledTimes(2);
  expect(gpu.attach).toHaveBeenCalledOnce();
  expect(stage.isConnected).toBe(false);
  expect(reveal).toHaveBeenCalledOnce();
  view.suspend();
});

it('keeps the first 3D throw visible after startup stalls with the original reveal deadline',async()=>{
  const {tick,view,gpu,reveal}=await board();
  window.aleaAudio={play:vi.fn()};
  tick(100);
  tick(1350); // 1.25 s without a pulse across the start of the throw
  expect(gpu.pose.mock.lastCall[2]).toBeCloseTo(.05);
  tick(1650);
  expect(gpu.pose.mock.lastCall[2]).toBeLessThan(.2);
  tick(2000);
  expect(gpu.pose.mock.lastCall[2]).toBeLessThan(.78);
  expect(window.aleaAudio.play.mock.calls).toEqual([['dice.roll']]);
  tick(2300);
  expect(gpu.render).toHaveBeenLastCalledWith(1728,true);
  expect(window.aleaAudio.play.mock.calls).toEqual([['dice.roll'],['dice.land']]);
  tick(2750);
  expect(reveal).not.toHaveBeenCalled();
  tick(2800);
  expect(reveal).toHaveBeenCalledExactlyOnceWith(2);
  view.stop();
});

it('does not hold the sidebar if the whole throw was blocked',async()=>{
  const {tick,view,reveal}=await board();
  tick(1100);tick(2800);
  expect(reveal).toHaveBeenCalledExactlyOnceWith(2);
  expect(view.waiting(2)).toBe(false);
  view.stop();
});

it('sharpens held results on pinch without replaying the roll, audio or reveal',async()=>{
  const {tick,view,reveal,gpu,stage}=await board();
  window.aleaAudio={play:vi.fn()};
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
  try{
    tick(1100);
    expect(gpu.render).toHaveBeenLastCalledWith(1080,false);
    rollToContact(tick);
    tick(2000);
    expect(gpu.render).toHaveBeenLastCalledWith(1728,true);
    gpu.pose.mockClear();
    tick(2100);
    expect(gpu.pose).not.toHaveBeenCalled();
    tick(2800);
    expect(gpu.render).toHaveBeenLastCalledWith(1080,false);
    tick(3800);
    expect(gpu.render).toHaveBeenLastCalledWith(2160,true);
    gpu.render.mockClear();
    const zoom=scale=>{
      window.visualViewport.scale=scale;
      window.visualViewport.dispatchEvent(new Event('resize'));
      vi.advanceTimersByTime(100);
    };
    zoom(3);
    zoom(3);
    expect(gpu.render).toHaveBeenCalledExactlyOnceWith(4320,true);
    expect(stage.querySelectorAll('canvas')[0].width).toBe(2160);
    expect(gpu.attach).toHaveBeenCalledOnce();
    expect(reveal).toHaveBeenCalledExactlyOnceWith(2);
    expect(window.aleaAudio.play.mock.calls).toEqual([['dice.roll'],['dice.land']]);
    view.stop();
    zoom(1);
    expect(gpu.render).toHaveBeenCalledOnce();
  }finally{vi.useRealTimers()}
});
