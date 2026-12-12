import {beforeAll,afterAll,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {icarusDB,id} from './fixtures/icarus-db.mjs';

const sql=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const fight=id(1),player=id(2),sl=id(3),other=id(4);
let db;
const row=async(text,args=[])=>(await db.query(text,args)).rows[0];
async function state(){
  return (await row("select private.adventure_player_turn($1,'state','{}')->>'version' as v",[fight])).v;
}
async function run(changes={},inTransaction=false){
  const values={fight,actor:player,nonce:id(8),version:changes.version??await state(),x:3,y:5,nx:4,ny:5,cost:1,...changes};
  await db.exec('set role authenticated');
  try{return (await row('select public.kandra_step($1,$2,$3,$4,$5,$6,$7,$8,$9) as result',Object.values(values))).result;}
  finally{if(!inTransaction)await db.exec('reset role');}
}
beforeAll(async()=>{
  db=await icarusDB();
  const turns=sql('supabase/migrations/20261209051612_adventure_player_turns.sql');
  const live=sql('supabase/migrations/20261208203000_encounter_live_motion.sql');
  await db.exec(`
    create schema kandra;
    create function kandra.assert_dev(uuid) returns void language sql as $$select$$;
    create function kandra.campaign() returns uuid language sql as $$select '${other}'::uuid$$;
    create function kandra.id(text) returns uuid language sql as $$select case $1 when 'user-sl' then '${sl}'::uuid when 'user-magiker' then '${player}'::uuid end$$;
    create or replace function auth.uid() returns uuid language sql as $$select current_setting('fixture.uid')::uuid$$;
    set fixture.uid='${player}';
    create or replace function private.is_campaign_gm(uuid) returns boolean language sql as $$select false$$;
    create table campaigns(id uuid primary key,created_by uuid,name text);
    insert into campaigns values ('${fight}','${sl}','Kandra · isolerat tidsprov 1');
    create table characters(id uuid primary key,campaign_id uuid,owner_id uuid,is_npc bool);
    insert into characters values ('${player}','${fight}','${player}',false);
    create table campaign_members(campaign_id uuid,user_id uuid,role text);
    insert into campaign_members values ('${fight}','${player}','player');
    create function private.is_campaign_member(uuid) returns boolean language sql as $$select exists(select from public.campaign_members where user_id=auth.uid() and campaign_id=$1)$$;
    create table game_sessions(id uuid,campaign_id uuid,status text);
    insert into game_sessions values ('${fight}','${fight}','active');
    alter table combat_instances add primary key(id),add active_responder_id uuid;
    alter table combatants add primary key(id),add source_type text default 'character',add source_id uuid default '${player}',add visible_to_players bool default true;
    alter table adventure_map_figures add player_visible bool default true;
    create table combat_actions(id uuid,combat_id uuid,round_number int,status text);
    create table combat_log(combat_id uuid,event_type text,details jsonb);
    update combatants set movement_remaining=7;
    create table cues(actor uuid,kind text,path jsonb);
    create or replace function private.adventure_emit(uuid,uuid,uuid,text,jsonb) returns void language sql as $$insert into public.cues values ($2,$4,$5)$$;
    drop function private.adventure_live_access(uuid);
    ${live.slice(live.indexOf('create function private.adventure_live_access'),live.indexOf('create policy read_active_motion'))}
    drop function private.adventure_motion_visible(uuid,uuid,jsonb);
    ${turns.slice(0,turns.indexOf('create or replace function public.move_adventure'))}
    drop function private.turn_roster(uuid,uuid);
    ${turns.slice(turns.indexOf('create table private.adventure_summons'),turns.indexOf('-- The casting round'))}
    grant usage on schema private to authenticated;
    ${sql('ops/kandra/server-step/install.sql')}
    insert into private.kandra_step_trials(fight,campaign,expires) values ('${fight}','${fight}',now()+interval '1 hour');
  `);
},30000);
afterAll(()=>db.close());
it('rejects invalid input and stale versions before disclosing a hidden cause',async()=>{
  for(const args of [{nonce:null},{version:'0'.repeat(32)},{actor:other},{x:2},{nx:6},{ny:null},{cost:2}]){
    await expect(run(args)).rejects.toThrow('Steget kunde inte bekräftas');
  }
  expect(await row('select count(*)::int as n from cues')).toEqual({n:0});
});
it('rolls back illegal changes even when input is well formed',async()=>{
  for(const stmt of [
    "update private.kandra_step_trials set expires=now()",
    "update campaigns set name='Revolutionen i Kandra'",
    "update game_sessions set status='closed'",
    "update combat_instances set status='paused'",
    "update combat_instances set active_actor_id=null",
    "update combatants set visible_to_players=false",
    "update combatants set movement_remaining=4",
    "update combatants set flying=true",
    "update combatants set movement_remaining=8",
    "update campaign_maps set fully_revealed=false",
    "update campaign_members set role='gm'",
    "update characters set owner_id=null",
    "update adventure_map_figures set q=1",
    `insert into private.adventure_turn_mail values ('${fight}',gen_random_uuid(),'${player}','${player}','{}','x','running',now()+interval '15 seconds')`,
    `insert into combat_log values ('${fight}','gm_hex_trigger','{"trigger_status":"armed"}')`,
    `insert into combatant_effects(combat_id,combatant_id,status) values ('${fight}','${player}','active')`,
    `insert into combat_actions values(gen_random_uuid(),'${fight}',2,'pending')`,
    `insert into combat_hexes values ('${fight}',4,5,'blocked','wall')`,
    `insert into combatants(id,combat_id,campaign_id,q,r,status,visible_to_players) values ('${other}','${fight}','${fight}',4,5,'active',false)`,
    `create or replace function private.adventure_emit(uuid,uuid,uuid,text,jsonb) returns void language plpgsql as $$begin raise exception 'late failure';end$$`
  ]){
    await db.exec('begin;'+stmt);
    try{
      await db.exec('savepoint before_state');
      const version=await state().catch(async()=>{await db.exec('rollback to before_state');return '0'.repeat(32);});
      await db.exec('savepoint denied');
      await expect(run({version},true),stmt).rejects.toThrow('Steget kunde inte bekräftas');
      await db.exec('rollback to denied');
      expect(await row('select q from combatants where id=$1',[player])).toEqual({q:3});
    }finally{await db.exec('rollback');}
  }
});
it('disables and reenables only an enrolled test copy without changing movement',async()=>{
  const trial=sql('ops/kandra/server-step/trial.sql')
    .replaceAll(":'campaign'", "'"+fight+"'").replaceAll(":'fight'", "'"+fight+"'");
  const change=enable=>db.exec(trial.replaceAll(":'enable'", "'"+enable+"'"));
  await change(false);
  await expect(run()).rejects.toThrow('Steget kunde inte bekräftas');
  await change(true);
  expect(await row('select q,r,movement_remaining::int as remaining from combatants')).toEqual({q:3,r:5,remaining:7});
});
it('uses authenticated grants, updates the shared figure and emits only once across retries',async()=>{
  expect(await row("select has_table_privilege('authenticated','private.kandra_step_trials','SELECT') as allowed")).toEqual({allowed:false});
  expect(await row("select has_function_privilege('anon','public.kandra_step(uuid,uuid,uuid,text,int,int,int,int,int)','EXECUTE') as allowed")).toEqual({allowed:false});
  const version=await state();
  expect(await run({version})).toEqual({id:id(8),repeated:false});
  expect(await run({version})).toEqual({id:id(8),repeated:true});
  await expect(run({version,ny:4})).rejects.toThrow();
  await expect(run({version,nonce:id(9)})).rejects.toThrow();
  expect(await row('select q,r,movement_remaining::int as remaining from combatants')).toEqual({q:4,r:5,remaining:6});
  expect(await row('select q,r from adventure_map_figures')).toEqual({q:4,r:5});
  expect((await db.query('select * from cues')).rows).toEqual([{actor:player,kind:'move',path:[[3,5],[4,5]]}]);
  expect(await state()).not.toBe(version);
});
