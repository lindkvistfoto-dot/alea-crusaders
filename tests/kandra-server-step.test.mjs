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
    ${sql('ops/kandra/server-step/profile.sql')}
    create table public.adventure_live_signals(encounter_id uuid,revision bigint);
    insert into public.adventure_live_signals values ('${fight}',7);
    ${sql('ops/kandra/server-step/routes.sql')}
    ${sql('ops/kandra/server-step/handoff.sql')}
    ${sql('ops/kandra/server-step/decision.sql')}
    alter table adventure_live_signals add state_revision bigint default 8;
    grant select on public.combat_instances, public.adventure_live_signals, public.combat_actions to authenticated;
    -- Test the transaction boundary. The deployed player projection is tested separately in DEV.
    create function public.encounter_board(uuid,uuid,uuid,uuid,text[],jsonb)
      returns jsonb language sql stable security invoker as $$
        select jsonb_build_object('reader',current_user,'fight',jsonb_build_object('id',$1),'actions',
          array(select jsonb_build_object('id',id) from public.combat_actions where combat_id=$1 and 'npc'=any($5)))
      $$;
    ${sql('ops/kandra/server-step/receipt.sql')}
    insert into private.kandra_step_trials(fight,campaign,expires) values ('${fight}','${fight}',now()+interval '1 hour');
  `);
},30000);
afterAll(()=>db.close());
const guard=id(27),decisionId=id(28),attackId=id(29);
async function decisionSetup(defense=false,guardQ=4){
  const active=defense?guard:player;
  await db.exec(`begin;
    alter table combatants add side text default 'heroes';
    alter table combat_actions add campaign_id uuid,add combatant_id uuid,add phase text,add action_type text,
      add slot_key text,add source_data jsonb,add target_combatant_id uuid,add sequence integer,add result jsonb,
      add player_visible boolean,add created_by uuid,add updated_at timestamptz;
    alter table combat_log add id bigserial,add campaign_id uuid,add round_number int,add phase text,add actor_id uuid,
      add target_id uuid,add message text,add player_visible boolean;
    update combatants set state='{"initiative_rank":1,"attack_profile":{"weapons":[{"fv":18,"damage":"1T4","name":"Hjältens slag"}]}}';
    insert into combatants(id,combat_id,campaign_id,q,r,status,current_kp,movement_max,movement_remaining,
      state,name_snapshot,side,source_type,source_id) values ('${guard}','${fight}','${fight}',${guardQ},5,'active',14,8,8,
      '{"initiative_rank":2,"attack_profile":{"weapons":[{"fv":18,"damage":"1T4","name":"Vaktens slag"}]}}',
      'Vakt','enemies','monster','${guard}');
    update combat_instances set active_actor_id='${active}',settings=settings||
      '{"position_scope":"battle","turn_undo_current":{"turn_start":true,"actor_id":"${active}","combat_id":"${fight}","round_number":2}}';
  `);
  if(defense)await db.exec(`insert into combat_actions(id,campaign_id,combat_id,combatant_id,target_combatant_id,
    action_type,round_number,slot_key,status,player_visible,result) values
    ('${attackId}','${fight}','${fight}','${guard}','${player}','attack',2,'primary','resolved',true,
     '{"weapon_name":"Vaktens slag","weapon_key":"npc-weapon-0","attack_mode":"melee","success":true,"awaiting_parry":true,"hit_resolved":false,"outcome":"success"}')`);
}
async function decide(v,defense=false,nonce=decisionId,key){
  return (await row('select public.kandra_decide($1,$2,$3,$4,$5,$6,$7,$8) as reply',
    [fight,player,guard,nonce,v,defense?'parry':'attack',key??(defense?'weapon:':'')+'Hjältens slag',defense?attackId:null])).reply;
}

it('matches every first and confirmation die against the existing Expert rules for FV 1–19',async()=>{
  const legacy=sql('legacy/app.js');
  const code=legacy.slice(legacy.indexOf('function expertSkillSpecialMax('),legacy.indexOf('function skillSpecialMax('));
  const resolve=new Function(code+`
    return (fv,roll,extra)=>{
      const ctx={target:fv,baseTarget:fv};
      const first=expertSkillInitialResolution(ctx,roll);
      const outcome=first.outcome||expertSkillConfirmationResolution({...ctx,skillConfirmKind:first.confirm},extra);
      return [outcome,first.confirm?extra:null,['success','perfect','special'].includes(outcome)];
    };`)();
  const rolls=(await db.query('select fv,d,e,private.kandra_expert(fv,d,e) as r from generate_series(1,19) fv,generate_series(1,20) d,generate_series(1,20) e')).rows;
  expect(rolls).toHaveLength(7600);
  expect(rolls.filter(({fv,d,e,r})=>JSON.stringify([r.outcome,r.confirmation_roll,r.success])!==JSON.stringify(resolve(fv,d,e)))).toEqual([]);
  expect(await row("select has_function_privilege('anon','public.kandra_decide(uuid,uuid,uuid,uuid,text,text,text,uuid)','EXECUTE') as allowed")).toEqual({allowed:false});
  expect(await row("select has_function_privilege('authenticated','private.kandra_expert(int,int,int)','EXECUTE') as allowed")).toEqual({allowed:false});
});

it('projects a fresh board as the player in the same transaction, or rolls back the entire choice',async()=>{
  await decisionSetup();
  try{
    const v=await state();
    const send=async names=>(await row("select public.kandra_decide_board($1,$2,$3,$4,$5,'attack','Hjältens slag',null,$6) as result",
      [fight,player,guard,decisionId,v,names])).result;
    await db.exec('set role authenticated;savepoint empty_board');
    await expect(send(['player','hidden'])).rejects.toThrow('synliga');
    await db.exec('rollback to empty_board');
    expect((await row('select count(*)::int as n from public.combat_actions')).n).toBe(0);
    const result=await send(['player','npc']);
    expect(result.snapshot.reader).toBe('authenticated');
    expect(result.projectionMs).toEqual(expect.any(Number));
    expect(Object.keys(result.timingMs).sort()).toEqual(['accessAndLocks','action','checks','delivery']);
    expect(result.cue).not.toHaveProperty('timingMs');
    expect(result.stateRevision).toBe(8);
    expect(result.snapshot.actions).toEqual([{id:result.cue.trialRoll}]);
    expect(await send(['player','npc'])).toEqual({id:decisionId,repeated:true});
  }finally{await db.exec('rollback');}
});

it('commits one server roll and one private cue without a GM inbox or second roll',async()=>{
  await decisionSetup();
  try{
    const v=await state();
    await db.exec('set role authenticated');
    const reply=await decide(v);
    expect(reply.turn.version).not.toBe(v);
    expect(reply.cue.kind).toBe('melee');
    expect(await decide(v)).toEqual({id:decisionId,repeated:true});
    await db.exec('reset role');
    const {result}=await row("select result from combat_actions where action_type='attack'");
    expect(result.roll).toBe(reply.cue.faces[0][1]);
    expect(result.awaiting_parry).toBe(result.success);
    expect(await row('select count(*)::int as n from combat_log')).toEqual({n:1});
    expect(await row('select count(*)::int as n from cues')).toEqual({n:1});
    expect(await row('select count(*)::int as n from private.adventure_turn_mail')).toEqual({n:0});
    await expect(decide(await state(),false,id(74))).rejects.toThrow('Slaget');
  }finally{await db.exec('rollback');}
});

it('rejects hidden, wrong, out-of-range, stale, over-budget and unsupported actions with no disclosure',async()=>{
  for(const clause of [
    "update combatants set visible_to_players=false where side='enemies'",
    "far",
    "update characters set owner_id=null",
    "update private.kandra_step_trials set expires=now()",
    "update combatants set movement_remaining=3 where side='heroes'",
    "update combatants set flying=true",
    "update combat_instances set status='paused'",
    "update campaign_maps set fully_revealed=false",
    "update combatants set state=jsonb_set(state,'{attack_profile,armor}','[1]')",
    "insert into combat_area_effects(combat_id) values ('"+fight+"')",
    "insert into combat_hexes values ('"+fight+"',4,5,'blocked','wall')",
    "set fixture.uid='"+sl+"'","stale","item","reaction"]){
    await decisionSetup(false,clause==='far'?7:4);
    try{
      if(!['item','stale','reaction','far'].includes(clause))await db.exec(clause);
      const v=clause==='stale'||clause.startsWith('set fixture')||clause.includes('paused')||clause.includes('fully_revealed')?'0'.repeat(32):await state();
      await db.exec('savepoint before_roll');
      await expect(decide(v,clause==='reaction',decisionId,clause==='item'?'annat':undefined),clause).rejects.toThrow('Slaget');
      await db.exec('rollback to before_roll');
      expect(await row('select count(*)::int as n from combat_actions')).toEqual({n:0});
      expect(await row('select count(*)::int as n from cues')).toEqual({n:0});
    }finally{await db.exec('rollback');}
  }
});

it('limits GM defence to a live, owned, pending attack and delivers a single versioned response to its player',async()=>{
  for(const die of [8,19]){
    await decisionSetup();
    try{
      await db.exec(`insert into campaign_members values ('${fight}','${sl}','gm');
        create schema if not exists realtime;
        create table deliveries(payload jsonb,kind text,channel text);
        create or replace function realtime.send(jsonb,text,text,boolean) returns void language sql
          as $$insert into public.deliveries values ($1,$2,$3)$$;
        create or replace function private.kandra_expert(fv int,die int,extra int) returns jsonb language sql
          as $$select '{"roll":6,"fv":18,"outcome":"success","success":true,"confirmation_roll":null}'::jsonb$$`);
      const before=await state();
      const first=await decide(before);
      const v=first.turn.version,action=first.cue.trialRoll;
      const guardRoll=async(version=v,react=action,nonce=id(95))=>(await row(
        "select public.kandra_decide($1,$2,$3,$4,$5,'guard','weapon:npc-weapon-0',$6) as result",
        [fight,guard,player,nonce,version,react])).result;
      const deny=async(stmt,...inputs)=>{
        await db.exec('savepoint bad_guard;'+stmt);
        await expect(guardRoll(...inputs)).rejects.toThrow('Slaget');
        await db.exec('rollback to bad_guard');
      };
      await deny('set role authenticated');
      await db.exec(`set fixture.uid='${sl}';
        create or replace function private.kandra_expert(fv int,die int,extra int) returns jsonb language sql
          as $$select '{"roll":${die},"fv":18,"outcome":"${die===8?'success':'fail'}","success":${die===8},"confirmation_roll":null}'::jsonb$$`);
      await deny("delete from campaign_members where role='gm'");
      await deny("update combatants set visible_to_players=false where side='enemies'");
      await deny("update combat_actions set result=result-'resolution_id'");
      await deny("set role authenticated",before);
      await deny("set role authenticated",v,id(94));
      await deny("alter table private.kandra_step_trials add check(not receipts ? '"+id(95)+"')");
      expect((await row("select current_kp from combatants where side='enemies'")).current_kp).toBe(14);
      expect((await row("select count(*)::int as n from deliveries")).n).toBe(1);
      await db.exec('set role authenticated');
      const defense=await guardRoll();
      expect(await guardRoll()).toEqual({id:id(95),repeated:true});
      await db.exec('reset role');
      await deny("set role authenticated",defense.turn.version,action,id(97));
      const sent=(await db.query('select * from deliveries order by channel')).rows;
      expect(sent).toHaveLength(2);
      const playerReply=sent.find(x=>x.channel==='alea-cues:'+fight+':'+player);
      expect(playerReply.kind).toBe('kandra-decision');
      expect(playerReply.payload).toEqual(defense.change);
      expect(defense.change).toMatchObject({next:'resume',before:v,reaction:action,version:defense.turn.version});
      expect(JSON.stringify(defense.change)).not.toMatch(/kp_before|kp_after|turn_undo|owned|created_by/);
      expect((await row("select count(*)::int as n from combat_actions where action_type='parry'")).n).toBe(1);
      const attack=(await row("select result from combat_actions where action_type='attack'")).result;
      expect(attack.hit_resolved).toBe(true);
      expect(attack.parry_decision).toBe(die===8?'parried':'failed');
      if(die!==8){
        expect(attack.hit_location.table).toBe('B');
        expect(defense.change.lossId).toBeGreaterThan(0);
        expect(attack.damage.net_damage).toBe(defense.cue.damageFace);
        expect((await row("select current_kp from combatants where side='enemies'")).current_kp).toBe(14-defense.cue.damageFace);
      }
    }finally{await db.exec('rollback');}
  }
});

it('persists a parry once, including table B damage on failure, and rolls back a late error',async()=>{
  // Force the internal die stream in the isolated database only. No test
  // face or expected outcome is accepted in the public SQL signature.
  for(const die of [8,19,20]){
    await decisionSetup(true);
    try{
      await db.exec(`create or replace function private.kandra_expert(fv int,die int,extra int) returns jsonb
        language sql as $$select '{"roll":${die},"fv":18,"outcome":"${die===8?'success':'fail'}","success":${die===8},"confirmation_roll":null}'::jsonb$$`);
      const v=await state();
      if(die===20){
        await db.exec("alter table private.kandra_step_trials add check(receipts='{}'::jsonb);savepoint guarded");
        await expect(decide(v,true)).rejects.toThrow('Slaget');
        await db.exec('rollback to guarded');
        expect(await state()).toBe(v);
        expect(await row('select count(*)::int as n from combat_log')).toEqual({n:0});
        expect(await row('select count(*)::int as n from cues')).toEqual({n:0});
        expect(await row("select current_kp from combatants where side='heroes'")).toEqual({current_kp:12});
        continue;
      }
      const reply=await decide(v,true);
      expect(reply.cue.kind).toBe('parry');
      expect(await decide(v,true)).toEqual({id:decisionId,repeated:true});
      const {result}=await row("select result from combat_actions where action_type='attack'");
      expect(result.hit_resolved).toBe(true);
      expect(result.parry_decision).toBe(die===8?'parried':'failed');
      if(die===19){
        expect(result.hit_location.table).toBe('B');
        expect(result.damage.net_damage).toBe(reply.cue.damageFace);
        expect(await row("select current_kp from combatants where side='heroes'")).toEqual({current_kp:12-result.damage.net_damage});
      }
      expect(await row("select count(*)::int as n from combat_actions where action_type='parry'")).toEqual({n:1});
    }finally{await db.exec('rollback');}
  }
});

it('hands a same-round turn to the next visible actor once and preserves both undo positions',async()=>{
  const uid=id(20),hidden=id(21);
  const setup=`
    alter table combat_instances add initiative jsonb;
    alter table combatants add current_psy int,add sort_order int,add action_plan jsonb,add side text;
    alter table combat_actions add action_type text,add result jsonb,add sequence int;
    alter table combat_log add id bigserial,add campaign_id uuid,add phase text,add actor_id uuid,
      add target_id uuid,add round_number int,add message text,add player_visible bool;
    create table combat_area_events(id bigint,combat_id uuid);
    update combatants set state='{"initiative_rank":1}';
    insert into combatants(id,combat_id,campaign_id,q,r,status,visible_to_players,name_snapshot,state,source_type)
     values ('${hidden}','${fight}','${fight}',8,5,'active',false,'Secret','{"initiative_rank":2}','monster'),
            ('${uid}','${fight}','${fight}',6,5,'active',true,'Vakt','{"initiative_rank":3}','monster');
    update combat_instances set settings=settings||'{"position_scope":"battle","turn_undo_current":
      {"turn_start":true,"actor_id":"${player}","combat_id":"${fight}","round_number":2}}',
      initiative='{"status":"resolved","order":["${player}","${hidden}","${uid}"]}';
  `;
  const call=async(version,actor=player)=> (await row('select public.kandra_end_turn($1,$2,$3,$4) as response',[fight,actor,id(30),version])).response;
  for(const clause of [
    "update combat_instances set initiative=jsonb_set(initiative,'{order}','[\""+player+"\"]')",
    "insert into combat_area_effects(combat_id) values ('"+fight+"')",
    "insert into combat_actions(combat_id,status,action_type,result) values ('"+fight+"','resolved','attack','{\"hit_resolved\":false}')",
    "update combat_instances set settings=settings-'turn_undo_current'"
  ]){
    await db.exec('begin;'+setup+clause);
    try{
      expect(await call(await state())).toEqual({id:id(30),fallback:true});
      expect(await row('select count(*)::int as n from combat_log')).toEqual({n:0});
    }finally{await db.exec('rollback');}
  }
  for(const clause of ["update characters set owner_id=null","update private.kandra_step_trials set expires=now()",
      "update combat_instances set status='paused'","update combat_instances set active_actor_id='"+uid+"'"]){
    await db.exec('begin;'+setup);
    try{
      const version=await state();
      await db.exec(clause);
      await expect(call(version),clause).rejects.toThrow('Turbytet');
    }finally{await db.exec('rollback');}
  }
  await db.exec('begin;'+setup);
  try{
    const v=await state();
    await db.exec('savepoint before_attempt');
    await expect(call('0'.repeat(32))).rejects.toThrow('Turbytet');
    await db.exec('rollback to before_attempt');
    // Simulate a failure after writing the log and actor, before the receipt.
    await db.exec("alter table private.kandra_step_trials add check(receipts='{}'::jsonb);savepoint guarded");
    await expect(call(v)).rejects.toThrow('Turbytet');
    await db.exec('rollback to guarded');
    expect(await row('select count(*)::int as n from combat_log')).toEqual({n:0});
    expect(await row('select active_actor_id from combat_instances')).toEqual({active_actor_id:player});
    expect(await state()).toBe(v);
  }finally{await db.exec('rollback');}
  await db.exec('begin;'+setup);
  try{
    const v=await state();
    await db.exec('set role authenticated');
    const sent=await call(v);
    expect(sent.turn.active).toBe(uid);
    expect(Object.keys(sent.timingMs).sort()).toEqual(['accessAndLocks','action','checks','delivery']);
    expect(Object.values(sent.timingMs).every(t=>Number.isFinite(t)&&t>=0)).toBe(true);
    expect(JSON.stringify(sent)).not.toContain(hidden);
    expect(await call(v)).toEqual({id:id(30),repeated:true});
    await db.exec('reset role');
    expect(await row("select settings->'turn_undo_current'->>'actor_id' as current,settings->'turn_undo_last'->>'actor_id' as last from combat_instances")).toEqual({current:uid,last:player});
    expect(await row("select count(*)::int as n from combat_log where event_type='turn_end'")).toEqual({n:1});
  }finally{await db.exec('rollback');}
});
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
async function change(enable){
  const trial=sql('ops/kandra/server-step/trial.sql')
    .replaceAll(":'campaign'", "'"+fight+"'").replaceAll(":'fight'", "'"+fight+"'");
  await db.exec(trial.replaceAll(":'enable'", "'"+enable+"'"));
}
it('disables and reenables only an enrolled test copy without changing movement',async()=>{
  await change(false);
  await expect(run()).rejects.toThrow('Steget kunde inte bekräftas');
  await change(true);
  expect(await row('select q,r,movement_remaining::int as remaining from combatants')).toEqual({q:3,r:5,remaining:7});
});
it('checks current walls, doors, masks and occupancy even with precompiled ground',async()=>{
  await db.exec(`update combat_instances set settings=settings||'{"position_scope":"battle"}'`);
  await change(true);
  const wall=`update campaign_map_academy set configuration='{"geometry":[{"movement":true,"closed":false,"points":[[345,210],[345,290]]}]}'`;
  try{
    expect(await row('select ground_key is not null as cached from private.kandra_step_trials')).toEqual({cached:true});
    for(const stmt of [
      wall,
      'update campaign_maps set width=360',
      'update campaign_maps set pixels_per_meter=120',
      `update campaign_map_academy set configuration='{"freeSight":{"width":90,"height":60,"runs":[[0,5]]}}'`,
      `insert into arcane_object_definitions values ('${other}',1,1);
        insert into campaign_map_objects values ('${fight}',345,250,0,1,'${other}',false,true)`,
      `insert into combat_hexes values ('${fight}',4,5,'difficult','mud')`,
      `insert into combatants(id,combat_id,campaign_id,q,r,status,visible_to_players) values ('${other}','${fight}','${fight}',4,5,'active',false)`
    ]){
      await db.exec('begin;'+stmt);
      try{await expect(run({},true),stmt).rejects.toThrow('Steget kunde inte bekräftas');}
      finally{await db.exec('rollback');}
    }
    await db.exec('begin');
    try{
      expect(await run({nonce:id(91)})).toEqual({id:id(91),repeated:false});
      expect(await row("select samples->0->'cached' as hit from private.kandra_step_trials")).toEqual({hit:true});
    }finally{await db.exec('rollback');}
    await db.exec(wall);
    await change(true);
    await expect(run()).rejects.toThrow('Steget kunde inte bekräftas');
    await db.exec("update campaign_map_academy set configuration='{}'");
    await db.exec('begin');
    try{
      await run();
      expect(await row("select samples->0->'cached' as hit from private.kandra_step_trials")).toEqual({hit:false});
    }finally{await db.exec('rollback');}
  }finally{
    await db.exec(`update combat_instances set settings=settings-'position_scope';update campaign_map_academy set configuration='{}'`);
    await change(true);
  }
});
const nearby=()=>row("select public.kandra_nearby($1,$2) as result",[fight,player]);
async function route(changes={}){
  const values={fight,actor:player,nonce:id(82),version:changes.version??await state(),x:3,y:5,nx:5,ny:5,cost:2,vx:4,vy:5,...changes};
  await db.exec('set role authenticated');
  try{return (await row('select public.kandra_route($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) as result',Object.values(values))).result;}
  finally{await db.exec('reset role').catch(()=>{});}
}
it('offers only the first two rings and matches every relevant ordinary edge',async()=>{
  const {result}=await nearby();
  const {edges}=await row("select public.adventure_movement_edges($1) as edges",[player]);
  const near=(q,r)=>Math.max(Math.abs(q-3),Math.abs(r-5),Math.abs(q+r-8))<=1;
  expect(result).toMatchObject({actor:player,q:3,r:5});
  expect(result.edges.length).toBe(30);
  expect(result.edges.map(String).sort()).toEqual(edges.filter(([x,y,a,b])=>near(x,y)||near(a,b)).map(String).sort());
  expect((await row("select has_function_privilege('anon','public.kandra_nearby(uuid,uuid)','execute') as allowed")).allowed).toBe(false);
  for(const sql of ["update private.kandra_step_trials set expires=now()","update characters set owner_id=null",
    "update campaign_maps set fully_revealed=false","update combat_instances set status='paused'",
    "set fixture.uid='"+sl+"'"]){
    await db.exec('begin;'+sql);
    try{await expect(nearby()).rejects.toThrow('Kunde inte förbereda');}finally{await db.exec('rollback');}
  }
});
it('charges each leg, returns a fresh turn, emits one path and never replays an old position',async()=>{
  const version=await state();
  await db.exec('begin');
  try{
    await db.exec("insert into combat_hexes values ('"+fight+"',4,5,'difficult','mud')");
    const receipt=await route({version,cost:3});
    expect(receipt).toMatchObject({actor:player,q:5,r:5,remaining:4,turn:{version:await state(),active:player},revision:7});
    expect(receipt.turn.version).not.toBe(version);
    expect(await route({version,cost:3})).toEqual({id:id(82),repeated:true});
    expect((await row('select q,r,movement_remaining::int as remaining from combatants'))).toEqual({q:5,r:5,remaining:4});
    expect((await db.query('select * from cues')).rows).toEqual([{actor:player,kind:'move',path:[[3,5],[4,5],[5,5]]}]);
    expect(await row('select q,r from adventure_map_figures')).toEqual({q:5,r:5});
    await expect(route({version,cost:3,vx:3})).rejects.toThrow();
  }finally{await db.exec('rollback');}
});
it('accepts a single leg and rejects skips, returns, hidden occupancy and late failures atomically',async()=>{
  await db.exec('begin');
  try{
    expect(await route({vx:null,vy:null,nx:4,cost:1})).toMatchObject({q:4,r:5,remaining:6});
  }finally{await db.exec('rollback');}
  for(const args of [{cost:1},{nx:6},{vx:5},{vx:null},{vy:null},{vx:null,vy:null},{nx:3},{ny:null},
    {nx:4},{actor:other},{version:'0'.repeat(32)},{nonce:null}]){
    await expect(route(args)).rejects.toThrow('Steget kunde inte bekräftas');
  }
  for(const stmt of [
    "update combat_instances set phase='other'",
    'update combatants set movement_remaining=5',
    'update characters set owner_id=null',
    "update private.kandra_step_trials set expires=now()",
    "update campaign_maps set fully_revealed=false",
    "insert into combat_hexes values ('"+fight+"',4,5,'blocked','wall')",
    "insert into combat_hexes values ('"+fight+"',5,5,'blocked','wall')",
    "insert into combatants(id,combat_id,campaign_id,q,r,status,visible_to_players) values ('"+other+"','"+fight+"','"+fight+"',4,5,'active',false)",
    "insert into combat_log values ('"+fight+"','gm_hex_trigger','{\"trigger_status\":\"armed\"}')",
    "create or replace function private.adventure_emit(uuid,uuid,uuid,text,jsonb) returns void language plpgsql as $$begin raise exception 'late failure';end$$"
  ]){
    await db.exec('begin;'+stmt);
    try{await expect(route(),stmt).rejects.toThrow();}finally{await db.exec('rollback');}
  }
  expect(await row('select count(*)::int as n from cues')).toEqual({n:0});
  expect(await row('select q,r from combatants')).toEqual({q:3,r:5});
});

it('uses authenticated grants, updates the shared figure and emits only once across retries',async()=>{
  expect(await row("select has_table_privilege('authenticated','private.kandra_step_trials','SELECT') as allowed")).toEqual({allowed:false});
  expect(await row("select has_function_privilege('anon','public.kandra_step(uuid,uuid,uuid,text,int,int,int,int,int)','EXECUTE') as allowed")).toEqual({allowed:false});
  const version=await state();
  expect(await run({version})).toEqual({id:id(8),repeated:false});
  expect(await run({version})).toEqual({id:id(8),repeated:true});
  expect(await row('select jsonb_array_length(samples) as n from private.kandra_step_trials')).toEqual({n:1});
  await expect(run({version,ny:4})).rejects.toThrow();
  await expect(run({version,nonce:id(9)})).rejects.toThrow();
  expect(await row('select q,r,movement_remaining::int as remaining from combatants')).toEqual({q:4,r:5,remaining:6});
  expect(await row('select q,r from adventure_map_figures')).toEqual({q:4,r:5});
  expect((await db.query('select * from cues')).rows).toEqual([{actor:player,kind:'move',path:[[3,5],[4,5]]}]);
  expect(await state()).not.toBe(version);
});

async function roundSetup(){
  await decisionSetup();
  await db.exec(`
      insert into campaign_members values ('${fight}','${sl}','gm');
      create schema if not exists realtime;
      create table deliveries(payload jsonb,kind text,channel text);
      create function realtime.send(jsonb,text,text,boolean) returns void language sql
        as $$insert into public.deliveries values ($1,$2,$3)$$;
      alter table combat_instances add initiative jsonb;
      alter table combatants add current_psy int,add sort_order int,add action_plan jsonb;
      create table combat_area_events(id bigint,combat_id uuid);
      update combatants set state=state||jsonb_build_object('smi',case when id='${player}' then 18 else 5 end),movement_remaining=2;
      insert into combatants(id,combat_id,campaign_id,q,r,status,current_kp,name_snapshot,state,visible_to_players,source_type,side)
        values('${other}','${fight}','${fight}',8,5,'active',10,'Dold','{}',false,'monster','enemies');
      update combat_instances set initiative='{"status":"resolved","order":["${player}","${guard}"]}';
    `);
}

it('ends only the test guard turn, commits initiative once, and never sends the hidden spectator or undo state',async()=>{
  await roundSetup();
  try{
    const call=async(v,n=id(64),actor=guard)=>(await row('select public.kandra_end_turn($1,$2,$3,$4) as reply',[fight,actor,n,v])).reply;
    const first=await call(await state(),id(63),player);
    expect(first.turn.active).toBe(guard);
    const v=first.turn.version;
    async function deny(stmt,version=v){
      await db.exec('savepoint wrong;'+stmt);
      await expect(call(version)).rejects.toThrow('Turbytet');
      await db.exec('rollback to wrong');
    }
    await deny('set role authenticated');
    await db.exec(`set fixture.uid='${sl}'`);
    await deny("delete from campaign_members where role='gm'");
    await deny("update characters set owner_id=null");
    await deny('set role authenticated','0'.repeat(32));
    await deny("alter table private.kandra_step_trials add check(not receipts ? '"+id(64)+"')");
    expect((await row('select count(*)::int as n from combat_log')).n).toBe(1);
    expect((await row('select count(*)::int as n from deliveries')).n).toBe(1);
    await db.exec("savepoint effects;insert into combat_area_effects(combat_id) values ('"+fight+"')");
    expect((await call(v)).fallback).toBe(true);
    await db.exec('rollback to effects;set role authenticated');
    const advanced=await call(v);
    expect(advanced.turn.round).toBe(3);
    expect(advanced.change).toMatchObject({before:v,active:player,round:3,previous:guard,version:advanced.turn.version});
    expect(await call(v)).toEqual({id:id(64),repeated:true});
    await db.exec('reset role');
    const {settings,initiative}=await row('select settings,initiative from combat_instances');
    expect(settings.turn_undo_last.actor_id).toBe(guard);
    expect(settings.turn_undo_current).toMatchObject({actor_id:player,round_number:3,initiative});
    expect(initiative.order).toEqual([player,guard]);
    const changes=(await db.query('select * from deliveries')).rows;
    expect(changes).toHaveLength(3);
    const echo=changes.find(r=>r.payload.request);
    expect(echo).toEqual({channel:'alea-cues:'+fight+':'+sl,kind:'kandra-round',
      payload:{...advanced.change,request:id(64)}});
    const delivery=changes.find(r=>r.channel.endsWith(':'+player));
    expect(delivery.kind).toBe('kandra-round');
    expect(delivery.payload).toEqual(advanced.change);
    expect(delivery.payload).not.toHaveProperty('timingMs');
    for(const secret of [other,'Dold','undo','name','owned','current_kp'])expect(JSON.stringify(changes)).not.toContain(secret);
    const logs=(await db.query("select * from combat_log where event_type='initiative' order by id")).rows;
    expect(logs).toHaveLength(2);
    for(const [j,d] of advanced.change.dice.entries()){
      expect(logs[j].details.die).toBe(d.die);
      expect(d.total).toBe(d.die+d.smi);
      expect(d.die).toBeGreaterThanOrEqual(1);
      expect(d.die).toBeLessThanOrEqual(10);
      expect(initiative.results[j]).toMatchObject(d);
    }
    expect((await row("select count(*)::int as n from combatants where visible_to_players and movement_remaining=movement_max")).n).toBe(2);
  }finally{await db.exec('rollback');}
});

it('after the guard falls, advances only the visible hero and preserves the GM decision at an actual victory',async()=>{
  await roundSetup();
  try{
    await db.exec(`update combatants set status='dead',current_kp=0 where id='${guard}'`);
    const advance=async(v,n=id(75))=>(await row('select public.kandra_end_turn($1,$2,$3,$4) as reply',[fight,player,n,v])).reply;
    for(const stmt of [
      `update combatants set status='dead',current_kp=0 where id='${other}'`,
      `update combatants set state='{"in_reserve":true}' where id='${other}'`,
      `update combatants set visible_to_players=true where id='${other}'`,
      `delete from combatants where id='${other}'`,
      `update combat_instances set initiative='{"status":"resolved","order":["${player}","${other}"]}'`,
      `delete from campaign_members where role='gm'`,
      `insert into combat_area_effects(combat_id) values ('${fight}')`,
      `insert into combat_actions(combat_id,round_number,action_type,status,result) values
        ('${fight}',2,'attack','resolved','{"hit_resolved":true,"trial_fumble_pending":true}')`
    ]){
      await db.exec('savepoint decline;'+stmt);
      expect(await advance(await state()),stmt).toEqual({id:id(75),fallback:true});
      expect(await row('select count(*)::int as n from combat_log')).toEqual({n:0});
      expect(await row('select count(*)::int as n from deliveries')).toEqual({n:0});
      await db.exec('rollback to decline');
    }
    const before=await state();
    const hidden=()=>row("select to_jsonb(a) as r from combatants a where id=$1",[other]);
    const saved=await hidden();
    await db.exec('set role authenticated');
    const first=await advance(before);
    expect(first.change).toMatchObject({before,previous:player,active:player,round:3,version:first.turn.version,board:first.turn.board});
    expect(first.change.dice).toEqual([{combatant_id:player,rank:1,smi:18,die:expect.any(Number),total:expect.any(Number)}]);
    expect(await advance(before)).toEqual({id:id(75),repeated:true});
    const next=await advance(first.turn.version,id(76));
    expect(next.turn).toMatchObject({active:player,round:4,owned:[player],busy:false});
    await db.exec('reset role');
    const delivery=(await db.query('select * from deliveries')).rows;
    expect(delivery).toHaveLength(4);
    expect(delivery[0]).toEqual({payload:first.change,kind:'kandra-round',channel:'alea-cues:'+fight+':'+sl});
    expect(delivery[1]).toEqual({payload:{...first.change,request:id(75)},kind:'kandra-round',channel:'alea-cues:'+fight+':'+player});
    expect(delivery[3].payload.request).toBe(id(76));
    expect(delivery[2].payload).not.toHaveProperty('request');
    for(const secret of [other,guard,'Dold','undo','name_snapshot','current_kp'])expect(JSON.stringify([first,next,delivery])).not.toContain(secret);
    expect(await hidden()).toEqual(saved);
    const {initiative,settings}=await row('select settings,initiative from combat_instances');
    expect(initiative.order).toEqual([player]);
    expect(settings.turn_undo_last).toMatchObject({round_number:3,actor_id:player});
    expect(settings.turn_undo_current).toMatchObject({round_number:4,actor_id:player,initiative});
    expect(await row("select count(*)::int n from combat_log where event_type='turn_end'")).toEqual({n:2});
    expect((await db.query("select (details->>'die')::int as d from combat_log where event_type='initiative' order by id")).rows)
      .toEqual([first,next].map(r=>({d:r.change.dice[0].die})));
    expect(await row("select state ? 'initiative_rank' as ranked,current_kp::int hp from combatants where id=$1",[guard])).toEqual({ranked:false,hp:0});
    expect(await row("select movement_remaining=movement_max as ready from combatants where id=$1",[player])).toEqual({ready:true});
    await expect(advance(before,id(77))).rejects.toThrow('Turbytet');
  }finally{await db.exec('rollback');}
});
