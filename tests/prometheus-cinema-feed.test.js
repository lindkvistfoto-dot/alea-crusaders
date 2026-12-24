import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {afterEach,expect,it,vi} from 'vitest';
import {cinemaFeed} from '../features/map/prometheus/cinema-feed.js';
import {combatFeedback} from '../features/map/combat-feedback.js';
import {liveDice} from '../features/map/adventure-live.js';

const source=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');

function fixture(){
  const feed=cinemaFeed();
  const fight={id:'f',campaign_id:'game',status:'active',round_number:3,active_actor_id:'a'};
  const actors=['a','b','c'].map(id=>({id,status:'active',current_kp:2,visible_to_players:true}));
  const row={id:'swing',combat_id:'f',combatant_id:'a',round_number:3,status:'planned',
    action_type:'attack',slot_key:'primary',player_visible:true};
  const state={enabled:true,motion:true,fight,actors,actions:[row],focus:'a'};
  function offer(){
    row.status='resolved';row.target_combatant_id='b';
    row.result={success:true,awaiting_parry:true,hit_resolved:false,attack_mode:'melee'};
  }
  return {state,feed,row,offer};
}

it('uses only the public active slot and current focus, without scanning history on every frame',()=>{
  const {feed,state,row,offer}=fixture(),read=()=>feed.read(state);
  const spy=vi.spyOn(state.actions,'findLastIndex');
  expect(read()).toEqual({phase:'select',id:'swing',actor:'a',target:null});
  state.focus='b';
  const aimed=read();
  expect(aimed.phase).toBe('target');
  for(let i=0;i<60;i++)expect(read()).toBe(aimed);
  expect(spy).toHaveBeenCalledOnce();
  state.focus='c';expect(read().target).toBe('c');
  offer();
  expect(read()).toEqual({phase:'parry',id:'swing',actor:'a',target:'b'});
  row.result.hit_resolved=true;
  expect(read()).toBeNull();
});

it('cancels on revoked visibility, changed turn, cancellation or reduced motion',()=>{
  const {state,feed,row}=fixture();
  const pending={id:'swing',phase:'attack',target:'b'};
  expect(feed.read(state,pending).phase).toBe('attack');
  for(const [object,key,value] of [
    [state,'motion',false],[state,'enabled',false],[state,'planning',true],
    [state.fight,'status','paused'],[state.fight,'id','other'],
    [state.fight,'round_number',4],[state.fight,'active_actor_id','b'],
    [row,'status','cancelled'],[row,'action_type','spell'],[row,'player_visible',false],
    [state.actors[0],'visible_to_players',false],[state.actors[1],'state',{in_reserve:true}],
    [state.actors[1],'visible_to_players',false]
  ]){
    const original=object[key];object[key]=value;
    expect(feed.read(state,pending)).toBeNull();
    object[key]=original;
  }
  state.actions=[{...row,id:'other'}];
  expect(feed.read(state,pending).phase).toBe('select');
});

afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});
it('borrows only public viewer dice, including reversed shield rolls and the existing expiry',()=>{
  vi.useFakeTimers();
  const {feed,state,offer,row}=fixture();
  const el=()=>({style:{},setAttribute(){},append(){},remove(){}});
  vi.stubGlobal('document',{createElement:el});
  const dice=liveDice(el(),()=>true,e=>feed.shared(e,state.fight,state.actions));
  const roster=new Map(state.actors.map(c=>[c.id,c]));
  const show=(kind,actor='a',target='b')=>dice.show({actor,target,data:{kind,stage:'rolling'}},roster,()=>({label:'T20'}));
  expect(show('attack','a','hidden')).toBe(false);
  expect(feed.read(state).phase).toBe('select');
  show('attack');
  expect(feed.read(state)).toEqual({phase:'attack',actor:'a',target:'b',id:'swing'});
  offer();
  expect(feed.read(state).phase).toBe('parry');
  show('shield','b','a');
  expect(feed.read(state).phase).toBe('defence');
  show('damage');
  expect(feed.read(state).phase).toBe('defence');
  vi.advanceTimersByTime(12000);
  expect(feed.read(state).phase).toBe('parry');
  show('parry','b','a');show('body');show('damage');
  expect(feed.read(state).phase).toBe('damage');
  dice.restrict(new Map());
  expect(feed.read(state).phase).toBe('parry');
  show('body','a','c');
  expect(feed.read(state).phase).toBe('parry');
  row.result.hit_resolved=true;
  expect(feed.read(state)).toBeNull();
});

it.each(['parry','decline'])('follows the GM dice through a real attack and %s without exposing provisional results',async choice=>{
  const {state,feed,row,offer}=fixture(),[actor,target]=state.actors;
  const panel={isConnected:true,children:[],prepend(){},ownerDocument:{querySelector(){},
    createElement:()=>({setAttribute(){},append(a,b){this.firstChild=a;this.lastChild=b;},remove(){}})}};
  const feedback=combatFeedback(()=>({owner:'gm',panel,fight:state.fight,actions:state.actions}));
  const read=()=>feed.read(state,feedback.current?.camera);
  const win={document:{addEventListener(){}},addEventListener(){},activeCombat:state.fight,
    combatActions:state.actions,combatants:state.actors,centralCampaignId:'game',combatDiceBusy:false,
    activeUser:()=>({id:'gm'}),aleaCombatFeedback:feedback,crypto:{randomUUID:()=> 'uuid'},console};
  win.window=win;
  runInNewContext(source,win);
  const weapon={name:'Dödsbringaren'},stages=[];
  Object.assign(win,{
    combatCanManage:()=>true,combatCannotAct:()=>false,combatIsActiveTurn:()=>true,
    combatChosenAction:x=>x===actor?row:null,combatActionDefinition:()=>({type:'attack'}),
    combatPossibleAttackTargets:()=>new Map([['b',{mode:'melee'}]]),combatActionWeapon:()=>weapon,
    combatAttackFv:()=>13,combatStartMeleeFx:()=>null,combatDevelopmentWeaponSwing:()=>true,
    combatWeaponKey:()=> 'sword',combatWeaponCategory:()=> 'melee',combatCanParryAttack:()=>true,
    combatAwardAttackErf:()=>null,combatHideMagicResultPopup(){},dbJson:async()=>[],
    combatBreakKey:()=>null,combatPendingParryOpportunity:()=>({attacker:actor,defender:target,attack:row,
      options:[{key:'sword',kind:'weapon',name:'Kortsvärd',fv:8}]}),
    combatRollDice:async(spec,label,description)=>{
      stages.push([description.kind,read().phase]);
      return {rolls:[{value:description.kind==='parry'?17:5}]};
    },
    combatResolveDamage:async()=>{
      target.status='dead';target.current_kp=0;
      expect(read()).toEqual({phase:'damage',actor:'a',target:'b',id:'swing'});
      return {net_damage:14};
    },
    loadActiveCombat:async()=>{
      if(row.status==='planned')offer();
      else row.result={hit_resolved:true,awaiting_parry:false};
    }
  });
  await win.rollCombatAttack('a','b');
  expect(read().phase).toBe('parry');
  if(choice==='parry')await win.chooseCombatParry('b','swing');
  else await win.declineCombatParry('b','swing');
  expect(stages).toEqual([['attack','attack'],...(choice==='parry'?[['parry','defence']]:[]),['body','damage']]);
  expect(read()).toBeNull();
  expect(feedback.current).toBeNull();
});

it('routes only the current encounter and viewer through the real DEV adapter',{timeout:15000},async()=>{
  const {state}=fixture();
  const context={id:'f',active:true,presented:true,gm:false};
  const command={id:'swing',phase:'attack',target:'c'};
  const globals={
    window:{parent:{aleaAdventureEncounterContext:()=>context},ALEA_SUPABASE_CONFIG:{name:'development'},
      aleaPlayerTurns:{camera:command},aleaCombatFeedback:{current:{camera:{...command,target:'b'}}}},
    document:{getElementById:()=>({after(){}}),querySelector:()=>null,createElement:()=>({setAttribute(){}})},
    dbJson:vi.fn(),supabaseSession:{user:{id:'viewer'}},activeCombat:state.fight,centralCampaignId:'game',
    matchMedia:()=>({matches:false}),combatRuntimeGeometry:()=>({size:20}),
    combatants:state.actors,combatActions:state.actions,combatSelectedTargetId:'b',combatMovementPlan:null
  };
  for(const [name,value] of Object.entries(globals))vi.stubGlobal(name,value);
  const controller=await import('../features/map/prometheus/controller.js');
  let view;
  const capture=vi.spyOn(controller,'prometheus').mockImplementation(options=>{
    view=options.view;
    throw Error('captured');
  });
  try{
    const {enterEmbeddedEncounter}=await import('../features/map/adventure-encounter.js');
    await expect(enterEmbeddedEncounter()).rejects.toThrow('captured');
    expect(view().cinema).toEqual({id:'swing',actor:'a',phase:'attack',target:'c'});
    context.gm=true;
    expect(view().cinema.target).toBe('b');
    globals.window.aleaCombatFeedback.current=null;
    expect(view().cinema.phase).toBe('target');
    context.presented=false;
    expect(view().cinema).toBeNull();
    expect(globals.dbJson).not.toHaveBeenCalled();
  }finally{capture.mockRestore();}
});
