import {it,expect} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
const sql=name=>readFileSync('supabase/migrations/'+name+'.sql','utf8');
const candidate=sql('20261214201544_live_motion_and_cue_plans');
const slice=(file,a,b)=>{const s=sql(file);return s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)))};
const map=crypto.randomUUID(),actor=crypto.randomUUID(),player=crypto.randomUUID();
it('compares LIVE ground before and after the cache and verifies private cues, revisions and rollback',async()=>{
 const db=new PGlite();
 const rows=async(q,args=[])=>(await db.query(q,args)).rows;
 const one=async(q,args)=>(await rows(q,args))[0];
 const set=async runs=>rows('update campaign_map_academy set configuration=$1',[{freeSight:{width:100,height:100,runs}}]);
 const check=async(q=3)=>{
  const pass=async fn=>{
   try{await rows('select private.'+fn+'(m,f,$1) from campaign_maps m,adventure_map_figures f',[[[q,2]]]);return 'ok'}
   catch(e){return e.message}
  };
  const expected=await pass('adventure_check_path');
  expect(await pass('salamander_ground')).toBe(expected);
  return expected;
 };
 try{
  await db.exec(`
   create role anon;create role authenticated;create schema private;create schema realtime;
   create table combat_instances(id uuid,campaign_id uuid,map_id uuid,session_id uuid,status text,settings jsonb,active_actor_id uuid,round_number int);
   create table campaign_maps(id uuid,campaign_id uuid,width int,height int,pixels_per_meter float8,objects_initialized_at timestamptz,fully_revealed bool,player_visible bool);
   create table campaign_map_academy(map_id uuid primary key,configuration jsonb);
   create table adventure_map_figures(q int,r int);
   create table campaign_map_objects(map_id uuid,object_definition_id uuid,live bool,movement_blocking bool,
      x float8,y float8,rotation numeric,scale_factor numeric);
   create table arcane_object_definitions(id uuid,width_m numeric,depth_m numeric);
   create table adventure_live_signals(encounter_id uuid primary key,revision bigint,state_revision bigint);
   create table private.adventure_live_events(encounter_id uuid,revision bigint,actor_id uuid,target_id uuid,
      kind text,payload jsonb,moved_at timestamptz default clock_timestamp());
   create table combat_log(id bigint,combat_id uuid,actor_id uuid,target_id uuid,phase text,player_visible bool,details jsonb);
   create table game_sessions(id uuid,campaign_id uuid,status text);
   create table campaign_members(campaign_id uuid,user_id uuid);
   create table public.sent(payload jsonb,topic text,hidden bool);
   create function realtime.send(jsonb,text,text,bool) returns void language sql as $$insert into public.sent values($1,$3,$4)$$;
   create function private.adventure_live_actor(uuid,uuid) returns boolean language sql as $$select $2='${actor}'$$;
   create function private.adventure_motion_visible(uuid,uuid,jsonb) returns boolean language sql as $$select $2='${actor}'$$;
   ${slice('20261124220311_adventure_living_hex','create function private.adventure_check_path','revoke all on function private.adventure_check_path')}
   ${slice('20261214130637_live_salamander_rounds','do $copy$','-- Validate the swept')}
   ${slice('20261208203000_encounter_live_motion','create function private.adventure_notify','create function private.adventure_live_actor')}
   ${slice('20261214093258_live_player_turns','create or replace function private.adventure_push_cue','-- A summon has no')}
   insert into campaign_maps values('${map}','${map}',1000,1000,30,null,true,true);
   insert into campaign_map_academy values('${map}','{}');
   insert into adventure_map_figures values(2,2);
   insert into game_sessions values('${map}','${map}','active');
   insert into campaign_members values('${map}','${player}');
   insert into combat_instances values('${map}','${map}','${map}','${map}','paused','{"origin":"adventure"}',null,1);
  `);
  const mask=Array.from({length:100},(_,i)=>[i*100,98]);
  await set(mask);
  await expect(db.exec('begin;'+candidate+'commit;')).rejects.toThrow('Install between encounters');
  await db.exec("rollback;update combat_instances set status='completed'");
  const identity=()=>rows("select oid,proacl::text,prosecdef from pg_proc where pronamespace='private'::regnamespace and proname in ('salamander_ground','adventure_notify','adventure_emit','adventure_push_cue') order by oid");
  const original=await identity();
  await db.exec('begin;'+candidate+'commit;');
  expect(await identity()).toEqual(original);
  expect(await one("select count(*)::int as plans from pg_proc where pronamespace='private'::regnamespace and 'plan_cache_mode=force_generic_plan'=any(proconfig)")).toEqual({plans:3});
  expect(await one(`select count(*)::int as n,has_table_privilege('authenticated','private.movement_mask','select') as exposed,
   has_table_privilege('anon','private.movement_mask','insert') as writable,
   has_function_privilege('authenticated','private.refresh_movement_mask()','execute') as callable from private.movement_mask`))
   .toEqual({n:1,exposed:false,writable:false,callable:false});
  expect(await check()).toBe('ok');
  expect(await check(25)).toContain('blockerad');
  await set([[0,1]]);
  expect(await check()).toContain('golvyta');
  await db.exec("update private.movement_mask set runs='[]',pixels='{[0,10000)}'");
  expect(await check()).toContain('golvyta');
  await db.exec('delete from private.movement_mask');
  expect(await check()).toContain('golvyta');
  await set(mask);
  await db.exec(`insert into arcane_object_definitions values('${map}',1,1);
   insert into campaign_map_objects values('${map}','${map}',false,true,180,90,0,1);`);
  expect(await check()).toContain('blockerad');
  await db.exec('update campaign_map_objects set movement_blocking=false');
  expect(await check()).toBe('ok');
  await db.exec("delete from campaign_map_academy;update combat_instances set status='active'");
  expect(await rows('select * from private.movement_mask')).toEqual([]);
  expect(await check()).toBe('ok');
  const emit=kind=>rows('select private.adventure_emit($1,$2,null,$3,$4)',[map,actor,kind,kind==='move'?[[2,2],[3,2]]:[]]);
  await emit('move');await emit('dice');
  await db.exec(`begin;select private.adventure_notify('${map}',true);rollback;
   insert into combat_log values(1,'${map}','${actor}','${actor}','damage',true,'{"kp_before":10,"kp_after":7}');
   insert into combat_log values(2,'${map}','${actor}','${player}','damage',true,'{"kp_before":9,"kp_after":6}');
   update combat_instances set active_actor_id='${actor}';
   update game_sessions set status='closed';`);
  await emit('dice');
  expect(await rows('select revision::int,state_revision::int from adventure_live_signals')).toEqual([{revision:3,state_revision:1}]);
  expect((await rows('select * from sent')).map(r=>[r.payload.kind,r.topic,r.hidden])).toEqual(
   ['move','dice','loss','turn'].map(k=>[k,'alea-cues:'+map+':'+player,true]));
 }finally{await db.close()}
},30000);
