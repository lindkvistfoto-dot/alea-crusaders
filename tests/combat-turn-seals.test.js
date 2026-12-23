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

it('leaves legal steps open after an attack and only then suggests ending the turn',()=>{
  const {actor,act,tools}=turn(4);
  const action=act('attack','planned');
  expect(tools().attack.seal).toBe('');
  action.status='resolved';
  action.result={success:false};
  expect(tools().attack.seal).toBe('done');
  expect(tools().move.enabled).toBe(true);
  expect(tools().end.seal).toBe('');
  actor.movement_remaining=9;
  const row=tools();
  expect(row.move).toMatchObject({enabled:false,seal:'done'});
  expect(row.move.button).toContain('Halv förflyttning klar');
  expect(row.end.seal).toBe('end');
  action.status='cancelled';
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
