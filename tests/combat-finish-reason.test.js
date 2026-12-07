import {test, expect} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read = name=>readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8');

test('close and reason commit together, and a repeated request cannot recover twice or change the reason', async()=>{
 const db=new PGlite();
 const battle=crypto.randomUUID(),campaign=crypto.randomUUID(),ammo=crypto.randomUUID(),actor=crypto.randomUUID();
 try {
  await db.exec(`
   create role authenticated;create role anon;create schema private;
   create function private.is_admin() returns bool language sql as 'select false';
   create function private.is_campaign_gm(uuid) returns bool language sql as
    'select current_setting(''fixture.role'',true)=''gm''';
   create table combat_instances(id uuid primary key,campaign_id uuid,status text,settings jsonb,completed_at timestamptz,updated_at timestamptz);
   create table combat_ammunition_spends(action_id uuid,combat_id uuid,combatant_id uuid,character_id uuid,
    projectile_key text,created_at timestamptz,recovered bool,recovery_attempted bool);
   create table characters(id uuid,data jsonb,updated_at timestamptz);
   create table combatants(id uuid,state jsonb,updated_at timestamptz);
   create table rule_projectile_types(projectile_key text,name text);
   insert into combat_instances(id,campaign_id,status,settings) values ('${battle}','${campaign}','paused','{"other":"keep"}');
   insert into combat_ammunition_spends values ('${ammo}','${battle}','${actor}',null,'arrow',now(),false,false);
  `);
  const baseline=read('20261030091654_development_schema_baseline.sql');
  const fn=baseline.indexOf('CREATE OR REPLACE FUNCTION "public"."combat_finish_and_recover"');
  await db.exec(baseline.slice(fn,baseline.indexOf('\n\n\nALTER FUNCTION',fn)));
  await db.exec(read('20261207110000_combat_finish_reason.sql'));
  const close=(reason,percent=85)=>db.query('select combat_finish_and_recover_with_reason($1,false,$2,$3) as receipt',[battle,percent,reason]);
  await db.exec("set role authenticated;set fixture.role='player'");
  await expect(close('party_fled')).rejects.toThrow('Bara SL');
  await db.exec("set fixture.role='gm'");
  await expect(close(null)).rejects.toThrow('Välj hur');
  await expect(close('party_fled',100)).rejects.toThrow('80 och 90');
  await db.exec('reset role');
  expect((await db.query('select status,settings from combat_instances')).rows).toEqual([{status:'paused',settings:{other:'keep'}}]);
  await db.exec('set role authenticated');
  expect((await close('party_fled')).rows[0].receipt).toMatchObject({total:1,allowed:false});
  expect((await close('party_fled')).rows[0].receipt).toEqual({allowed:false});
  await expect(close('interrupted')).rejects.toThrow('redan avslutad');
  await db.exec('reset role');
  const persisted=(await db.query('select * from combat_instances')).rows[0];
  expect(persisted).toMatchObject({status:'completed',settings:{other:'keep',finish_reason:'party_fled',finish_recovery_allowed:false}});
  expect(persisted.completed_at).toBeTruthy();
  expect((await db.query('select recovery_attempted,recovered from combat_ammunition_spends')).rows).toEqual([{recovery_attempted:true,recovered:false}]);
 }finally{await db.close()}
},30000);

test('offers SL a decision before next initiative without counting a hidden living enemy as fallen',async()=>{
 const code=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
 const block=(from,to)=>code.slice(code.indexOf(from),code.indexOf(to,code.indexOf(from)));
 const actor={id:'hero',name_snapshot:'Astrid',side:'heroes',status:'active',current_kp:10};
 const hiddenEnemy={id:'guard',side:'enemies',status:'active',current_kp:7,visible_to_players:false};
 const trace=[];
 let next='finish';
 const context={
  activeCombat:{id:'battle',round_number:4,status:'active'},combatants:[actor,hiddenEnemy],
  centralCampaignId:'campaign',combatMovementPlan:null,
  combatActiveActor:()=>actor,combatCanEndTurn:()=>true,combatCloseRowActionMenu(){},combatTurnOrderIds:()=>['hero'],
  combatTickAreaStay:async()=>{},combatTickOngoingEffects:async()=>{},combatInitiativeEligible:row=>row.status==='active',
  combatMovementMaximum:()=>15,loadActiveCombat:async()=>{},combatRollAndApplyInitiative:async()=>trace.push('initiative'),
  console,alert:msg=>{throw Error(msg)},dbJson:async key=>trace.push(key),
  window:{aleaAskEncounterEnemyOutcome:async()=>{trace.push('ask');return next},combatFinishAndRecover:async()=>trace.push('finish')}
 };
 runInNewContext(block('function combatAllEnemiesDefeated(','async function combatAskEnemyOutcome(')+
  block('let combatRoundClosePrompt=','async function loadActiveCombat('),context);
 await context.endCombatTurn(null,actor.id);
 expect(trace).not.toContain('ask');
 expect(trace).toContain('initiative');
 hiddenEnemy.status='defeated';hiddenEnemy.current_kp=0;
 trace.length=0;
 await context.endCombatTurn(null,actor.id);
 expect(trace).toEqual(['ask','finish']);
 next=null;trace.length=0;
 await context.endCombatTurn(null,actor.id);
 expect(trace).toEqual(['ask']);
 next='continue';trace.length=0;
 await context.endCombatTurn(null,actor.id);
 expect(trace[0]).toBe('ask');
 expect(trace).toContain('initiative');
});
