import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect,it,vi} from 'vitest';
import {combatFeedback} from '../features/map/combat-feedback.js';
import {gmBattle} from '../features/map/gm-battle.js';
import {readGmStepBoard} from '../features/map/kandra-step.js';
import {renderHealth} from '../features/party/sync-health.js';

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
  const battle=win.aleaGmBattle=gmBattle({environment:'development',context,owner,simple:()=>true,
    current:()=>win.activeCombat,read:f=>readGmStepBoard(dbJson,context,f),load:win.loadActiveCombat});
  const feedback=combatFeedback(()=>({owner:owner(),panel:{},fight,actions:[action]}),
    {afterAttack:combined?battle.afterAttack:null});
  const operation=feedback.begin(action);
  await (operation.afterAttack(result,true)??win.loadActiveCombat(null,{preserveSelectedTarget:true}));
  operation.finish();
  return {requests,state:JSON.parse(JSON.stringify({fight:win.activeCombat,target:win.combatSelectedTargetId,
    actors:win.combatants,actions:win.combatActions,log:win.combatLogRows}))};
}
it('reloads the same saved fight, actors, reaction, selection and log through the real GM loader',async()=>{
  const baseline=await replay(false),dev=await replay(true);
  expect(baseline.requests).toHaveLength(12);
  expect(dev.requests).toHaveLength(1);
  expect(dev.state).toEqual(baseline.state);
  expect(dev.state.target).toBe('b');
  expect(dev.state.log).toEqual([{id:1},{id:2}]);
  expect(dev.state.actors[1].current_kp).toBe(4);
});

it('shows missing receipts separately from measured viewer times and local writes',()=>{
  const body={},summary={},box={querySelector:s=>s==='div'?body:summary,classList:{toggle:vi.fn()}};
  const health={players:[],connected:true};
  renderHealth(box,health,[]);
  expect(body.textContent).not.toContain('Spara skada');
  renderHealth(box,{...health,local:{damage:{max:901,late:1,count:2}},
    delivery:{dice:{complete:0,total:2,max:null},loss:{complete:1,total:1,late:0,max:215}}},[]);
  expect(body.textContent).toContain('Spara skada · max 901 ms');
  expect(body.textContent).toContain('Tärning · 0/2 kompletta\n');
  expect(body.textContent).toContain('KP-förlust · 1/1 kompletta · max 215 ms');
  expect(body.textContent).not.toContain('null');
});
