import {afterEach,expect,it,vi} from 'vitest';
import {pixiBoard,viewport} from '../features/map/prometheus/pixi-board.js';
import {observer} from '../features/map/prometheus/events.js';
import {presets} from '../features/map/prometheus/quality.js';

afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});
const flush=()=>vi.advanceTimersByTimeAsync(0);
function fixture(createScene){
  vi.useFakeTimers();
  let tick;
  vi.stubGlobal('requestAnimationFrame',fn=>{tick=fn;return 7;});
  vi.stubGlobal('cancelAnimationFrame',id=>{if(id===7)tick=null;});
  vi.stubGlobal('CSS',{escape:s=>s});
  function element(){
    return {isConnected:true,style:{opacity:'.85'},dataset:{},children:[],
      append(el){this.children.push(el);el.parentNode=this;},
      remove(){this.parentNode.children=this.parentNode.children.filter(el=>el!==this);this.isConnected=false;},
      closest(){},querySelector(){},getAttribute(k){return this[k];},setAttribute(k,v){this[k]=String(v);}};
  }
  vi.stubGlobal('document',{hidden:false,createElementNS:element});
  const a={id:'a',source_type:'character',side:'heroes',status:'active',visible_to_players:true,
    name_snapshot:'Astrid Eldhjärta',q:0,r:0,current_kp:9};
  const b={id:'b',source_type:'monster',side:'enemies',status:'active',visible_to_players:true,
    name_snapshot:'Skelettvakt 2',q:1,r:0,current_kp:7};
  const map=element(),visuals={};
  map.contains=v=>Object.values(visuals).includes(v);
  map.querySelector=selector=>visuals[selector.match(/data-token-id="(.*?)"/)?.[1]];
  function replace(){
    for(const c of [a,b]){
      const node=element();
      node.dataset={size:50,x:c.q*50*Math.sqrt(3),y:0};
      if(visuals[c.id])visuals[c.id].isConnected=false;
      visuals[c.id]=node;
    }
  }
  replace();
  const s={viewer:'p',fight:{id:'f',campaign_id:'game',round_number:1,active_actor_id:'a'},
    root:{querySelector:()=>map},enabled:true,motion:true,actors:[a,b],actions:[]};
  const scene={canvas:element(),name:'WebGPU',draw:vi.fn(items=>items),destroy:vi.fn()};
  const clock={begin:vi.fn(()=>42),contact:vi.fn()},resume=vi.fn(),onFallback=vi.fn();
  const magic={idleActors:()=>[],share:vi.fn()};
  const open=vi.fn(createScene||(()=>Promise.resolve(scene)));
  const board=pixiBoard({view:()=>s,mode:'high3d',createScene:open,clock,meter:{},loadout:()=> 'right-dual',
    magic,onFallback,resume});
  function attack(){
    const read=observer();read(s);
    s.actions=[{id:'one',combat_id:'f',round_number:1,action_type:'attack',player_visible:true,
      combatant_id:'a',target_combatant_id:'b',status:'resolved',
      result:{resolution_id:'roll',weapon_name:'Dödsbringaren',weapon_key:'one',attack_mode:'melee',
        success:false,outcome:'fail',awaiting_parry:false,hit_resolved:true}}];
    return board.attack(s,read(s),'right-dual');
  }
  function frame(ms=0){const fn=tick;tick=null;fn(performance.now()+ms);}
  return {s,a,b,map,visuals,board,frame,scene,open,clock,resume,onFallback,attack,replace};
}

it('keeps the previous token until a frame is submitted, restores opacity and never changes hit tests',async()=>{
  const {s,board,map,scene,visuals,frame}=fixture();
  board.sync(s);await flush();
  scene.draw.mockReturnValueOnce([]);
  frame();expect(visuals.a.style.opacity).toBe('.85');
  board.sync(s);frame();
  expect(map.children).toHaveLength(1);
  expect(map.children[0].style.pointerEvents).toBe('none');
  expect(visuals.a.style.opacity).toBe('0');
  board.stop();board.stop();
  expect(map.children).toHaveLength(0);
  expect(visuals.a.style.opacity).toBe('.85');
  expect(scene.destroy).toHaveBeenCalledOnce();
});

it('accepts a confirmed swing on replacement nodes and emits contact once on a submitted frame',async()=>{
  const {s,board,frame,replace,scene,attack,clock}=fixture();
  board.sync(s);await flush();frame();
  replace();board.sync(s);
  expect(attack()).toBe(true);
  scene.draw.mockReturnValueOnce(null);
  frame(820);
  expect(clock.contact).not.toHaveBeenCalled();
  board.sync(s);frame(861);
  expect(clock.contact).toHaveBeenCalledWith(42);
  expect(scene.draw.mock.lastCall[0].find(p=>p.model==='astrid').t).toBe(1.343);
  board.sync(s);frame(990);
  expect(clock.contact).toHaveBeenCalledOnce();
  board.stop();
});

it('drops hidden, moving and reserved actors, and never replays an invalidated resolution',async()=>{
  const {board,s,frame,map,b,visuals,attack,clock,scene}=fixture();
  board.sync(s);await flush();frame();attack();
  b.visible_to_players=false;board.sync(s);
  expect(map.children).toHaveLength(0);
  b.visible_to_players=true;b.state={in_reserve:true};
  board.sync(s);frame(870);expect(map.children).toHaveLength(0);
  b.state={};visuals.b.closest=()=>true;board.sync(s);frame(900);
  expect(map.children).toHaveLength(0);
  visuals.b.closest=()=>null;board.sync(s);frame(940);
  expect(scene.draw.mock.lastCall[0].every(p=>!p.t)).toBe(true);
  expect(clock.contact).not.toHaveBeenCalled();
  s.enabled=false;board.sync(s);
  expect(map.children).toHaveLength(0);
});

it('disposes late initialization after changing viewer, without attaching to the new board',async()=>{
  const pending=[];
  const {s,open,board,scene,map}=fixture(()=>new Promise(resolve=>pending.push(resolve)));
  board.sync(s);s.viewer='other';board.sync(s);
  expect(open.mock.calls[0][0].signal.aborted).toBe(true);
  pending[0](scene);await flush();
  expect(scene.destroy).toHaveBeenCalledOnce();
  expect(map.children).toHaveLength(0);
  board.configure('flat');
  expect(board.sync(s)).toBe(false);
  pending[1](scene);await flush();
  expect(scene.destroy).toHaveBeenCalledTimes(2);
  expect(scene.draw).not.toHaveBeenCalled();
});

it('retries WebGL2 only once after device loss and hands control back if both paths fail',async()=>{
  const {board,s,frame,map,open,resume,onFallback}=fixture();
  board.sync(s);await flush();frame();
  const old=open.mock.calls[0][0];
  old.lost();await flush();old.lost();
  expect(map.children).toHaveLength(0);
  expect(open.mock.calls.map(([p])=>p.backend)).toEqual(['webgpu','webgl']);
  open.mock.calls[1][0].lost();
  expect(resume).toHaveBeenCalledOnce();
  expect(onFallback).toHaveBeenCalledWith('pixi');
  expect(board.sync(s)).toBe(false);
  board.configure('high3d');expect(board.sync(s)).toBe(true);
  board.stop();
});

it('respects disabled motion and bounds both dimensions in all four profiles',()=>{
  const {board,s,open}=fixture();
  s.motion=false;expect(board.sync(s)).toBe(false);
  expect(open).not.toHaveBeenCalled();
  for(const profile of Object.values(presets).filter(p=>p.pixi)){
    const r=viewport([{x:0,y:0,r:1},{x:5100,y:3100,r:1}],profile.pixi);
    expect(Math.max(r.w,r.h)).toBe(profile.pixi.limit);
    expect(r.cx).toBe(2550);
  }
});
