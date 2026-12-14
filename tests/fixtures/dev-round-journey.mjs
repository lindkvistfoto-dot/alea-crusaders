// Local PostgreSQL only. Real runtime decisions, real spell expiry trigger,
// ERF engine and turn RPCs. Fixed dice, map geometry and local REST adapter.
import {expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createMeleeDecision} from '../../features/map/melee-decision.js';
import {createRoundTransition} from '../../features/map/round-transition.js';
import {elementalRounds,firstTurns,expiring} from '../../features/map/elemental-rounds.js';
import {encounterLights} from '../../features/map/salamander.js';
const runtime=readFileSync('features/combat/runtime.js','utf8');
function slice(start,end){
 const i=runtime.indexOf(start),j=runtime.indexOf(end,i);
 if(i<0||j<i)throw Error(start);
 return runtime.slice(i,j);
}

export async function prepareRounds({db,sql,id,fight,hero,gm,player,other,pet,enemy,call}){
 const base=sql('20261030091654_development_schema_baseline');
 const award=base.slice(base.indexOf('CREATE OR REPLACE FUNCTION "public"."award_character_erf"'),
   base.indexOf('ALTER FUNCTION "public"."award_character_erf"'));
 const cast=id(60),attack=id(61);
 await db.exec(`
   alter table combat_instances add initiative jsonb default '{}',add active_responder_id uuid;
   alter table combatants add updated_at timestamptz not null default now();
   alter table combat_log add target_id uuid;
   alter table combat_actions add updated_at timestamptz;
   alter table characters add data jsonb default '{"weapons":[{"equipId":"w","erf":0}]}', add updated_at timestamptz;
   create table campaign_day_state(campaign_id uuid,day_number int,erf_cycle int,rest_hours int);
   insert into campaign_day_state values ('${fight}',1,1,8);
   create table character_rest_state(character_id uuid,campaign_id uuid,erf_cycle int,last_day_number int,
     last_rest_hours int,last_erf_reset_day int,updated_at timestamptz);
   create table character_erf_awards(id uuid default gen_random_uuid(),campaign_id uuid,character_id uuid,
     item_group text,item_key text,day_number int,erf_cycle int,amount int,reason text,awarded_by uuid,
     unique(campaign_id,character_id,item_group,item_key,erf_cycle));
   ${award}
   grant usage on schema auth to authenticated;grant select on campaign_members to authenticated;
   grant select,update,insert on combat_instances,combatants,combat_actions,combat_log to authenticated;
   delete from combatants where id='${pet}';
   update campaign_npcs set npc_key='eldsalamander_frammanad';
   update combat_instances set phase='movement',initiative='{"status":"resolved","order":["${hero}"]}';
   update combatants set state='{"initiative_rank":1,"smi":15,"keep":true}' where id='${hero}';
   update combatants set visible_to_players=false,state='{}' where id='${enemy}';
   insert into combat_actions(id,combat_id,campaign_id,combatant_id,round_number,action_type,status,result,source_data)
     values ('${cast}','${fight}','${fight}','${hero}',1,'spell','resolving','{}',
     '{"spell_name":"FRAMMANA/SKICKA BORT ELEMENTAR – ELD (F)","spell_fv":2,"effect_grade":1,"magic_binding":{"kind":"manual"}}');
   ${sql('20261213191305_dev_combat_resolve_hit')}
   ${sql('20261213194649_dev_round_transition')}
 `);
 const query=async(q,args=[])=>(await db.query(q,args)).rows;
 const one=async(q,args=[])=>(await query(q,args))[0];
 const events=[],writes=[],weapon={equipId:'w',name:'Test'};
 let dice=0,user=gm,lastFinish;
 const rpc=async(name,args)=>{
  writes.push(name);
  if(args.p_initiative)lastFinish=args;
  if(!['dev_round_transition','dev_melee_decision'].includes(name))throw Error(name);
  const fields=Object.keys(args).map((key,i)=>key+' => $'+(i+1)).join(',');
  await db.exec(`savepoint decision;set role authenticated;set fixture.uid='${user}'`);
  try{return (await one('select public.'+name+'('+fields+') receipt',Object.values(args))).receipt}
  catch(e){await db.exec('rollback to decision');throw e}
  finally{await db.exec('release decision;reset role')}
 };
 const read=async()=>{
  ctx.activeCombat=(await one('select to_jsonb(i) row from combat_instances i')).row;
  ctx.combatants=(await query('select to_jsonb(a) row from combatants a order by sort_order')).map(a=>a.row);
  ctx.combatActions=await query('select * from combat_actions');
 };
 const actor=key=>ctx.combatants.find(row=>row.id===key);
 const dbJson=async(path,{method,body}={} )=>{
  if(path.startsWith('campaign_npcs?'))return query('select * from campaign_npcs');
  const [table,filters]=path.split('?'),row=JSON.parse(body);
  writes.push(table);
  if(!['combat_instances','combat_actions','combat_log','combatants'].includes(table))throw Error(path);
  if(Array.isArray(row)){
   expect(table).toBe('combat_log');
   return query('insert into combat_log select * from jsonb_populate_recordset(null::combat_log,$1)',[JSON.stringify(row)]);
  }
  const fields=Object.keys(row).filter(k=>!['action_plan','created_by','slot_key','sequence','phase'].includes(k)||
    (k==='phase'&&table!=='combat_actions'));
  const params=fields.map(k=>row[k]);
  if(method==='POST')return query('insert into '+table+'('+fields.join(',')+') values ('+
    fields.map((_,i)=>'$'+(i+1)).join(',')+') returning *',params);
  expect(method).toBe('PATCH');
  params.push(new URLSearchParams(filters).get('id').slice(3));
  return query('update '+table+' set '+fields.map((k,i)=>k+'=$'+(i+1)).join(',')+' where id=$'+params.length+' returning *',params);
 };
 const context={gm:true,id:fight,active:true};
 const ctx={console,crypto,window:{aleaRoundTransition:createRoundTransition(context,rpc)},activeUser:()=>({id:gm}),
  centralCampaignId:fight,dbJson,loadActiveCombat:read,alert:msg=>{throw Error(msg)},combatCanManage:()=>true,
  combatCannotAct:()=>false,combatHideMagicResultPopup(){},combatOutcomeLabel:String,combatAwardSpellErf:()=>null,
  combatExpertRoll:async(label,fv,d)=>d.kind==='parry'?{outcome:'fail',success:false,roll:19}:{outcome:'success',success:true,roll:d.kind==='magic'?2:5},
  combatSourceStats:()=>({current_kp:9,max_kp:9,movement_max:10,movement_remaining:10,smi:10}),
  combatGmPlacementId:null,combatGmIsReserve:r=>r.state.in_reserve,combatRuntimeHexCells:()=>[{q:4,r:4}],
  combatTerrainIsWall:()=>false,combatFootprintCanStand:()=>true,
  aleaElementals:{firstTurns,duration:elementalRounds,
   depart:round=>events.push(...expiring(ctx.combatants,round).map(r=>'exit '+r.id))},
  combatActiveActor:()=>actor(ctx.activeCombat.active_actor_id),combatCanEndTurn:()=>true,combatCloseRowActionMenu(){},
  document:{documentElement:{classList:{contains:()=>true}}},combatInitiativeVisuals:new Map(),
  combatMovementPlan:null,combatTickAreaStay:async()=>{},combatTickOngoingEffects:async()=>{},
  combatEffectiveAttribute:a=>a.state.smi,combatRollD10:()=>{events.push('roll');dice++;return 5},
  COMBAT_INITIATIVE_COLORS:['red','green','blue'],combatNumber:(n,f)=>n==null?f:Number(n),
  combatAttackFv:()=>12,combatStartMeleeFx:()=>null,combatDevelopmentWeaponSwing:()=>false,
  combatWeaponKey:()=>weapon.equipId,combatWeaponCategory:()=>'',combatCanParryAttack:()=>true,
  combatCharacterSource:()=>null,combatWeaponSkillTarget:()=>null,awardCharacterErfItem:()=>{throw Error('separate ERF write')},
  aleaMeleeDecision:createMeleeDecision(context,rpc,()=>ctx.activeCombat),
  combatParryConfirmBusy:false,combatChosenAction:()=>null,combatBreakKey:()=>null,
  combatPendingParryOpportunity:()=>({attacker:actor(hero),defender:actor(enemy),
    attack:ctx.combatActions.find(a=>a.id===attack),options:[{key:'test',fv:8,name:'Test',slot:'primary',kind:'weapon'}]}),
  combatActionWeapon:()=>weapon,combatResolveHitLocation:()=>({label:'Arm'}),
  combatArmorAbsorption:()=>({absorption:2}),combatProtectionValue:()=>({points:1}),
  combatRollGrossDamage:()=>({gross:6,damageRolls:[],weaponSpec:{},bonusSpec:{}})
 };
 runInNewContext([
  slice('function combatIsOnBattlefield(','function combatInitiativeDiceMap('),
  slice('async function combatRollAndApplyInitiative(','function combatCaptureInitiativeForReset('),
  slice('function combatMovementMaximum(','function combatMovementSpent('),
  slice('function combatTurnOrderIds(','function combatCanEndTurn('),
  slice('let combatRoundClosePrompt=','async function loadActiveCombat('),
  slice('function combatMagicPsyCost(','function combatItemSpellSources('),
  slice('async function combatCastManualSpell(','async function combatApplySpellHealing('),
  slice('async function combatChooseGmHex(','async function combatReturnToReserve('),
  slice('const ELEMENTAL_SUMMON_TEMPLATES=','async function combatDismissElemental('),
  slice('function combatOutcomeEarnsErf(','/* v0.35.21'),
  slice('async function combatResolveAttackAction(','async function rollCombatAttack('),
  slice('async function chooseCombatParry(','function combatReactionPromptHtml('),
  slice('async function combatResolveDamage(','async function combatRollGrossDamage(')
 ].join('\n'),ctx);
 await read();
 return {compare,journey};
 async function compare(){
  // Seven eligible actors, no effects or undo writes. Replay identical dice
  // on the same initial rows, excluding timestamps from the comparison.
  const order=[hero,enemy,...Array.from({length:5},(_,i)=>id(70+i))];
  for(const key of order.slice(2))await db.query(
   `insert into combatants(id,combat_id,campaign_id,source_type,name_snapshot,state,status,visible_to_players,q,r)
    values ($1,$2,$2,'monster','Test','{}','active',true,1,1)`,[key,fight]);
  for(const [i,key] of order.entries())await db.query(
   'update combatants set sort_order=$1,state=$2,visible_to_players=true where id=$3',
   [i,{initiative_rank:i+1,smi:10+i},key]);
  await db.query('update combat_instances set active_actor_id=$1,initiative=$2',[order.at(-1),{order,status:'resolved'}]);
  const grouped=ctx.window.aleaRoundTransition;
  const play=async bridge=>{
   await read();
   writes.length=dice=0;
   ctx.window.aleaRoundTransition=bridge;
   await ctx.endCombatTurn(null,order.at(-1));
   expect(dice).toBe(7);
   expect(writes).toHaveLength(bridge?3:18);
   expect(ctx.activeCombat.initiative.order).toEqual([...order].reverse());
   return {results:ctx.activeCombat.initiative.results,first:ctx.activeCombat.active_actor_id,
     actors:ctx.combatants.map(({id,state,sort_order,movement_remaining})=>({id,state,sort_order,movement_remaining})),
     log:await query('select * from combat_log order by actor_id,event_type')};
  };
  await db.exec('savepoint original');
  const before=await play(null);
  await db.exec('rollback to original');
  await read();
  user=player;
  await expect(grouped.begin(ctx.activeCombat,order.at(-1))).rejects.toMatchObject({code:'42501'});
  user=gm;
  await expect(grouped.begin({...ctx.activeCombat,round_number:0},order.at(-1))).rejects.toThrow('ändrats');
  expect(await play(grouped)).toEqual(before);
  await expect(rpc('dev_round_transition',lastFinish)).rejects.toThrow('redan avgjort');
  await db.exec('rollback to original');
  await read();
  await grouped.begin(ctx.activeCombat,order.at(-1));
  await read();
  const valid=structuredClone(lastFinish);
  valid.p_roster=Object.fromEntries(ctx.combatants.map(a=>[a.id,a.updated_at]));
  const stale=structuredClone(valid);
  stale.p_roster[hero]='2001-01-01';
  await expect(rpc('dev_round_transition',stale)).rejects.toThrow('ändrats');
  const invalid=structuredClone(valid);
  invalid.p_initiative.results.at(-1).die=11;
  await expect(rpc('dev_round_transition',invalid)).rejects.toThrow('Ogiltig');
  expect(await query("select * from combat_log where event_type='initiative'")).toHaveLength(0);
  expect((await one('select phase from combat_instances')).phase).toBe('initiative');
  // A re-opened GM frame can finish only the pending half. A stale
  // second frame must accept that result without rolling another die.
  const pending=ctx.activeCombat;
  writes.length=dice=0;
  await Promise.all([ctx.combatResumeInitiative(),ctx.combatResumeInitiative()]);
  expect(ctx.activeCombat.phase).toBe('movement');
  ctx.activeCombat=pending;
  await ctx.combatResumeInitiative();
  expect(ctx.activeCombat.phase).toBe('movement');
  expect(writes).toEqual(['dev_round_transition']);
  expect(dice).toBe(7);
  expect(await query("select * from combat_log where event_type='initiative'")).toHaveLength(7);
 }
 async function journey(){
  const action=ctx.combatActions.find(a=>a.id===cast);
  const missing={...action,source_data:{...action.source_data,spell_fv:null,school_fv:16}};
  await expect(ctx.combatCastManualSpell(actor(hero),missing)).rejects.toThrow('FV saknas');
  expect(writes).toEqual([]);
  await ctx.combatCastManualSpell(actor(hero),action);
  const spirit=ctx.combatGmPlacementId;
  expect(actor(hero).current_psy).toBe(3);
  expect(actor(spirit)).toMatchObject({status:'removed',movement_remaining:5,state:{summon_last_round:2}});
  expect((await call(player)).owned).not.toContain(spirit);
  await ctx.combatChooseGmHex(null,4,4);
  expect((await call(player)).owned).toContain(spirit);
  expect((await call(other)).owned).not.toContain(spirit);
  const lights=()=>encounterLights([{c:actor(spirit),cell:{x:1,y:2}}],40,new Map([[spirit,true]]),false,ctx.activeCombat.round_number);
  expect(lights()).toHaveLength(1);
  expect([...ctx.combatTurnOrderIds()]).toEqual([hero,spirit]);
  await ctx.endCombatTurn(null,hero);
  expect(ctx.activeCombat.active_actor_id).toBe(spirit);
  writes.length=0;
  await ctx.endCombatTurn(null,spirit);
  expect(writes).toEqual(['combat_log','dev_round_transition','dev_round_transition']);
  expect(ctx.activeCombat).toMatchObject({phase:'movement',round_number:2,active_actor_id:hero});
  expect(actor(spirit)).toMatchObject({movement_remaining:10,state:{initiative_rank:2}});
  expect(actor(hero).state.keep).toBe(true);
  expect(dice).toBe(2);
  expect((await call(player)).owned).toContain(spirit);
  await db.exec(`update combatants set visible_to_players=true where id='${enemy}';
    insert into combat_actions(id,combat_id,campaign_id,combatant_id,round_number,action_type,status,result)
    values ('${attack}','${fight}','${fight}','${hero}',2,'attack','planned','{}')`);
  await read();writes.length=0;
  const opening=await ctx.combatResolveAttackAction(actor(hero),actor(enemy),ctx.combatActions.find(a=>a.id===attack),weapon);
  expect(opening).toMatchObject({awaiting_parry:true,erf:{awarded:1}});
  await read();
  await ctx.chooseCombatParry(enemy,attack,'test');
  expect(writes).toEqual(['dev_melee_decision','combat_actions','combat_actions','dev_melee_decision']);
  expect(actor(enemy).current_kp).toBe(7);
  expect(ctx.combatActions.find(a=>a.id===attack).result).toMatchObject({hit_resolved:true,parry_decision:'failed',damage:{net_damage:3}});
  expect((await one("select dev_combat_erf($1,'weapons','w',1,'success') as result",[hero])).result).toMatchObject({locked:true,awarded:0});
  expect(await query('select * from character_erf_awards')).toHaveLength(1);
  await ctx.endCombatTurn(null,hero);
  events.length=0;
  await ctx.endCombatTurn(null,spirit);
  expect(events).toEqual(['exit '+spirit,'roll','roll']);
  expect(actor(spirit)).toMatchObject({status:'removed',state:{summon_expired:true}});
  expect(lights()).toHaveLength(0);
  expect((await call(player)).owned).not.toContain(spirit);
  expect(ctx.activeCombat.initiative.order).not.toContain(spirit);
  expect(await query("select * from combat_log where event_type='initiative'")).toHaveLength(4);
  expect(await query("select * from combat_log where event_type in ('parry','damage','attack')")).toHaveLength(3);
 }
}
