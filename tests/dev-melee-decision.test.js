import {it,expect,vi} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {createMeleeDecision} from '../features/map/melee-decision.js';

const [id,campaign,hero,target,attack,parry,user]=Array.from({length:7},()=>crypto.randomUUID());
const open={resolution_id:crypto.randomUUID(),success:true,attack_mode:'melee',outcome:'success',
  hit_resolved:false,awaiting_parry:true,roll:8,moved_before_attack:true};
const erf={item_key:'test',item_group:'skills',amount:1};
const damage={kp_before:8,kp_after:4,net_damage:4,defeated:false};
const reaction={success:false,roll:18};
const close={...open,roll:1,hit_resolved:true,awaiting_parry:false,parry_decision:'failed',
  parry_action_id:parry,parry:reaction,damage,hit_location:{key:'arm'}};
it('persists decisions atomically, replays matching receipts and rejects stale outcomes',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
   create role anon; create role authenticated; create schema auth; create schema private;
   create function auth.uid() returns uuid language sql as 'select ''${user}''::uuid';
   create function private.is_admin() returns bool language sql as 'select false';
   create function private.is_campaign_gm(uuid) returns bool language sql as
    'select current_setting(''test.role'')=''gm''';
   create table combat_instances(id uuid,campaign_id uuid,status text,phase text,round_number int,
    active_actor_id uuid,settings jsonb);
   create table combat_actions(id uuid,combat_id uuid,campaign_id uuid,combatant_id uuid,round_number int,
    action_type text,status text,target_combatant_id uuid,result jsonb,updated_at timestamptz);
   create table combatants(id uuid,combat_id uuid,campaign_id uuid,status text,current_kp int,source_type text,
    source_id uuid,updated_at timestamptz);
   create table combat_log(combat_id uuid,campaign_id uuid,round_number int,phase text,actor_id uuid,
    target_id uuid,event_type text,message text check(message<>'fail'),details jsonb,player_visible bool);
   create table awards(n int);
   create function public.award_character_erf(uuid,text,text,int,text) returns jsonb language plpgsql as $$
    begin
     if exists(select from public.awards) then raise exception 'Färdigheten har redan tjänat ERF under den aktuella viloperioden.';end if;
     insert into public.awards values($4);
     return jsonb_build_object('awarded',$4,'new_erf',4);
    end $$;
   insert into combat_instances values('${id}','${campaign}','active','movement',2,'${hero}','{"origin":"adventure"}');
   insert into combatants values ('${hero}','${id}','${campaign}','active',9,'character','${user}'),
    ('${target}','${id}','${campaign}','active',8,'npc',null);
   insert into combat_actions values ('${attack}','${id}','${campaign}','${hero}',2,'attack','planned',null,'{}');
   grant usage on schema auth,private to authenticated;
   grant all on all tables in schema public to authenticated;
  `);
  await db.exec(readFileSync('supabase/migrations/20261213191305_dev_combat_resolve_hit.sql','utf8'));
  await db.exec(readFileSync('supabase/migrations/20261224232013_dev_combat_decision_recovery.sql','utf8'));
  const save=async(result,message='ok',award=null)=>(await db.query(
   'select dev_melee_decision($1,$2,$3,$4,$5,$6,$7,$8,$9) as receipt',
   [id,2,attack,hero,target,result,message,'hit',award])).rows[0].receipt;
  const state=async()=>(await db.query(`select current_kp as kp,(select count(*)::int from combat_log) as logs,
   (select count(*)::int from public.awards) as awards from combatants where id='${target}'`)).rows[0];
  await db.exec("set role authenticated;set test.role='player'");
  await expect(save(open)).rejects.toThrow();
  await db.exec("set test.role='gm'");
  await expect(save(open,'fail',erf)).rejects.toThrow(/check constraint/);
  expect(await state()).toEqual({kp:8,logs:0,awards:0});
  expect((await save(open,'ok',erf)).result.erf.awarded).toBe(1);
  expect((await save(open)).result.erf.awarded).toBe(1);
  await expect(save({...open,roll:2})).rejects.toThrow();
  await expect(save(close)).rejects.toThrow();
  await db.exec(`insert into combat_actions values ('${parry}','${id}','${campaign}','${target}',2,'parry','resolved',
    '${hero}','{"reaction_to_action_id":"${attack}","success":false,"roll":18}')`);
  await expect(save({...close,damage:{...damage,kp_before:7}})).rejects.toThrow(/KP/);
  await expect(save(close,'fail')).rejects.toThrow(/check constraint/);
  expect(await state()).toEqual({kp:8,logs:1,awards:1});
  expect(await save({...close,moved_before_attack:false})).toMatchObject({
    current_kp:4,result:{roll:8,parry_decision:'failed',moved_before_attack:true}});
  await expect(save(close)).rejects.toThrow();
  expect(await state()).toEqual({kp:4,logs:3,awards:1});
  await db.exec("update combat_actions set status='planned' where action_type='attack';delete from combat_actions where action_type='parry'");
  expect((await save(open,'ok',erf)).result.erf).toMatchObject({awarded:0,locked:true});
  await db.exec(`insert into combat_actions values ('${parry}','${id}','${campaign}','${target}',2,'parry','resolved',
    '${hero}','{"reaction_to_action_id":"${attack}","success":true,"roll":4}')`);
  await expect(save(close)).rejects.toThrow(/Pareringen/);
  const stopped={...close,parry_decision:'parried',parry:{success:true,roll:4}};
  expect((await save(stopped)).result).not.toHaveProperty('damage');
  expect(await state()).toEqual({kp:4,logs:5,awards:1});
  await db.exec("update combat_actions set status='planned' where action_type='attack';delete from combat_actions where action_type='parry'");
  await save(open);
  const declined={...open,hit_resolved:true,awaiting_parry:false,parry_decision:'declined',hit_location:{key:'head'},
    damage:{kp_before:4,kp_after:0,net_damage:7,defeated:true}};
  expect(await save(declined,null)).toMatchObject({current_kp:0,status:'dead'});
  expect(await save(declined,null)).toMatchObject({current_kp:0,status:'dead'});
  expect(await state()).toEqual({kp:0,logs:7,awards:1});
  await db.exec("update combat_actions set status='planned',result='{}';update combatants set current_kp=8,status='active'");
  const direct={...open,roll:4,confirmation_roll:2,outcome:'special',parry_decision:'unavailable',
    awaiting_parry:false,hit_resolved:true,hit_location:{key:'head'},damage};
  await expect(save(direct,'fail')).rejects.toThrow(/check constraint/);
  expect(await state()).toEqual({kp:8,logs:7,awards:1});
  await expect(save({...direct,damage:{...damage,kp_after:6}})).rejects.toThrow(/KP/);
  expect(await save(direct)).toMatchObject({current_kp:4,result:direct});
  expect(await save(direct)).toMatchObject({current_kp:4,result:direct});
  await expect(save({...direct,roll:15})).rejects.toThrow();
  expect(await state()).toEqual({kp:4,logs:9,awards:1});
  await db.exec("update combat_actions set status='planned',result='{}'");
  const miss={...open,roll:15,outcome:'fail',success:false,hit_resolved:true,awaiting_parry:false};
  await expect(save({...miss,damage})).rejects.toThrow();
  expect(await save(miss)).toMatchObject({current_kp:4,result:miss});
  expect(await save(miss)).toMatchObject({current_kp:4,result:miss});
  expect(await state()).toEqual({kp:4,logs:10,awards:1});
 }finally{await db.close()}
},20000);

it('only falls back on a known missing function, never an ambiguous error or an invalid receipt',async()=>{
 const fight={id,status:'active',phase:'movement',round_number:2,active_actor_id:hero};
 const rpc=vi.fn().mockRejectedValueOnce(Error('timeout')).mockResolvedValueOnce({id:target,result:open})
   .mockRejectedValueOnce(Object.assign(Error('Could not find the function public.dev_melee_decision(...)'),{status:404}));
 const commit=createMeleeDecision({active:true,id},rpc,()=>fight);
 const run=()=>commit({id:attack,combat_id:id,combatant_id:hero,round_number:2},{id:hero},{id:target},close);
 await expect(run()).rejects.toThrow('timeout');
 await expect(run()).rejects.toThrow(/Kvittot/);
 await expect(run()).rejects.toThrow('Could not find');
 expect(rpc).toHaveBeenCalledTimes(3);
 const fresh=createMeleeDecision({active:true,id},rpc,()=>fight);
 rpc.mockRejectedValueOnce(Object.assign(Error('Could not find the function public.dev_melee_decision(...)'),{status:404}));
 const runFresh=()=>fresh({id:attack,combat_id:id,combatant_id:hero,round_number:2},{id:hero},{id:target},open);
 expect(await runFresh()).toBe(null);expect(await runFresh()).toBe(null);
 expect(rpc).toHaveBeenCalledTimes(4);
});

it('recovers the original decision after timeout, reload and a lost acknowledgement',async()=>{
 const fight={id,status:'active',phase:'movement',round_number:2,active_actor_id:hero};
 const act={id:attack,combat_id:id,combatant_id:hero,round_number:2,status:'planned'};
 const actor={id:hero},enemy={id:target};
 const storage=new Map();
 vi.stubGlobal('sessionStorage',{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)});
 try{
  const rpc=vi.fn().mockRejectedValue(Object.assign(Error('Timeout'),{status:504}));
  const init=()=>createMeleeDecision({active:true,id},rpc,()=>fight,()=>user,async()=>{});
  const direct={...open,hit_resolved:true,awaiting_parry:false,parry_decision:'unavailable',damage,hit_location:{key:'head'}};
  await expect(init()(act,actor,enemy,direct,'attack','hit')).rejects.toThrow(/samma mål/);
  expect(rpc).toHaveBeenCalledTimes(4);
  const retry=init();
  expect(()=>retry.resume(act,actor,{id:hero})).toThrow(/samma mål/);
  rpc.mockResolvedValueOnce({id:target,status:'active',current_kp:4,result:direct});
  const [a,b]=await Promise.all([retry.resume(act,actor,enemy),retry.resume(act,actor,enemy)]);
  expect(a).toEqual(b);
  expect(rpc).toHaveBeenCalledTimes(5);
  for(const [,body] of rpc.mock.calls)expect(body).toEqual(rpc.mock.calls[0][1]);
  expect(init().resume(act,actor,enemy)).toBeNull();
 }finally{vi.unstubAllGlobals()}
});
