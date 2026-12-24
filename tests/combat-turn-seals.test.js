import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect,it} from 'vitest';

const scripts=['features/equipment/magic-configurator.js','features/character/item-spells.js',
  'features/combat/footprint.js','features/combat/runtime.js','tests/fixtures/combat-target-render.js']
  .map(path=>readFileSync(new URL('../'+path,import.meta.url),'utf8'));

function turn(spent=0,max=18){
  const win={console,addEventListener(){},document:{addEventListener(){},getElementById(){}}};
  win.window=win;
  for(const script of scripts)runInNewContext(script,win);
  const actor=win.combatants[0],primary=win.combatActions.pop();
  Object.assign(actor,{movement_max:max,movement_remaining:max-spent});
  const act=(type,status='resolved',source_data={})=>{
    const action={...primary,action_type:type,status,source_data};
    win.combatActions=[action];
    return action;
  };
  function tools(){
    const html=win.combatTurnPanelHtml();
    const row=html.split('class="combat-turn-actions">')[1].split('class="combat-turn-stats"')[0];
    const buttons=[...row.matchAll(/class="combat-row-tool combat-turn-action-tool (\w+)-tool"([^>]*)><button ([^>]*)>/g)];
    expect(buttons.map(b=>b[1])).toEqual(['move','attack','magic','action','end']);
    return Object.fromEntries(buttons.map(([,key,wrap,button])=>[key,{
      seal:wrap.match(/data-turn-seal="(\w+)"/)?.[1]||'',
      enabled:!button.includes(' disabled'),button,
    }]));
  }
  return {win,actor,act,tools};
}

it('keeps the existing vitals and buttons, with no second meter or visible status line',()=>{
  const {win,tools}=turn();
  const html=win.combatTurnPanelHtml();
  expect(html.match(/class="combat-vital-meter"/g)).toHaveLength(3);
  expect(html).toContain('<span>Förflyttning</span><b>0/18</b>');
  expect(html.split('class="combat-turn-actions">')[1].split('class="combat-turn-stats"')[0])
    .not.toMatch(/meter|progress|aria-live/);
  const row=tools();
  expect(row.attack.button).toContain('title="Attack"');
  expect(row.action.button).toContain('title="Andra handlingar"');
  expect(row.end.button).toContain('title="Avsluta drag"');
  expect(row.end).toMatchObject({enabled:true,seal:''});
  expect(row.magic).toMatchObject({enabled:false,seal:'locked'});
  expect(row.magic.button).toContain('aria-label="Magi · Inga tillgängliga besvärjelser"');
});

it.each([[18,8,''],[18,9,'half'],[17,8,'half'],[18,10,'half'],[18,17,'half'],[18,18,'done']])(
  'tracks actual movement with max %i, spent %i, including automatic move_full', (max,spent,seal)=>{
    const {win,act,tools}=turn(spent,max);
    const over=spent>Math.floor(max/2);
    if(over)act('move','resolved',{action_key:'move_full'});
    const row=tools();
    expect(row.move).toMatchObject({seal,enabled:spent<max});
    if(seal==='half')expect(win.combatTurnPanelHtml()).toContain('aria-hidden="true">½</span>');
    expect(row.attack.enabled).toBe(!over);
    expect(row.action.seal).toBe(over?'locked':'');
    expect(row.action.button).not.toContain(' chosen');
    expect(row.end.seal).toBe(spent===max?'end':'');
  }
);

async function roll(win,actor,action,{mode='melee',hit=false,parry=false}={}){
  const saved=[];
  Object.assign(win,{
    crypto:{randomUUID:()=> 'roll-1'},
    combatAttackFv:()=>13,combatStartMeleeFx:()=>null,combatDevelopmentWeaponSwing:()=>false,
    combatExpertRoll:async()=>({roll:hit?5:19,outcome:hit?'special':'fail',success:hit}),
    combatCanParryAttack:()=>parry,combatAwardAttackErf:async()=>null,combatHideMagicResultPopup(){},
    combatResolveHitLocation:async()=>({label:'Arm'}),combatResolveDamage:async()=>({net_damage:24}),
    aleaMeleeDecision:async(a,source,target,result)=>{saved.push(result);return {result};},
    dbJson:async(path,{body})=>{
      if(path==='combat_log')return;
      expect(path).toMatch(/^combat_actions\?/);
      const row=JSON.parse(body);
      saved.push(row.result);
      return [{id:action.id,...row}];
    }
  });
  const weapon={name:'Dödsbringaren',equipId:'w1'};
  await win.combatResolveAttackAction(actor,win.combatants[1],action,weapon,mode);
  expect(saved).toHaveLength(1);
  win.combatActions=[{...action,status:'resolved',result:saved[0]}];
  return win.combatActions[0];
}

it.each([
  [5,18,{hit:true}],
  [1,17,{mode:'ranged'}],
  [4,18,{hit:true,parry:true}]
])('charges half after moving %i of %i before attacking',async(spent,max,scenario)=>{
  const {win,actor,act,tools}=turn(spent,max);
  const planned=act('attack','planned');
  const half=Math.floor(max/2);
  expect(win.combatMovementAllowance(actor)).toBe(half-spent);
  expect(win.combatTurnPanelHtml()).toContain('<span>Förflyttning</span><b>'+spent+'/'+max+'</b>');
  const action=await roll(win,actor,planned,scenario);
  expect(action.result.moved_before_attack).toBe(true);
  expect(win.combatMovementBudget(actor)).toBe(max-spent);
  expect(win.combatMovementAllowance(actor)).toBe(0);
  expect(win.combatCanPlanMovement(actor)).toBe(false);
  expect([...win.combatReachableHexes(actor).values()].every(cost=>cost===0)).toBe(true);
  expect(win.combatTurnPanelHtml()).toContain('<span>Förflyttning</span><b>'+half+'/'+max+'</b>');
  expect(win.combatantCard(actor)).toContain('Förfl. '+(max-half)+'/'+max);
  runInNewContext('combatantDetailCombatantId=activeCombat.active_actor_id;',win);
  expect(win.combatantDetailsPopupHtml()).toContain('Förflyttning</span><b>'+(max-half)+' / '+max+'</b>');
  if(scenario.parry){
    expect(tools().end.seal).not.toBe('end');
    Object.assign(action.result,{hit_resolved:true,awaiting_parry:false,parry_decision:'parried'});
  }
  expect(tools().move).toMatchObject({enabled:false,seal:'done'});
  expect(tools().end.seal).toBe('end');
  win.activeUser=()=>({admin:false});win.centralCampaignRole='player';
  win.aleaPlayerTurns={can:()=>true};
  expect(win.combatCanPlanMovement(actor)).toBe(false);
  expect(tools().end.seal).toBe('end');
  action.status='cancelled';
  expect(win.combatMovementAllowance(actor)).toBe(max-spent);
  expect(tools().move.enabled).toBe(true);
});

it('keeps the previous movement balance for old rows with no attack order or non-attacks',()=>{
  const {win,actor,act}=turn(5);
  act('attack').result={success:true};
  expect(win.combatMovementAllowance(actor)).toBe(4);
  act('other').result={moved_before_attack:true};
  expect(win.combatMovementAllowance(actor)).toBe(4);
  expect(win.combatTurnPanelHtml()).toContain('<span>Förflyttning</span><b>5/18</b>');
});

it('allows the half move in several steps after attacking from rest',async()=>{
  const {win,actor,act,tools}=turn();
  const action=act('attack','planned');
  expect(tools().attack.seal).toBe('');
  const saved=await roll(win,actor,action,{mode:'ranged'});
  expect(saved.result.moved_before_attack).toBe(false);
  expect(win.combatMovementAllowance(actor)).toBe(9);
  actor.movement_remaining=14;
  expect(win.combatMovementAllowance(actor)).toBe(5);
  expect(tools().attack.seal).toBe('done');
  expect(tools().move.enabled).toBe(true);
  expect(tools().end.seal).toBe('');
  actor.movement_remaining=9;
  const row=tools();
  expect(row.move).toMatchObject({enabled:false,seal:'done'});
  expect(row.move.button).toContain('Halv förflyttning klar');
  expect(row.end.seal).toBe('end');
  saved.status='cancelled';
  expect(tools().move).toMatchObject({enabled:true,seal:'half'});
  expect(tools().end.seal).toBe('');
});

it('respects spell ownership, item recharging and spells started in an earlier round',()=>{
  const {win,actor,act,tools}=turn();
  const rule={id:'fire',name:'Eld'};
  win.ruleSpells=[rule];
  const profile=actor.state.attack_profile={spells:[{rule_id:rule.id,fv:12}]};
  expect(tools().magic.enabled).toBe(true);
  profile.spells=[];
  win.campaignDayState={day_number:10};
  const power={id:'power',kind:'spell',spell_id:'fire',fixed_fv:5,recharge_rule:'next_day',last_used_day:10};
  profile.weapons=[{equipId:'w1',name:'Dödsbringaren',isMagical:true,magicPowers:[power]}];
  expect(tools().magic.seal).toBe('locked');
  win.campaignDayState.day_number++;
  expect(tools().magic.enabled).toBe(true);
  profile.weapons=[];
  win.activeCombat.round_number=2;
  const cast=act('spell','planned',{casting_spell:true,spell_prepared:true});
  expect(tools().magic).toMatchObject({enabled:true,seal:''});
  expect(tools().attack.enabled).toBe(false);
  cast.status='resolved';
  cast.result={cast_round:2};
  expect(tools().magic.seal).toBe('done');
  expect(win.combatTurnPanelHtml()).toContain('Handling: Magi');
  expect(tools().attack.seal).toBe('locked');
  expect(tools().end.seal).toBe('');
});

it('never prompts during resolution, pending defense, a paused encounter or another player’s turn',()=>{
  const {win,act,tools}=turn(9);
  const action=act('attack','pending');
  for(const status of ['pending','resolving','reserved']){
    action.status=status;
    expect(tools().attack.seal).toBe('wait');
    expect(tools().end.seal).toBe('');
  }
  action.status='resolved';
  const parry=win.combatPendingParryOpportunity;
  win.combatPendingParryOpportunity=()=>({attack:action});
  expect(tools().attack.seal).toBe('wait');
  expect(tools().end.seal).toBe('locked');
  win.combatPendingParryOpportunity=parry;
  action.result={awaiting_parry:true,hit_resolved:false};
  expect(tools().attack.seal).toBe('wait');
  expect(tools().end.seal).not.toBe('end');
  action.result.hit_resolved=true;
  expect(tools().end.seal).toBe('end');
  win.activeCombat.status='paused';
  expect(tools().end.seal).toBe('locked');
  win.activeCombat.status='active';
  win.activeUser=()=>({admin:false});
  win.centralCampaignRole='player';
  win.aleaPlayerTurns={can:()=>false};
  expect(tools().end).toMatchObject({enabled:false,seal:'locked'});
  win.aleaPlayerTurns.can=()=>true;
  expect(tools().end.seal).toBe('end');
  win.aleaCombatFeedback={locked:true};
  expect(tools().end.seal).toBe('locked');
});

it('distinguishes a shield reaction from using the primary action',()=>{
  const {act,tools}=turn(9);
  act('parry').slot_key='shield_parry';
  expect(tools().attack.enabled).toBe(true);
  expect(tools().action.seal).toBe('locked');
  expect(tools().end.seal).toBe('');
  act('other','resolved',{action_key:'weapon_switch'});
  expect(tools().action.seal).toBe('done');
  expect(tools().attack.seal).toBe('locked');
  expect(tools().end.seal).toBe('end');
});

it('resumes the skeleton hit on Evalin after a lost response without rolling again',async()=>{
 const {win,actor,act}=turn();
 const action=act('attack','planned'),target=win.combatants[1];
 let rolls=0,submissions=0,original,damageWrites=0;
 const weapon={name:'Kortsvärd',equipId:'w1'};
 Object.assign(win,{
  crypto:{randomUUID:()=> 'same-roll'},
  combatAttackFv:()=>8,combatStartMeleeFx:()=>null,combatDevelopmentWeaponSwing:()=>false,
  combatExpertRoll:async()=>{rolls++;return {roll:4,confirmation_roll:2,outcome:'special',success:true}},
  combatCanParryAttack:()=>false,combatAwardAttackErf:async()=>null,combatHideMagicResultPopup(){},
  combatResolveHitLocation:async()=>({label:'Huvud',key:'head'}),
  combatResolveDamage:async(a,t,w,full,location,ignore,commit)=>{
    damageWrites++;
    await commit({net_damage:4},'Skada');
  },
  aleaMeleeDecision:Object.assign(async(a,source,t,result,message,damage)=>{
    submissions++;
    expect(message).toContain('T20 4 / kontroll 2');
    expect(damage).toBe('Skada');
    original=result;
    throw Error('Timeout');
  },{direct:true,resume:()=>original?Promise.resolve({result:original}):null}),
  dbJson:async()=>{throw Error('Unexpected non-atomic write')}
 });
 const run=()=>win.combatResolveAttackAction(actor,target,action,weapon,'melee');
 await expect(run()).rejects.toThrow('Timeout');
 expect(await run()).toMatchObject({resolution_id:'same-roll',hit_resolved:true,roll:4,confirmation_roll:2,
  parry_decision:'unavailable',damage:{net_damage:4},hit_location:{key:'head'}});
 expect([rolls,damageWrites,submissions]).toEqual([1,1,1]);
});
