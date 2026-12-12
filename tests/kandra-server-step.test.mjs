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
    insert into private.kandra_step_trials(fight,campaign,expires) values ('${fight}','${fight}',now()+interval '1 hour');
  `);
},30000);
afterAll(()=>db.close());
it('hands a same-round turn to the next visible actor once and preserves both undo positions',async()=>{
  const uid=id(20),hidden=id(21);
  const setup=`
    alter table combat_instances add initiative jsonb;
    alter table combatants add current_psy int,add sort_order int,add action_plan jsonb;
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
