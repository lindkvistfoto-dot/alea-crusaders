import {it,expect,vi,afterEach} from 'vitest';
import {liveTravel} from '../features/map/adventure-live.js';
import {atContact,impactClock,bodyAttack} from '../features/map/prometheus/impact-clock.js';
import {magicObserver,flameFrame,mageFrame} from '../features/map/prometheus/magic-events.js';
import {travelPose,evalinFrame} from '../features/map/prometheus/evalin-events.js';
import {anchor} from '../features/combat/eld.js';

function setup(){
  const a={id:'a',source_type:'character',name_snapshot:'Lyra Gråväv',side:'heroes',status:'active',
    visible_to_players:true,q:0,r:0,current_kp:9};
  const b={...a,id:'b',name_snapshot:'Vakt',side:'enemies',q:1};
  const result={resolution_id:'strike',success:true,awaiting_parry:false,hit_resolved:true,
    attack_mode:'melee',weapon_name:'Stav',damage:{net_damage:2,kp_before:9,kp_after:7}};
  const row={id:'r',combat_id:'f',combatant_id:'a',target_combatant_id:'b',round_number:1,
    player_visible:true,action_type:'attack',status:'resolved',result};
  const s={enabled:true,motion:true,fight:{id:'f',round_number:1,active_actor_id:'a'},
    viewer:'first',actors:[a,b],actions:[row]};
  const clock=impactClock(()=>s);
  return {a,b,s,row,clock,result,hit:vi.fn()};
}
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});

it('keeps the first 2D roll even if 3D warms up before its result',()=>{
  const {a,b,s,row,clock,hit,result}=setup();
  expect(clock.reserve(s,a,b,row,false)).toBe(false);
  expect(clock.allows(row)).toBe(false);
  expect(clock.impact(row,result,hit)).toBe(false);
  expect(clock.begin(s,row)).toBeUndefined();
  expect(clock.allows({...row,id:'another'})).toBe(true);
});
it('waits for one displayed contact, including across redraw and pending parry',()=>{
  const {a,b,s,row,clock,hit,result}=setup();
  vi.stubGlobal('CSS',{escape:String});
  expect(clock.reserve(s,a,b,row,true)).toBe(true);
  expect(clock.impact(row,{...result,awaiting_parry:true},hit)).toBe(false);
  expect(clock.impact(row,result,hit)).toBe(true);
  const css={pause:vi.fn(),play:vi.fn()},mask={cancel:vi.fn()};
  const label={isConnected:true,textContent:'−2 KP',style:{animationDelay:'-240ms'},
    getAnimations:()=>[css],animate:()=>mask};
  const old={...label,isConnected:false};
  clock.loss({actor:'a',target:'b',data:2,logId:19},{firstElementChild:old});
  s.root={querySelector:()=>({querySelector:()=>label})};
  const key=clock.begin(s,row);
  clock.redraw(s);
  expect(css.pause).toHaveBeenCalledTimes(2);
  expect(label.style.animationDelay).toBe('');
  expect(hit).not.toHaveBeenCalled();
  clock.contact(key);clock.contact(key);
  expect(hit).toHaveBeenCalledOnce();
  expect(css.play).toHaveBeenCalledOnce();
  expect(mask.cancel).toHaveBeenCalledTimes(2);
});
it('releases cosmetics on worker timeout or quality fallback without a second impact',()=>{
  vi.useFakeTimers();
  for(const switchMode of [true,false]){
    const {a,b,s,row,clock,hit,result}=setup();
    clock.reserve(s,a,b,row,true);clock.impact(row,result,hit);
    const key=clock.begin(s,row);
    if(switchMode)clock.reset(true);
    vi.advanceTimersByTime(1351);
    clock.contact(key);
    expect(hit).toHaveBeenCalledOnce();
  }
});
it('drops stale sound on a turn, visibility, role, action or motion change',()=>{
  for(const hide of [s=>s.fight.round_number++,s=>s.actors[1].visible_to_players=false,
    s=>s.viewer='next',s=>s.actions[0].player_visible=false,s=>s.motion=false]){
    const {a,b,s,row,clock,hit,result}=setup();
    clock.reserve(s,a,b,row,true);clock.impact(row,result,hit);
    const key=clock.begin(s,row);
    hide(s);clock.contact(key);
    expect(hit).not.toHaveBeenCalled();
  }
});
it('matches only supported weapons and painted attack clips',()=>{
  const {a,b}=setup();
  expect(bodyAttack(a,b,'Stav','melee')).toBe(true);
  expect(bodyAttack(a,b,'Stav','ranged')).toBe(false);
  a.name_snapshot='Evalin Hugger';
  expect(bodyAttack(a,b,'Kastspjut','ranged',{armed:false})).toBe(false);
  expect(bodyAttack(a,b,'Kastspjut','ranged',{armed:true})).toBe(true);
  const cue={clip:'strike',start:0,end:1560};
  for(const [model,sample,t] of [
    ['lyra',ms=>mageFrame(ms,0,null,cue),684],
    ['fire',ms=>flameFrame(ms,0,{...cue,clip:3,end:1480}),671],
    ['evalin',ms=>evalinFrame(ms,0,{...cue,clip:42,angle:0},{}),804]
  ]){
    expect(atContact(model,sample(t-4))).toBe(false);
    expect(atContact(model,sample(t+4))).toBe(true);
  }
  expect(atContact('fire',flameFrame(900,0,{...cue,clip:2}))).toBe(false);
});
it('accepts a visible lethal hit once per resolution, even under a different row id',()=>{
  const {s,b,row,result}=setup(),observe=magicObserver();
  observe({...s,actions:[]});
  Object.assign(b,{status:'dead',current_kp:0});
  Object.assign(result.damage,{defeated:true,kp_after:0});
  expect(observe(s)?.clip).toBe('strike');
  row.id='copy';
  expect(observe(s)).toBeNull();
  result.resolution_id='another';
  expect(observe(s)?.clip).toBe('strike');
  b.visible_to_players=false;result.resolution_id='hidden';
  expect(observe(s)).toBeNull();
});
it('does not release fire while antimagic is unresolved',()=>{
  const {s,row}=setup(),observe=magicObserver();
  Object.assign(row,{action_type:'spell',slot_key:'primary',source_data:{action_key:'spell_cast',spell_name:'Eld'},
    result:{success:true,awaiting_antimagic:true}});
  observe({...s,actions:[]});expect(observe(s)).toBeNull();
  row.result.awaiting_antimagic=false;
  expect(observe(s)?.clip).toBe('fire');expect(observe(s)).toBeNull();
});
it('rebinds the original timeline to a replacement token and releases on cancellation',()=>{
  let t=100;
  const release=vi.fn(),onTravel=vi.fn(()=>release);
  const live=liveTravel({now:()=>t,motion:()=>80,alignToCue:true,onTravel});
  const render=cell=>live.render([{id:'a',cell,token:{animate:()=>({cancel:vi.fn(),finished:new Promise(()=>{})})}}],
    {xPitch:173,rowPitch:150});
  render([0,0]);live.move('a',[[0,0],[1,0]]);
  t+=30;live.move('a',[[1,0],[1,1],[1,2]]);
  t+=30;render([1,2]);
  const [,at,duration,points,,times,quick]=onTravel.mock.calls.at(-1);
  expect(at).toBe(100);expect(times.at(-1)).toBe(duration);expect(quick).toBe(true);
  expect(points.at(-1)).toEqual([0,0]);
  expect(release).toHaveBeenCalledTimes(2);
  live.clear();expect(release).toHaveBeenCalledTimes(3);
});
it('keeps the final 3D offset while an early GM cue awaits a slow board read',async()=>{
  let time=0,land;
  const release=vi.fn(),cancel=vi.fn();
  const token={querySelector:()=>null,animate:()=>({finished:new Promise(done=>{land=done;}),cancel})};
  const live=liveTravel({now:()=>time,motion:()=>80,onTravel:()=>release});
  const grid={xPitch:20,rowPitch:16};
  live.render([{id:'evalin',token,cell:[0,0]}],grid);
  live.move('evalin',[[0,0],[1,0],[1,1]]);
  time=500;
  land();await Promise.resolve();
  expect(release).not.toHaveBeenCalled();
  time=900;
  live.render([{id:'evalin',token:{animate:vi.fn()},cell:[1,1]}],grid);
  expect(release).toHaveBeenCalledOnce();
  expect(cancel).toHaveBeenCalledOnce();
  live.clear();
  expect(release).toHaveBeenCalledOnce();
});

it('starts a confirmed path on its destination SVG and continues it across target redraws',()=>{
  let time=100;
  const grid={xPitch:20,rowPitch:16},route=[[2,3],[3,3],[3,4]];
  const onTravel=vi.fn((id,start,duration,points,token)=>{token.atBind=token.animation.currentTime;});
  const live=liveTravel({now:()=>time,motion:()=>80,onTravel});
  function draw(cell){
    const token={animate:vi.fn(()=>token.animation={finished:new Promise(()=>{}),cancel:vi.fn()})};
    live.render([{id:'lyra',cell,token}],grid);
    return token;
  }
  const other=draw([3,5]);
  expect(live.replay('lyra',route)).toBe(false);
  expect(other.animate).not.toHaveBeenCalled();
  const first=draw([3,4]);
  expect(live.move('lyra',route)).toBe(false);
  expect(live.replay('lyra',route)).toBe(true);
  expect(first.atBind).toBe(0);
  expect(onTravel.mock.calls[0].slice(0,4)).toEqual(['lyra',100,480,[[-30,-16],[-10,-16],[0,0]]]);
  time+=185;
  const next=draw([3,4]);
  expect(first.animation.cancel).toHaveBeenCalledOnce();
  expect(next.atBind).toBe(185);
  expect(onTravel.mock.calls[1][1]).toBe(100);
  live.render([],grid);
  expect(next.animation.cancel).toHaveBeenCalledOnce();
});

it('uses actual leg times and follows the first leg ease-out only',()=>{
  const cue={start:50,end:450,times:[0,100,400],angles:[0,1],quick:true};
  expect(travelPose(cue,100).progress).toBeCloseTo(.342,2);
  expect(travelPose(cue,150).progress).toBe(.5);
  expect(travelPose(cue,300).progress).toBe(.75);
  expect(travelPose(cue,300).angle).toBe(1);
});
it('uses the displayed palm through a raised, scaled SVG instead of the hidden portrait',()=>{
  vi.stubGlobal('CSS',{escape:String});
  vi.stubGlobal('DOMPoint',class {constructor(x,y){this.x=x;this.y=y;}matrixTransform(f){return f(this);}});
  const val=value=>({baseVal:{value}});
  const model={x:val(-155),y:val(-155),width:val(310),height:val(310),dataset:{
    prometheusMagic:'lyra',palmX:'.6',palmY:'.4'},parentNode:{getCTM:()=>({x:300,y:150})}};
  const root={dataset:{size:50},querySelector:k=>k==='[data-prometheus-magic]'?model:null};
  const svg={querySelector:()=>root,getCTM:()=>({inverse:()=>({multiply:m=>p=>({x:p.x+m.x,y:p.y+m.y})})})};
  expect(anchor(svg,'a').hand()).toEqual([662,238]);
  model.parentNode.getCTM=()=>({x:300,y:102});
  expect(anchor(svg,'a').hand()).toEqual([662,142]);
});
