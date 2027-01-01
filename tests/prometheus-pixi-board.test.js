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
      append(...nodes){for(const el of nodes){this.children.push(el);el.parentNode=this;}},
      insertBefore(el){this.append(el);},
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
      node.parentNode=element();visuals[c.id]=node;
    }
  }
  replace();
  const s={viewer:'p',fight:{id:'f',campaign_id:'game',round_number:1,active_actor_id:'a'},
    root:{querySelector:()=>map},enabled:true,motion:true,actors:[a,b],actions:[]};
  const scene={canvas:element(),name:'WebGPU',draw:vi.fn(items=>items),destroy:vi.fn()};
  const clock={begin:vi.fn(()=>42),contact:vi.fn()},resume=vi.fn(),onFallback=vi.fn();
  const land=vi.fn(),meter={sceneSample:vi.fn(phase=>({phase})),sceneFrame:vi.fn()};
  const magic={idleActors:()=>[],share:vi.fn()};
  const open=vi.fn(createScene||(()=>Promise.resolve(scene)));
  const board=pixiBoard({view:()=>s,mode:'high3d',createScene:open,clock,land,meter,loadout:()=> 'right-dual',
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
  return {s,a,b,map,land,meter,visuals,board,frame,scene,open,clock,resume,onFallback,attack,replace,magic};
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

it.each([false,true])('keeps Lyra’s preparing root visible through rebind and restores the token on 3D failure (face %s)',async(hasFace)=>{
  const {s,a,board,frame,scene,magic,visuals,replace}=fixture();
  a.name_snapshot='Lyra Gråväv';
  magic.idleActors=()=>[{id:a.id,visual:visuals.a,model:'lyra',data:{},angle:0}];
  const caster=()=>{
    const root=visuals.a,face=hasFace?{style:{opacity:'.72'}}:null;
    Object.assign(root.dataset,{icarus:'ground',preparing:'1'});
    root.querySelector=selector=>selector==='[data-face]'?face:
      !hasFace&&selector.includes('.combat-miniature')?{className:'combat-miniature'}:null;
    return {root,face};
  };
  const first=caster();
  board.sync(s);await flush();
  expect(first.root.dataset.prometheusPainted).toBeUndefined();
  frame();
  expect(first.root.style.opacity).toBe('.85');
  expect(first.root.dataset.prometheusPainted).toBe('1');
  if(hasFace)expect(first.face.style.opacity).toBe('0');
  replace();
  const next=caster();
  board.sync(s);
  expect(first.root.dataset.prometheusPainted).toBeUndefined();
  if(hasFace)expect(first.face.style.opacity).toBe('.72');
  expect(next.root.style.opacity).toBe('.85');
  expect(next.root.dataset.prometheusPainted).toBe('1');
  if(hasFace)expect(next.face.style.opacity).toBe('0');
  scene.draw.mockImplementationOnce(()=>{throw Error('lost');});
  frame(30);
  expect(next.root.dataset.prometheusPainted).toBeUndefined();
  expect(next.root.style.opacity).toBe('.85');
  if(hasFace)expect(next.face.style.opacity).toBe('.72');
  board.stop();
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

it('skips the camera under pressure without losing a confirmed hit or replacing its pose',async()=>{
  const {s,board,frame,map,scene,meter,attack,clock,visuals,replace}=fixture();
  meter.sceneNote=vi.fn();
  meter.sceneSample=vi.fn(phase=>({phase,start:performance.now()}));
  meter.stage=vi.fn();
  let busy=false;
  scene.canDraw=()=>!busy;
  board.sync(s);await flush();frame();
  expect(meter.stage.mock.calls.map(row=>row[0])).toEqual(['cast','camera','draw','projection']);
  expect(attack()).toBe(true);
  busy=true;
  meter.stage.mockClear();
  replace();
  frame(810);frame(827);
  expect(meter.stage.mock.calls.map(row=>row[0])).toEqual(['cast','cast']);
  expect(meter.sceneNote.mock.calls).toEqual([['queue'],['queue']]);
  expect(map.children[0].children).toContain(scene.canvas);
  expect(visuals.a.style.opacity).toBe('0');
  expect(scene.draw).toHaveBeenCalledOnce();
  expect(meter.sceneFrame).toHaveBeenCalledOnce();
  expect(clock.contact).not.toHaveBeenCalled();
  busy=false;
  frame(845);frame(865);
  expect(clock.contact).toHaveBeenCalledOnce();
  expect(scene.draw.mock.calls[1][0].find(p=>p.model==='astrid').t).toBe(1.343);
  board.stop();
});

it('releases a revoked actor while the GPU is blocked even without an explicit redraw',async()=>{
  const {s,b,board,frame,map,scene,visuals}=fixture();
  board.sync(s);await flush();frame();
  expect(visuals.b.style.opacity).toBe('0');
  b.visible_to_players=false;
  scene.canDraw=()=>false;
  frame(20);
  expect(map.children).toHaveLength(0);
  expect(visuals.b.style.opacity).toBe('.85');
  expect(scene.draw).toHaveBeenCalledOnce();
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

it('respects disabled motion and both profile and device limits on large maps',()=>{
  const {board,s,open}=fixture();
  s.motion=false;expect(board.sync(s)).toBe(false);
  expect(open).not.toHaveBeenCalled();
  for(const profile of Object.values(presets).filter(p=>p.pixi)){
    for(const [x,y] of [[5100,3100],[3100,5100]]){
      const items=[{x:0,y:0,r:1},{x,y,r:1}];
      const r=viewport(items,profile.pixi,16384);
      expect(Math.max(r.w,r.h)).toBe(profile.pixi.astridMax?16384:profile.pixi.limit);
      expect(r.cx).toBe(x/2);
      expect(r.cy).toBe(y/2);
      const small=viewport(items,profile.pixi,1024);
      expect(Math.max(small.w,small.h)).toBe(1024);
    }
  }
});

async function defeat(incoming,delay=false){
  const setup=fixture();
  const {s,a,b,board,frame,replace}=setup;
  const source=incoming?b:a,target=incoming?a:b;
  s.fight.active_actor_id=source.id;
  const read=observer();read(s);
  board.sync(s);board.fall(s);await flush();frame();
  const kp=target.current_kp;
  target.current_kp=0;target.status='dead';
  if(delay){
    frame(40);frame(120);
    expect(board.has(a,b)).toBe(true);
    expect(setup.visuals[target.id].style.opacity).toBe('0');
    expect(setup.scene.draw.mock.lastCall[0].find(p=>p.id===target.id)?.kind).toBe('miss');
    expect(target).toMatchObject({status:'dead',current_kp:0});
    expect(setup.map.children.some(c=>c.dataset.prometheusCoin)).toBe(false);
  }
  s.actions=[{id:'one',combat_id:'f',round_number:1,action_type:'attack',player_visible:true,
    combatant_id:source.id,target_combatant_id:target.id,status:'resolved',
    result:{resolution_id:'roll',weapon_name:incoming?'Kortsvärd':'Dödsbringaren',weapon_key:'one',
      attack_mode:'melee',success:true,outcome:'success',parry_decision:'unavailable',awaiting_parry:false,
      hit_resolved:true,damage:{kp_before:kp,kp_after:0,defeated:true,net_damage:kp}}}];
  replace();board.sync(s);
  if(delay)frame(200);
  return {...setup,target,cue:read(s)};
}

it.each([false,true])('preserves both models across frames between the damage save and the attack receipt, incoming=%s',async incoming=>{
  const {s,cue,board,frame,scene,land,clock}=await defeat(incoming,true);
  expect(board.attack(s,cue,'right-dual')).toBe(true);
  board.fall(s);
  frame(810);
  expect(scene.draw.mock.lastCall[0].find(p=>p.target)).toMatchObject({kind:'down',t:1.3});
  frame(2500);frame(3400);
  expect(clock.contact).toHaveBeenCalledOnce();
  expect(land).toHaveBeenCalledOnce();
  board.stop();
});

it.each([false,true])('keeps both actors on the scene through the fall, replaces the SVG and lands once, incoming=%s',async incoming=>{
  const {s,cue,target,board,frame,scene,replace,clock,meter,land,visuals,map}=await defeat(incoming);
  expect(board.attack(s,cue,'right-dual')).toBe(true);
  board.fall(s);
  frame(810);
  expect(clock.contact).toHaveBeenCalledOnce();
  const items=scene.draw.mock.lastCall[0];
  expect(items).toHaveLength(2);
  expect(items.find(p=>p.target)).toMatchObject({id:target.id,kind:'down',t:1.3,incoming});
  expect(meter.sceneFrame.mock.lastCall[0].phase).toBe('duel');
  expect(visuals[target.id].style.opacity).toBe('0');
  expect(map.children.filter(c=>c.dataset.prometheusCoin)).toHaveLength(1);
  replace();board.sync(s);frame(1840);
  expect(land).not.toHaveBeenCalled();
  expect(map.children.filter(c=>c.dataset.prometheusCoin)).toHaveLength(1);
  const transform=map.children.find(c=>c.dataset.prometheusCoin).getAttribute('transform');
  meter.sceneEvent=vi.fn();
  replace();board.sync(s);
  expect(meter.sceneEvent).toHaveBeenCalledWith('rebind');
  scene.draw.mockReturnValueOnce(null);
  frame(2100);
  expect(map.children.some(c=>c.children.includes(scene.canvas))).toBe(true);
  expect(map.children.find(c=>c.dataset.prometheusCoin).getAttribute('transform')).toBe(transform);
  expect(visuals[target.id].style.opacity).toBe('0');
  expect(land).not.toHaveBeenCalled();
  frame(2440);frame(2580);
  expect(visuals[target.id].style.opacity).toBe('1');
  expect(land).toHaveBeenCalledOnce();
  expect(clock.contact).toHaveBeenCalledOnce();
  frame(3290);
  expect(map.children.filter(c=>c.dataset.prometheusCoin)).toHaveLength(0);
  expect(visuals[target.id].style.opacity).toBe('.85');
  board.stop();
});

it.each([false,true])('checks discovery before a duel and while waiting on GPU, incoming=%s',async incoming=>{
  const {s,cue,target,board,frame,scene,land,map}=await defeat(incoming);
  s.cameraVisible=p=>p.id!==target.id;
  expect(board.attack(s,cue,'right-dual')).toBe(false);
  s.cameraVisible=()=>true;
  expect(board.attack(s,cue,'right-dual')).toBe(true);
  frame(2010);
  expect(map.children.some(c=>c.dataset.prometheusCoin)).toBe(true);
  scene.canDraw=()=>false;
  s.cameraVisible=p=>p.id!==target.id;
  frame(2100);
  expect(map.children.some(c=>c.dataset.prometheusCoin)).toBe(false);
  scene.canDraw=()=>true;
  s.cameraVisible=()=>true;
  board.sync(s);frame(2480);
  expect(land).not.toHaveBeenCalled();
  board.stop();
});

it.each([
  ['Evalin Hugger','evalin',1,1560,1560*1.21/2.58],
  ['Evalin Hugger','evalin',42,1560,1560*1.33/2.58],
  ['Lyra Gråväv','lyra','strike',2350,1460*1.18/2.52],
  ['Lyra Gråväv','lyra','fire',2350,2880/2.06],
  ['Eldsalamander','fire',3,1480,1480*1.36/3]
])('uses the %s clip for guard contact without another attack or impact clock',async(name,model,clip,end,contact)=>{
  const {s,a,b,map,board,frame,scene,magic,visuals,land,clock,replace}=fixture();
  a.name_snapshot=name;
  if(model==='fire')Object.assign(a,{source_type:'npc',state:{summon_template_key:'eldsalamander_frammanad'}});
  b.weapons=[{name:'Kortsvärd'}];
  let cue;
  magic.idleActors=()=>[{id:a.id,visual:visuals.a,model,cue,data:{},angle:0}];
  board.sync(s);board.fall(s);await flush();frame();
  b.status='dead';b.current_kp=0;
  frame(60);
  expect(scene.draw.mock.lastCall[0].find(p=>p.id===b.id)?.kind).toBe('miss');
  replace();board.sync(s);
  cue={rowId:'roll',source:a.id,target:b.id,angle:Math.PI/2,start:performance.now(),end:performance.now()+end,clip,success:true};
  s.actions=[{id:'roll',player_visible:true,combatant_id:a.id,target_combatant_id:b.id,status:'resolved',
    result:{hit_location:{key:'head'}}}];
  board.fall(s);frame(contact);
  const items=scene.draw.mock.lastCall[0];
  const guard=items.find(p=>p.id===b.id);
  expect(guard).toMatchObject({kind:'down',target:true,hitZone:'head'});
  expect(guard.t).toBeCloseTo(1.3);
  expect(guard.angle).toBeCloseTo(-Math.PI/2);
  expect(items.find(p=>p.id===a.id).angle).toBeCloseTo(Math.PI/2);
  expect(items.find(p=>p.id===a.id).cue).toBe(cue);
  expect(clock.begin).not.toHaveBeenCalled();
  cue=null;
  replace();board.sync(s);board.fall(s);
  frame(contact+1300);
  expect(map.children.filter(c=>c.dataset.prometheusCoin)).toHaveLength(1);
  expect(land).not.toHaveBeenCalled();
  frame(contact+1650);frame(contact+1780);
  expect(land).toHaveBeenCalledOnce();
  board.fall(s);frame(contact+2500);
  expect(map.children.filter(c=>c.dataset.prometheusCoin)).toHaveLength(0);
  expect(land).toHaveBeenCalledOnce();
  board.stop();
});

it('keeps the final rig for a lone guard even without a recognised attacker',async()=>{
  const {s,a,b,map,board,frame,scene,land,replace}=fixture();
  a.name_snapshot='Other';
  b.weapons=[{name:'Kortsvärd'}];
  board.sync(s);board.fall(s);await flush();frame();
  b.status='dead';b.current_kp=0;
  replace();board.sync(s);board.fall(s);frame(400);
  expect(scene.draw.mock.lastCall[0]).toMatchObject([{id:b.id,kind:'down',target:true}]);
  replace();board.sync(s);board.fall(s);frame(1250);frame(1700);
  expect(land).toHaveBeenCalledOnce();
  frame(2500);
  expect(map.children.some(c=>c.dataset.prometheusCoin)).toBe(false);
  board.stop();
});

it('consumes a late resolution when the board has already shown the same death',async()=>{
  const {s,b,map,board,frame,land,replace}=fixture();
  const read=observer();read(s);
  board.sync(s);board.fall(s);await flush();frame();
  b.status='dead';b.current_kp=0;
  replace();board.sync(s);board.fall(s);frame(1200);
  s.actions=[{id:'one',combat_id:'f',round_number:1,action_type:'attack',player_visible:true,
    combatant_id:'a',target_combatant_id:'b',status:'resolved',
    result:{resolution_id:'late',weapon_name:'Dödsbringaren',weapon_key:'one',
      attack_mode:'melee',success:true,outcome:'success',parry_decision:'unavailable',awaiting_parry:false,
      hit_resolved:true,damage:{kp_before:7,kp_after:0,defeated:true,net_damage:7}}}];
  const late=read(s);
  expect(late.kind).toBe('down');
  expect(board.attack(s,late,'right-dual')).toBe(false);
  frame(1700);frame(2500);board.sync(s);board.fall(s);frame(3000);
  expect(map.children.filter(c=>c.dataset.prometheusCoin)).toHaveLength(0);
  expect(land).toHaveBeenCalledOnce();
  board.stop();
});

it.each(['join','hidden','disabled','reserved','undiscovered','revoked','moved','turn','round'])(
  'does not play or replay a guard death after %s',async reason=>{
    const {s,b,board,frame,map,land,replace}=fixture();
    board.sync(s);if(reason!=='join')board.fall(s);
    await flush();frame();
    b.status='dead';b.current_kp=0;
    if(reason==='moved')b.q++;
    if(reason==='turn')s.fight.active_actor_id='other';
    if(reason==='round')s.fight.round_number++;
    replace();board.sync(s);
    if(reason==='reserved')b.state={in_reserve:true};
    if(reason==='hidden')document.hidden=true;
    if(reason==='disabled')s.motion=false;
    if(reason==='undiscovered')s.cameraVisible=()=>false;
    board.fall(s);
    if(reason==='revoked'){
      frame(300);expect(map.children.some(c=>c.dataset.prometheusCoin)).toBe(true);
      s.cameraVisible=()=>false;frame(500);
    }
    b.state={};document.hidden=false;s.motion=true;s.cameraVisible=()=>true;
    board.sync(s);board.fall(s);frame(1800);
    expect(map.children.some(c=>c.dataset.prometheusCoin)).toBe(false);
    expect(land).not.toHaveBeenCalled();
    board.stop();
  });

it.each(['discovery','timeout','reserve','cell'])('drops an unconfirmed pose on %s and never invents a landing',async reason=>{
  const {s,b,board,frame,map,land,visuals}=fixture();
  board.sync(s);board.fall(s);await flush();frame();
  b.status='dead';b.current_kp=0;
  frame(30);
  expect(visuals.b.style.opacity).toBe('0');
  if(reason==='discovery')s.cameraVisible=p=>p.id!==b.id;
  if(reason==='reserve')b.state={in_reserve:true};
  if(reason==='cell')b.q++;
  frame(reason==='timeout'?5100:60);
  expect(visuals.b.style.opacity).toBe('.85');
  expect(map.children.some(c=>c.dataset.prometheusCoin)).toBe(false);
  expect(land).not.toHaveBeenCalled();
  board.stop();
});

it('keeps the existing scene during route preview, accepts no strikes and releases it on exit',async()=>{
  const {s,board,frame,scene,open,clock,visuals,attack}=fixture();
  board.sync(s);await flush();frame();
  s.enabled=false;s.planning=true;
  visuals.a.dataset.x=40;
  expect(board.sync(s)).toBe(true);
  frame(30);
  expect(scene.draw.mock.lastCall[0].find(p=>p.id==='a').x).toBe(40);
  expect(attack()).toBe(false);
  expect(clock.begin).not.toHaveBeenCalled();
  s.planning=false;s.enabled=true;visuals.a.dataset.x=0;
  board.sync(s);frame(60);
  expect(open).toHaveBeenCalledOnce();
  expect(scene.destroy).not.toHaveBeenCalled();
  s.enabled=false;
  expect(board.sync(s)).toBe(false);
  expect(scene.destroy).toHaveBeenCalledOnce();
});

it('projects a dragged route in map coordinates and records a busy queue without inventing frames',async()=>{
  const {s,board,map,frame,scene,visuals,meter}=fixture();
  meter.sceneNote=vi.fn();
  vi.stubGlobal('DOMPoint',class{
    constructor(x,y){this.x=x;this.y=y;}
    matrixTransform({dx,dy}){return {x:this.x+dx,y:this.y+dy};}
  });
  s.enabled=false;s.planning=true;
  visuals.a.closest=selector=>selector.includes('.movement-planning[transform]')?{}:null;
  map.getCTM=()=>({inverse:()=>({multiply:m=>m})});
  visuals.a.getCTM=()=>({dx:33,dy:-27});
  scene.draw.mockReturnValueOnce(null);
  board.sync(s);await flush();frame();
  expect(meter.sceneNote).toHaveBeenCalledWith('queue');
  expect(meter.sceneFrame).not.toHaveBeenCalled();
  frame(30);
  expect(scene.draw.mock.lastCall[0].find(p=>p.id==='a')).toMatchObject({x:33,y:-27,moving:true});
  expect(meter.sceneFrame.mock.lastCall[0].phase).toBe('action');
  board.stop();
});

it('keeps the submitted picture when a route preview changes anchors, but rejects an unrelated move',async()=>{
  const {s,board,frame,scene,visuals,replace,a}=fixture();
  board.sync(s);await flush();frame();
  s.enabled=false;s.planning=true;
  replace();visuals.a.dataset.x=80;
  board.sync(s);
  expect(visuals.a.style.opacity).toBe('0');
  frame(30);
  expect(scene.draw.mock.lastCall[0].find(p=>p.id==='a').x).toBe(80);
  s.planning=false;s.enabled=true;
  replace();board.sync(s);
  expect(visuals.a.style.opacity).toBe('0');
  a.q=4;s.enabled=false;s.planning=true;
  replace();board.sync(s);
  expect(visuals.a.style.opacity).toBe('.85');
  board.stop();
});

it('keeps scheduled frames when another RAF callback redraws first for 1.87 seconds',async()=>{
  const {s,board,scene}=fixture();
  // Browsers take a snapshot of callback handles at the start of a frame.
  // A new handle created by an earlier callback waits for the next turn.
  let id=0;
  const live=new Map();
  vi.stubGlobal('requestAnimationFrame',fn=>{live.set(++id,fn);return id;});
  vi.stubGlobal('cancelAnimationFrame',id=>live.delete(id));
  function display(now){
    for(const key of [...live.keys()]){
      const draw=live.get(key);
      live.delete(key);
      draw?.(now);
    }
  }
  board.sync(s);await flush();
  let remaining=112;
  function refresh(){
    if(--remaining>0)requestAnimationFrame(refresh);
    board.sync(s);
  }
  requestAnimationFrame(refresh);
  display(0);
  for(let i=1;i<=112;i++)display(i*1000/60);
  expect(scene.draw).toHaveBeenCalledTimes(113);
  expect(live.size).toBe(1);
  board.stop();
  expect(live.size).toBe(0);
});

it('rebinds matching tokens before the next submission but rejects a moved actor',async()=>{
  const {s,b,board,scene,map,frame,replace,visuals,meter}=fixture();
  board.sync(s);await flush();frame();
  replace();board.sync(s);
  expect(visuals.a.style.opacity).toBe('0');
  expect(map.children[0].children).toContain(scene.canvas);
  scene.draw.mockReturnValueOnce(null);
  frame(25);
  expect(visuals.b.style.opacity).toBe('0');
  expect(meter.sceneFrame).toHaveBeenCalledOnce();
  b.q=3;
  replace();board.sync(s);
  expect(map.children).toHaveLength(0);
  expect(visuals.a.style.opacity).toBe('.85');
  board.stop();
});

it('does not resize to a token-only canvas while the live map measures zero',async()=>{
  const {s,board,scene,map,frame,visuals,open}=fixture();
  board.sync(s);await flush();frame();
  map.viewBox={baseVal:{width:670,height:740}};
  map.clientWidth=0;map.clientHeight=740;
  frame(30);
  expect(scene.draw).toHaveBeenCalledOnce();
  expect(visuals.a.style.opacity).toBe('0');
  expect(open).toHaveBeenCalledOnce();
  board.stop();
});

it('clears the cached image immediately if room visibility changes on the same board',async()=>{
  const {s,board,frame,map,visuals}=fixture();
  const room={walls:[{}]};
  s.room=()=>room;
  board.sync(s);await flush();frame();
  expect(visuals.a.style.opacity).toBe('0');
  s.room=()=>undefined;
  board.sync(s);
  expect(map.children).toHaveLength(0);
  expect(visuals.a.style.opacity).toBe('.85');
  board.stop();
});

it('revalidates cached token selectors and rediscovers a pose after an in-place change',async()=>{
  const {s,board,map,frame,visuals}=fixture();
  const current=map.querySelector;
  const lookup=vi.spyOn(map,'querySelector');
  const hero=visuals.a;
  hero.matches=vi.fn(()=>true);
  visuals.b.matches=()=>true;
  board.sync(s);await flush();frame();
  expect(lookup).toHaveBeenCalledTimes(2);
  frame(30);frame(60);
  expect(lookup).toHaveBeenCalledTimes(2);
  expect(hero.matches).toHaveBeenCalledWith(expect.stringContaining(':not(.defeated)'));
  hero.matches.mockReturnValue(false);
  lookup.mockImplementation(selector=>selector.includes('data-token-id="a"')?null:current(selector));
  frame(90);
  expect(hero.style.opacity).toBe('.85');
  lookup.mockImplementation(current);
  hero.matches.mockReturnValue(true);
  await vi.advanceTimersByTimeAsync(241);
  frame(120);
  expect(hero.style.opacity).toBe('0');
  board.stop();
});

it('retains the authorised subset on reinforcement and clears it when a previously shown actor leaves',async()=>{
  const {s,b,board,frame,map,scene,replace,visuals,meter}=fixture();
  meter.release=vi.fn();
  scene.draw.mockImplementationOnce(items=>items.filter(p=>p.id==='a'));board.sync(s);await flush();frame();
  replace();board.sync(s);
  expect(map.children[0].children).toContain(scene.canvas);
  expect(visuals.a.style.opacity).toBe('0');
  expect(visuals.b.style.opacity).toBe('.85');
  frame(30);expect(visuals.b.style.opacity).toBe('0');
  s.actors.pop();replace();board.sync(s);
  expect(meter.release).toHaveBeenCalledWith('roster');
  expect(visuals.a.style.opacity).toBe('.85');
  board.stop();
});

it('reports submitted attacks to the shared rehearsal even when local sampling is off',async()=>{
  const {s,board,meter,scene,frame,attack}=fixture();
  const {rehearsalMeter}=await import('../features/map/encounter-rehearsal.js');
  const r=meter.rehearsal=rehearsalMeter({tab:'test'});
  r.visible(true);meter.sceneSample=()=>undefined;
  board.sync(s);await flush();frame();
  expect(attack()).toBe(true);
  scene.draw.mockReturnValueOnce(null);frame(120);
  expect(r.snapshot()).toMatchObject({frames:1,attacks:0});
  frame(180);frame(230);
  expect(r.snapshot()).toMatchObject({frames:3,attacks:1});
  board.stop();
});

it('renders only the chosen public Luftväg on the preparing token, and relinquishes it when hidden',async()=>{
  const {s,board,frame,map,visuals,replace,scene,clock}=fixture();
  const action={id:'cast',combat_id:'f',round_number:1,combatant_id:'a',player_visible:true,
    action_type:'spell',slot_key:'primary',status:'planned',source_data:{
      action_key:'spell_cast',casting_spell:true,magic_binding:{code:'spell_luftvag'}}};
  s.actions=[action];
  const query=map.querySelector;
  map.querySelector=selector=>{
    const node=query(selector);
    if(node!==visuals.a)return node;
    if(selector.includes('[data-icarus="ground"][data-preparing="1"]'))return node;
  };
  const prepare=()=>Object.assign(visuals.a.dataset,{preparing:'1',castingId:'cast',icarus:'ground'});
  prepare();
  board.sync(s);await flush();frame();
  const hero=()=>scene.draw.mock.lastCall?.[0].find(p=>p.id==='a');
  expect(hero()).toMatchObject({motion:'air-path',motionTime:0});
  replace();prepare();s.fight.round_number++;
  board.sync(s);frame(2400);
  expect(hero().motionTime).toBeCloseTo(2.4);
  expect(visuals.a.style.opacity).toBe('0');
  scene.draw.mockClear();
  action.player_visible=false;
  board.sync(s);frame(2700);
  expect(hero()).toBeUndefined();
  expect(visuals.a.style.opacity).toBe('.85');
  action.player_visible=true;
  action.source_data.magic_binding.code='spell_flyga';
  board.sync(s);frame(3000);
  expect(hero()).toBeUndefined();
  expect(clock.begin).not.toHaveBeenCalled();
  board.stop();
});

it('uses the queued frame for orbit input and still checks visibility before painting',async()=>{
  const {s,board,frame,scene}=fixture();
  s.room=vi.fn();
  expect(board.cameraChanged()).toBe(false);
  board.sync(s);
  expect(board.cameraChanged()).toBe(false);
  await flush();
  frame();
  s.room.mockClear();
  scene.draw.mockClear();
  for(let i=0;i<4;i++)expect(board.cameraChanged()).toBe(true);
  expect(s.room).not.toHaveBeenCalled();
  frame(2);
  expect(s.room).toHaveBeenCalledTimes(1);
  expect(scene.draw).toHaveBeenCalledTimes(1);
  expect(board.cameraChanged()).toBe(true);
  s.enabled=false;
  frame(4);
  expect(scene.draw).toHaveBeenCalledTimes(1);
  expect(board.cameraChanged()).toBe(false);
  board.stop();
});

it('shares a desktop GAIA Film or MAX queue with a Realism close-up on a standalone board',async()=>{
  const {s,board,open}=fixture();
  const load=async mode=>{board.configure(mode);board.sync(s);await flush();return open.mock.lastCall[0];};
  expect((await load('max3d')).pairGPU).toBeUndefined();
  s.root.gaia={width:1254,height:1254};
  expect((await load('real3d')).pairGPU).toBeUndefined();
  expect((await load('film3d')).pairGPU).toBe('realism');
  const owner=await load('max3d');
  expect(owner.pairGPU).toBe('realism');
  owner.lost();
  await flush();
  expect(open.mock.lastCall[0].backend).toBe('webgl');
  expect(open.mock.lastCall[0].pairGPU).toBeUndefined();
  s.acquireRoom=open;
  expect((await load('film3d')).pairGPU).toBeUndefined();
  expect((await load('max3d')).pairGPU).toBeUndefined();
  delete s.acquireRoom;
  vi.stubGlobal('matchMedia',()=>({matches:true}));
  expect((await load('film3d')).pairGPU).toBeUndefined();
  expect((await load('max3d')).pairGPU).toBeUndefined();
  board.stop();
});

it('recovers a short hardware wait once within the same pulse and keeps the normal rAF',async()=>{
  const {s,scene,board,frame,meter}=fixture();
  const advanced=vi.fn();
  s.travelFrame=vi.fn((now,gate)=>{if(gate())advanced(now);});
  meter.scenePulse=vi.fn();meter.recovered=vi.fn();
  let busy=true,wake;
  scene.canDraw=fn=>{if(busy&&fn)wake=fn;return !busy;};
  board.sync(s);await flush();
  frame();
  expect(scene.draw).not.toHaveBeenCalled();
  vi.advanceTimersByTime(3);busy=false;wake();wake();
  expect(scene.draw).toHaveBeenCalledOnce();
  expect(advanced).toHaveBeenCalledOnce();
  expect(advanced).toHaveBeenCalledWith(meter.scenePulse.mock.calls[0][0]);
  expect(meter.scenePulse).toHaveBeenCalledOnce();
  expect(meter.recovered).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(14);frame();
  expect(scene.draw).toHaveBeenCalledTimes(2);
  board.stop();
});

it.each(['late','sync','stop','hidden','revoked'])('never recovers a stale GPU slot after %s',async reason=>{
  const {s,scene,board,frame}=fixture();
  let wake,busy=true;
  scene.canDraw=fn=>{if(busy)wake=fn;return !busy;};
  board.sync(s);await flush();frame();
  if(reason==='late')vi.advanceTimersByTime(7);
  if(reason==='sync')board.sync(s);
  if(reason==='stop')board.stop();
  if(reason==='hidden')document.hidden=true;
  if(reason==='revoked')s.enabled=false;
  busy=false;wake();
  expect(scene.draw).not.toHaveBeenCalled();
  board.stop();
});

it('warms each authorised model before the opening frame, without hiding its SVG',async()=>{
  const {s,board,scene,visuals,frame}=fixture();
  s.cameraVisible=p=>p.id==='a';
  scene.warmModel=vi.fn();
  board.sync(s);await flush();
  expect(scene.warmModel.mock.calls.map(([model])=>model)).toEqual(['astrid']);
  expect(visuals.a.style.opacity).toBe('.85');
  expect(visuals.a.dataset.prometheusPainted).toBeUndefined();
  frame();
  expect(visuals.a.dataset.prometheusPainted).toBe('1');
  board.stop();
  expect(visuals.a.dataset.prometheusPainted).toBeUndefined();
});

it('keeps submitting to either available GPU without letting the lens show a revoked actor',async()=>{
  const {s,board,scene,map,meter,frame}=fixture();
  const feed={clientWidth:320,clientHeight:265,append(el){el.parentNode=this;}},label={};
  const section={dataset:{view:'camera',battleId:'f',cameraMax:'true'},
    querySelector:k=>k==='.combat-camera-feed'?feed:label};
  s.root.querySelector=k=>k==='#combatArtViewer'?section:map;
  s.cameraVisible=()=>true;
  let primary=true,secondary=true;
  const lens={name:'WebGPU',limit:4096,canDraw:()=>secondary,warmModel:vi.fn(),
    canvas:{setAttribute(){},remove(){this.parentNode=null;}},
    draw:vi.fn(items=>items),destroy(){}};
  meter.secondSample=()=>({});meter.secondFrame=vi.fn();meter.stage=vi.fn();
  scene.openCamera=async()=>lens;
  scene.canDraw=()=>primary;
  scene.warmModel=vi.fn();
  scene.draw.mockImplementation(items=>items.map(p=>Object.assign(p,{shown:true})));
  board.sync(s);await flush();
  expect(lens.warmModel.mock.calls).toEqual([['astrid']]);
  expect(lens.canvas.parentNode).toBeUndefined();
  frame();
  expect(lens.canvas.parentNode).toBe(feed);
  secondary=false;frame(85);frame(170);
  expect(scene.draw).toHaveBeenCalledTimes(3);
  expect(lens.draw).toHaveBeenCalledOnce();
  primary=false;secondary=true;frame(255);
  expect(lens.draw).toHaveBeenCalledTimes(2);
  expect(meter.secondFrame.mock.lastCall[0].independent).toBe(true);
  expect(scene.draw).toHaveBeenCalledTimes(3);
  s.cameraVisible=()=>false;
  frame(340);
  expect(lens.canvas.parentNode).toBeNull();
  expect(lens.draw).toHaveBeenCalledTimes(2);
  board.stop();
});

it.each([70,72,75,120,144])('keeps Film and an active MAX lens at 60/60 on a %i Hz clock and releases Film when hidden',async hz=>{
  const {s,board,scene,map,frame}=fixture();
  board.configure('film3d');
  const feed={clientWidth:320,clientHeight:265,append(el){el.parentNode=this;}},label={};
  const section={dataset:{view:'camera',battleId:'f',cameraMax:'true'},
    querySelector:k=>k==='.combat-camera-feed'?feed:label};
  s.root.querySelector=k=>k==='#combatArtViewer'?section:map;
  s.cameraVisible=()=>true;
  const lens={name:'WebGPU',limit:4096,canDraw:()=>true,warmModel(){},
    canvas:{setAttribute(){},remove(){this.parentNode=null;}},
    draw:vi.fn(items=>items),destroy(){}};
  scene.openCamera=async()=>lens;
  scene.warmModel=vi.fn();
  scene.draw.mockImplementation(items=>items.map(p=>Object.assign(p,{shown:true,active:true})));
  board.sync(s);await flush();
  const pulse=i=>frame(i*1000/hz);
  // Discard initial lens activation before measuring two steady seconds.
  for(let i=0;i<hz;i++)pulse(i);
  scene.draw.mockClear();lens.draw.mockClear();
  for(let i=hz;i<3*hz;i++)pulse(i);
  expect(scene.draw).toHaveBeenCalledTimes(120);
  expect(lens.draw).toHaveBeenCalledTimes(120);
  expect(lens.draw.mock.calls.every(([,rect])=>rect.supportFocus>0)).toBe(true);
  section.dataset.view='portrait';
  for(let i=3*hz;i<4*hz;i++)pulse(i);
  expect(scene.draw.mock.calls.length).toBeGreaterThanOrEqual(120+hz-1);
  expect(lens.draw).toHaveBeenCalledTimes(120);
  board.stop();
});

it('rechecks discovery on an early map recovery without drawing the independent lens twice',async()=>{
  const {s,board,scene,map,frame}=fixture();
  const feed={clientWidth:320,clientHeight:265,append(el){el.parentNode=this;}},label={};
  const section={dataset:{view:'camera',battleId:'f'},
    querySelector:k=>k==='.combat-camera-feed'?feed:label};
  s.root.querySelector=k=>k==='#combatArtViewer'?section:map;
  s.cameraVisible=()=>true;
  const lens={name:'WebGPU',limit:4096,canDraw:()=>true,warmModel(){},
    canvas:{setAttribute(){},remove(){this.parentNode=null;}},
    draw:vi.fn(items=>items),destroy(){}};
  let busy=false,wake;
  scene.openCamera=async()=>lens;
  scene.canDraw=fn=>{if(busy&&fn)wake=fn;return !busy;};
  scene.warmModel=vi.fn();
  scene.draw.mockImplementation(items=>items.map(p=>Object.assign(p,{shown:true,active:true})));
  board.sync(s);await flush();frame();
  for(const revoked of [false,true]){
    vi.advanceTimersByTime(85);
    busy=true;frame();
    expect(lens.canvas.parentNode).toBe(feed);
    const calls=lens.draw.mock.calls.length;
    expect(calls).toBe(scene.draw.mock.calls.length+1);
    if(revoked)s.cameraVisible=()=>false;
    vi.advanceTimersByTime(2);busy=false;wake();
    expect(scene.draw).toHaveBeenCalledTimes(calls);
    expect(lens.draw).toHaveBeenCalledTimes(calls);
    expect(lens.canvas.parentNode).toBe(revoked?null:feed);
  }
  board.stop();
});
