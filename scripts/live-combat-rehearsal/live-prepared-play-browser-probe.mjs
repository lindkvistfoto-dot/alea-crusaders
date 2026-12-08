import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {test} from 'node:test';
import {randomUUID as uid,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {exercisePreparedBrowser} from './prepared-browser-boundary.mjs';

const root = new URL('../../',import.meta.url);
const manifest = readFileSync(new URL('ops/ares/SHA256SUMS',root),'utf8').trim().split('\n').map(line=>{
 const [sha256,file]=line.split(/\s+/);
 return {sha256,file};
});
const db=new PGlite();
const sql=(q,v=[])=>db.query(q,v).then(result=>result.rows);
const [camp,other,cold,gm,player,guest,old,newHero,foe,oldHero,session,over,detail,foreign,marker,enemyMarker,fig,fiend]=Array.from({length:18},uid);
const role=(id)=>db.exec("reset role;set test.uid='"+id+"';set request.headers='{\"x-client-info\":\"alea-adventure-combat\"}';set role authenticated");
const readable=()=>sql('select id,status,round_number,phase from public.combat_instances order by created_at,id');
const baseline=async()=>{await db.exec('reset role');return (await sql(`select md5((to_jsonb(i)||jsonb_build_object('actor',to_jsonb(a)))::text) as hash
 from public.combat_instances i join public.combatants a on a.combat_id=i.id where i.id=$1`,[old]))[0].hash;};
const legacyScope=()=>sql('select status,map_id,session_id,round_number,phase,active_actor_id from public.combat_instances where id=$1',[old]).then(a=>a[0]);
const prep=char=>[{id:fig,kind:'character',source_id:char,q:3,r:4,player_visible:true},{id:fiend,kind:'monster',source_id:foe,q:4,r:4,player_visible:false}];
const actors=()=>prep(newHero).map((row,sort_order)=>({id:uid(),figure_id:row.id,q:99,r:99,controller_user_id:uid(),current_kp:9,max_kp:9,current_psy:4,max_psy:4,movement_max:8,sort_order,state:{}}));
const save=(rev,char)=>sql('select save_adventure_battle_preparation_for_map($1,$2,$3,$4,$5)',[camp,session,detail,rev,JSON.stringify(prep(char))]);
const opens=(a,rev=1)=>sql('select open_prepared_adventure_encounter($1,$2,$3,$4,null,$5) id',[camp,session,detail,rev,JSON.stringify(a)]).then(rows=>rows[0].id);
const roster=id=>sql('select source_type,q,r,visible_to_players,status from public.combatants where combat_id=$1 order by source_type',[id]);

test('minimum modern combat migrations preserve old round 4 and stage, start, resume a separate fight with distinct SL and player scopes', {timeout:90000}, async()=>{
try{
await db.exec(`
create role authenticated; create role anon; create role service_role bypassrls;
create schema private; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
create table campaigns(id uuid primary key);
create table campaign_members(campaign_id uuid,user_id uuid,role text);
create function private.is_admin() returns bool language sql stable as $$ select false $$;
create function private.is_campaign_member(c uuid) returns bool language sql stable security definer as $$
  select exists (select from public.campaign_members where campaign_id=c and user_id=auth.uid()) $$;
create function private.is_campaign_gm(c uuid) returns bool language sql stable security definer as $$
  select exists (select from public.campaign_members where campaign_id=c and user_id=auth.uid() and role='gm') $$;
create function private.bump_campaign_map_signal() returns trigger language plpgsql as $$ begin return coalesce(new,old); end $$;
create function private.adventure_figure_discovered(uuid,uuid,int,int) returns bool language sql as $$ select $3<99 $$;
create table game_sessions(id uuid primary key,campaign_id uuid,status text,unique(id,campaign_id));
create table campaign_maps(id uuid primary key,campaign_id uuid,name text,player_visible boolean,fully_revealed boolean,
  width integer default 320,height integer default 320,pixels_per_meter double precision default 10,image_path text default 'battle.webp',unique(id,campaign_id));
create table campaign_map_settings(campaign_id uuid,active_map_id uuid);
create table campaign_map_academy(map_id uuid,campaign_id uuid,configuration jsonb);
create table campaign_map_areas(id uuid,map_id uuid,campaign_id uuid,location_id uuid,name text,shape_type text,shape_data jsonb,player_visible boolean,sort_order int);
create table campaign_location_state(session_id uuid,campaign_id uuid, location_id uuid, status text);
create table characters(id uuid,campaign_id uuid,is_npc bool,name text,owner_id uuid,data jsonb default '{}');
create table campaign_npcs(id uuid,campaign_id uuid,name text,active bool,data jsonb default '{}',attributes jsonb default '{}');
create table campaign_monsters(id uuid,campaign_id uuid,name text,active bool,data jsonb default '{}',attributes jsonb default '{}');
create table adventure_map_figures(id uuid primary key,campaign_id uuid,map_id uuid,session_id uuid,character_id uuid,
 npc_character_id uuid,npc_id uuid,monster_id uuid,q integer,r integer,name text,player_visible boolean,race text,gender text,
 unique(session_id,character_id),unique(session_id,map_id,q,r));
create table combat_instances(id uuid primary key,campaign_id uuid,session_id uuid,map_id uuid,name text,status text,
 round_number int,phase text,initiative jsonb,settings jsonb,started_by uuid,started_at timestamptz,active_actor_id uuid,active_responder_id uuid,
 created_at timestamptz default clock_timestamp(),updated_at timestamptz default now());
create table combatants(id uuid primary key,combat_id uuid,campaign_id uuid,source_type text,source_id uuid,source_instance_key text,
 name_snapshot text,side text,controller_user_id uuid,q integer,r integer,flying boolean,visible_to_players boolean,
 current_kp integer,max_kp integer,current_psy integer,max_psy integer,movement_max numeric,movement_remaining numeric,
 status text,state jsonb,sort_order integer);
create table combat_actions(campaign_id uuid,combat_id uuid,combatant_id uuid,target_combatant_id uuid);
create table combat_log(target_id uuid,combat_id uuid,campaign_id uuid,round_number int,phase text,actor_id uuid,event_type text,
 message text,details jsonb,player_visible boolean);
create table combat_hexes(combat_id uuid,campaign_id uuid,q integer,r integer,movement_mode text,sight_mode text,movement_cost numeric,notes text);
create table campaign_combat_scenes(id uuid,campaign_id uuid,map_id uuid);
create table campaign_combat_scene_combatants(id uuid,scene_id uuid,campaign_id uuid,name text,source_type text,source_id uuid,start_q int,start_r int,visible_to_players boolean);
create table campaign_combat_scene_hexes(scene_id uuid,q integer,r integer,movement_mode text,sight_mode text,movement_cost numeric,notes text);
create table arcane_object_definitions(id uuid,width_m numeric,depth_m numeric);
create table campaign_map_objects(map_id uuid,object_definition_id uuid,movement_blocking bool,x double precision,y double precision,rotation numeric);
-- This adapter is for the pre-existing movement engine, not the geometric path
-- validation or the modern move RPC under test.
create function public.alea_move_multhex(uuid,integer,integer,numeric,jsonb) returns jsonb language plpgsql as $$
begin update public.combatants set q=($5->-1->>'q')::int,r=($5->-1->>'r')::int,movement_remaining=$4-1 where id=$1;
return '{}'::jsonb;end $$;
create function public.set_shared_current_map(c uuid,target uuid) returns table(campaign_id uuid,active_map_id uuid)
 language sql as 'update public.campaign_map_settings set active_map_id=target where campaign_id=c returning campaign_id,active_map_id';
create function private.send_session_gather(uuid,uuid,text,uuid,uuid) returns uuid language sql as 'select $5';
create function private.gather_session_allowed(uuid) returns boolean language sql as 'select true';

-- Match LIVE role/read predicates without copying user identities or settings.
grant usage on schema auth,private to authenticated;
grant select on all tables in schema public to authenticated,service_role;
grant insert,update,delete on combat_instances,combatants,combat_log,combat_hexes,adventure_map_figures to authenticated;
alter table campaign_maps enable row level security;
create policy campaign_maps_select on campaign_maps for select to authenticated using (
  private.is_admin() or private.is_campaign_gm(campaign_id) or (player_visible and private.is_campaign_member(campaign_id)));
alter table combat_instances enable row level security;
alter table combatants enable row level security;
create policy combat_instances_select on combat_instances for select to authenticated using (private.is_admin() or private.is_campaign_member(campaign_id));
create policy combat_instances_gm on combat_instances for all to authenticated using (private.is_admin() or private.is_campaign_gm(campaign_id));
create policy combatants_select on combatants for select to authenticated using (private.is_admin() or private.is_campaign_gm(campaign_id) or (private.is_campaign_member(campaign_id) and (side='heroes' or visible_to_players or controller_user_id=auth.uid())));
create policy combatants_gm on combatants for all to authenticated using (private.is_admin() or private.is_campaign_gm(campaign_id));
insert into campaigns values ('${camp}'),('${other}'),('${cold}');
insert into campaign_members values ('${camp}','${gm}','gm'),('${camp}','${player}','player'),('${other}','${guest}','player');
insert into game_sessions values ('${session}','${camp}','active');
insert into campaign_maps(id,campaign_id,name,player_visible,fully_revealed)
values ('${over}','${camp}','Översikt',true,false),('${detail}','${camp}','Detalj',true,false),('${foreign}','${other}','Annan',true,true);
insert into campaign_map_settings values ('${camp}','${over}');
insert into characters values ('${oldHero}','${camp}',false,'Gammal aktör','${player}','{}'),('${newHero}','${camp}',false,'Ny spelare','${player}','{}');
insert into campaign_monsters(id,campaign_id,name,active) values ('${foe}','${camp}','Dold fiende',true);
insert into adventure_map_figures(id,campaign_id,map_id,session_id,character_id,q,r,name,player_visible) values ('${marker}','${camp}','${over}','${session}','${newHero}',8,6,'Ny spelare',true);
insert into adventure_map_figures(id,campaign_id,map_id,session_id,monster_id,q,r,name,player_visible) values ('${enemyMarker}','${camp}','${over}','${session}','${foe}',7,6,'Dold fiende',false);
insert into combat_instances(id,campaign_id,name,status,round_number,phase,settings,active_actor_id)
values ('${old}','${camp}','Legacy Bystrid syntetisk','active',4,'movement','{"scene_id":"old","background_image_path":"historic.webp","turn_undo_current":{"turn_start":true}}','${oldHero}');
insert into combatants(id,combat_id,campaign_id,source_type,source_id,side,name_snapshot,q,r,current_kp,status,visible_to_players,state)
values ('${oldHero}','${old}','${camp}','character','${oldHero}','heroes','Gammal aktör',5,4,10,'active',true,'{"legacy":true}');
`);
const immutable=await baseline();
await db.exec(readFileSync(new URL(manifest[0].file,root),'utf8'));
let installed=0;
for(const f of manifest.slice(1,16)){
 const text=readFileSync(new URL(f.file,root));
 assert.equal(createHash('sha256').update(text).digest('hex'),f.sha256);
 try{await db.exec(text.toString());installed++}catch(error){throw new Error(f.file+': '+error.message)}
}
assert.equal(await baseline(),immutable);
assert.equal(installed,15);
await db.exec(readFileSync(new URL(manifest[16].file,root),'utf8'));
assert.deepEqual(await legacyScope(),{status:'active',map_id:null,session_id:null,round_number:4,phase:'movement',active_actor_id:oldHero});
await role(player);assert.equal((await readable()).length,1);assert.equal((await readable())[0].id,old);
await assert.rejects(save(0,oldHero),/Endast SL/);
await role(guest);assert.deepEqual(await readable(),[]);await assert.rejects(opens(actors()),/Endast SL/);
await role(gm);await save(0,oldHero);
await assert.rejects(opens(actors()),/hela stridskartan/);
await db.exec('reset role');
await sql('update public.campaign_maps set fully_revealed=true where id=$1',[detail]);
await role(gm);await assert.rejects(opens(actors()),/redan i en öppen strid/i);
assert.equal(await baseline(),immutable);
await role(gm);await save(1,newHero);
const chosen=actors();
const play=()=>sql('select play_prepared_adventure_encounter($1,$2,$3,2,null,$4,$5) id',
 [camp,session,detail,JSON.stringify(chosen),JSON.stringify({[chosen[0].id]:12})]).then(r=>r[0].id);
await assert.rejects(play(),/Gör kartan aktuell/);
await db.exec('reset role');
await sql('update campaign_map_settings set active_map_id=$1 where campaign_id=$2',[detail,camp]);
await role(player);
await assert.rejects(play(),/Endast SL/);
await role(gm);
const battle=await play();
await assert.rejects(play(),/redan|öppen/i);
const check=await sql('select status,round_number,phase,active_actor_id from combat_instances where id=$1',[battle]);
assert.deepEqual(check,[{status:'active',round_number:1,phase:'movement',active_actor_id:chosen[0].id}]);
assert.equal((await sql('select count(*)::int n from combat_log where combat_id=$1',[battle]))[0].n,1);
// A forged client-info header must not expose undo snapshots, even via direct REST.
await sql("update combat_instances set settings=settings||'{\"turn_undo_current\":{\"private\":true}}'::jsonb,active_responder_id=$2 where id=$1",[battle,chosen[1].id]);
await role(player);
assert.deepEqual((await readable()).map(row=>row.id),[old]);
const projection=()=>sql('select * from adventure_player_encounters where id=$1',[battle]);
const [safe]=await projection();
assert.equal(safe.active_actor_id,chosen[0].id);
assert.equal(safe.active_responder_id,null);
assert.equal(safe.settings.turn_undo_current,undefined);
assert.equal(safe.initiative,undefined);
await assert.rejects(sql("delete from adventure_player_encounters where id=$1",[battle]),/permission denied|cannot delete/);
await role(guest);assert.deepEqual(await projection(),[]);
await exercisePreparedBrowser({db,sql,role,camp,gm,player,guest,detail,foreign,over,battle,old});
await role(player);
assert.equal((await roster(battle)).length,1);
await assert.rejects(sql('select prepared_adventure_raster_plan($1,$2)',[detail,battle]),/permission denied/);
await assert.rejects(sql('select set_adventure_encounter_paused($1,true)',[battle]),/Endast SL/);
await role(guest);assert.deepEqual(await roster(battle),[]);
await role(gm);
await sql('select move_adventure_combatant($1,3,4,8,$2)',[chosen[0].id,JSON.stringify([{q:3,r:5}])]);
await sql('select set_adventure_encounter_paused($1,true)',[battle]);
await sql('select set_adventure_encounter_paused($1,false)',[battle]);
assert.deepEqual((await sql('select status,round_number,phase,active_actor_id from combat_instances where id=$1',[battle]))[0],{status:'active',round_number:1,phase:'movement',active_actor_id:chosen[0].id});
await db.exec('reset role;set role service_role');assert.equal((await sql('select prepared_adventure_raster_plan($1,$2) r',[detail,battle]))[0].r.encounter,battle);
assert.equal((await sql('select prepared_adventure_raster_plan($1,$2) r',[foreign,battle]))[0].r,null);
await db.exec('reset role');assert.equal(await baseline(),immutable);
assert.deepEqual(await sql('select map_id,q,r,player_visible from adventure_map_figures where id=$1',[marker]),[{map_id:over,q:8,r:6,player_visible:true}]);
assert.deepEqual(await sql('select map_id,q,r,player_visible from adventure_map_figures where id=$1',[enemyMarker]),[{map_id:over,q:7,r:6,player_visible:false}]);
console.log('installed='+installed+'; role gates, hidden opponent, private raster, frozen legacy round and anchors, initiate once, move and pause/resume OK');
}finally{await db.close()}
});
