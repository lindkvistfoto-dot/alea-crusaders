import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect,it,vi} from 'vitest';
import {combatFeedback} from '../features/map/combat-feedback.js';
import {attackRefresh,readAttackBoard} from '../features/map/attack-refresh.js';
const source=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');

async function replay(combined){
  const fight={id:'f',campaign_id:'c',map_id:'m',session_id:'s',active_actor_id:'a',
    round_number:3,status:'active',phase:'movement',settings:{origin:'adventure',position_scope:'battle'}};
  const action={id:'attack',action_type:'attack',target_combatant_id:'b',round_number:3,combatant_id:'a',status:'resolved'};
  const result={resolution_id:'strike',hit_resolved:true,parry_decision:'failed',parry_action_id:'parry'};
  const row={...fight,actors:[{id:'a',current_kp:9},{id:'b',current_kp:4}],actions:[{...action,result},{id:'parry',action_type:'parry',status:'resolved',round_number:3,
    combatant_id:'b',result:{reaction_to_action_id:'attack'}}],
    log:[{id:2},{id:1}],effects:[],areas:[],triggers:[],objects:[],ammo:[],hexes:[],indicators:[]};
  const context={gm:true,separateBattle:true,active:true,presented:true,id:'f',
    scope:'campaign_id=eq.c&map_id=eq.m&session_id=eq.s'};
  const requests=[];
  const dbJson=async(path,options)=>{
    expect(options?.method??'GET').toBe('GET');
    requests.push(path);
    if(path.includes('actors:combatants'))return [row];
    if(path.startsWith('combat_instances?'))return [fight];
    if(path.startsWith('combatants?'))return row.actors;
    if(path.startsWith('combat_actions?'))return row.actions;
    if(path.startsWith('combat_log?')&&path.includes('limit=60'))return [...row.log];
    return [];
  };
  const idle=()=>{};
  const win={document:{addEventListener:idle},addEventListener:idle,activeCombat:fight,centralCampaignId:'c',combatSelectedTargetId:'b',combatActions:[action],
    combatants:[],combatHexes:[],combatLogRows:[],dbJson,console,activeUser:()=>({admin:true})};
  win.window=win;
  runInNewContext(source,win);
  Object.assign(win,{combatActiveSceneId:idle,combatLoadActorImageSources:idle,combatHydrateFigureIdentity:idle,
    combatMagicCarouselRecordCasts:idle,combatObserveIndicatorRows:idle,combatExpireElapsedEffects:idle,
    loadCombatRuntimeBackground:idle,renderCombat:idle,renderCombatGmControls:idle});
  runInNewContext("combatEffectRegistry=[{id:'known'}]",win);
  const owner=()=>'gm';
  const afterAttack=attackRefresh({context,owner,simple:()=>true,
    current:()=>win.activeCombat,read:f=>readAttackBoard(dbJson,context,f),load:win.loadActiveCombat});
  const feedback=combatFeedback(()=>({owner:owner(),panel:{},fight,actions:[action]}),
    {afterAttack:combined?afterAttack:null});
  const operation=feedback.begin(action);
  await (operation.afterAttack(result,true)??win.loadActiveCombat(null,{preserveSelectedTarget:true}));
  operation.finish();
  return {requests,state:JSON.parse(JSON.stringify({fight:win.activeCombat,target:win.combatSelectedTargetId,
    actors:win.combatants,actions:win.combatActions,log:win.combatLogRows}))};
}
it('reloads the same saved fight, actors, reaction, selection and log through the real GM loader',async()=>{
  const baseline=await replay(false),live=await replay(true);
  expect(baseline.requests).toHaveLength(12);
  expect(live.requests).toHaveLength(1);
  expect(live.state).toEqual(baseline.state);
  expect(live.state.target).toBe('b');
  expect(live.state.log).toEqual([{id:1},{id:2}]);
  expect(live.state.actors[1].current_kp).toBe(4);
});

function fixture(options={}){
  const context={gm:true,separateBattle:true,active:true,presented:true,id:'battle',
    scope:'campaign_id=eq.c&map_id=eq.m&session_id=eq.s',...options.context};
  const fight={id:'battle',campaign_id:'c',map_id:'m',session_id:'s',active_actor_id:'hero',
    status:'active',round_number:3,phase:'movement',settings:{origin:'adventure',position_scope:'battle'}};
  const row={...fight,actors:[{id:'hero'},{id:'next'}],actions:[],hexes:[],objects:[],triggers:[],
    effects:[],areas:[],log:[],indicators:[],ammo:[]};
  const get=vi.fn(async()=>[row]),load=vi.fn(async(id,options)=>options?.attackBoard?.fight);
  const state={user:'gm',fight,simple:true};

  const afterAttack=attackRefresh({context,current:()=>state.fight,owner:()=>state.user,
    simple:()=>state.simple,read:current=>readAttackBoard(get,context,current),load});
  return {afterAttack,context,state,get,load,row};
}

function attackFixture(){
  const f=fixture();
  const result={resolution_id:'roll',hit_resolved:true,parry_decision:'failed',parry_action_id:'parry'};
  const action={id:'attack',action_type:'attack',target_combatant_id:'next',combatant_id:'hero',round_number:3,status:'resolved'};
  f.row.actions=[{...action,result:{...result}},{id:'parry',action_type:'parry',status:'resolved',round_number:3,
    combatant_id:'next',result:{reaction_to_action_id:'attack'}}];
  return {...f,refresh:(preserve=false)=>f.afterAttack({fight:f.state.fight,owner:'gm',action},result,preserve)};
}

it('reads the committed attack and reaction in one GM request without changing target selection',async()=>{
  for(const preserve of [true,false]){
    const f=attackFixture();
    await f.refresh(preserve);
    expect(f.get).toHaveBeenCalledTimes(1);
    expect(f.load).toHaveBeenCalledExactlyOnceWith('battle',{preserveSelectedTarget:preserve,
      attackBoard:expect.objectContaining({actions:f.row.actions})});
  }
});
it('does a normal read for missing, stale, unsupported or failed post-attack reads',async()=>{
  for(const change of [
    f=>f.row.actions=[],f=>f.row.actors.pop(),f=>f.row.indicators=Array(500).fill({}),
    f=>f.row.areas=[{}],f=>f.row.ammo=null,f=>f.row.round_number=4,f=>f.row.session_id='another',
    f=>f.context.separateBattle=false,f=>f.row.actions.pop(),f=>f.row.actions[1].result.reaction_to_action_id='other',f=>f.row.actions[0].result.resolution_id='earlier',
    f=>delete f.row.actions[0].result.parry_decision,f=>f.row.actions[0].result.parry_action_id='other',
    f=>f.row.active_actor_id='next',f=>f.row.effects=[{}],f=>f.row.hexes=Array(60).fill({}),
    f=>f.get.mockRejectedValueOnce(Error('network')),f=>f.state.simple=false
  ]){
    const f=attackFixture();change(f);await f.refresh(true);
    expect(f.load).toHaveBeenCalledExactlyOnceWith(null,{preserveSelectedTarget:true});
  }
});
it('discards late attack reads after a user, view or encounter change',async()=>{
  for(const change of [f=>f.state.user='other',f=>f.context.presented=false,
      f=>f.state.fight={...f.state.fight},f=>f.context.active=false]){
    const f=attackFixture(),read=f.refresh();change(f);await read;
    expect(f.load).not.toHaveBeenCalled();
  }
});

it('never makes the embedded GM query for a player or a shared board',async()=>{
  for(const change of [{gm:false},{separateBattle:false},{active:false}]){
    const f=fixture({context:change});
    expect(await readAttackBoard(f.get,f.context,f.state.fight)).toBeNull();
    expect(f.get).not.toHaveBeenCalled();
  }
});
