import {readFileSync} from 'node:fs';
const migration=name=>readFileSync(new URL('../../supabase/migrations/'+name,import.meta.url),'utf8');

const release=migration('20261215052000_live_place_battles.sql');
export const applyPreparedBackground=db=>db.exec(release.slice(release.indexOf('-- Background sharing'),release.indexOf('-- Opt in one map')));

export async function initializePreparedBattle(db,{campaign,overview,detail,session,hero,gm,monster,marker},{withBackground=true}={}){
  await db.exec(`
    create role authenticated; create role anon; create role service_role; create schema private; create schema auth;
    create function auth.uid() returns uuid language sql as 'select nullif(current_setting(''fixture.actor'',true),'''')::uuid';
    create function private.is_admin() returns bool language sql as 'select false';
    create function private.is_campaign_gm(uuid) returns bool language sql as 'select $1::text=current_setting(''fixture.gm'',true)';
    create function private.lock_adventure_encounter_slot(uuid) returns void language sql as 'select pg_advisory_xact_lock(hashtextextended($1::text,0))';
    create table private.adventure_summons(id uuid, campaign uuid, fighting uuid, caster uuid, last_actor uuid, visible bool, remaining int);
    create table game_sessions(id uuid primary key,campaign_id uuid,status text,unique(id,campaign_id));
    create table campaign_maps(id uuid primary key,campaign_id uuid,name text,player_visible boolean,fully_revealed boolean,
      width integer default 320,height integer default 320,pixels_per_meter double precision default 10,objects_initialized_at timestamptz,image_path text default 'battle.webp',unique(id,campaign_id));
    alter table campaign_maps add column first_activated_at timestamptz, add column last_activated_at timestamptz, add column updated_at timestamptz;
    create table campaign_locations(id uuid primary key,campaign_id uuid);
    create table campaign_map_areas(id uuid,campaign_id uuid,map_id uuid,location_id uuid,shape_type text,shape_data jsonb,sort_order integer);
    create table campaign_location_state(campaign_id uuid,location_id uuid unique,status text,updated_by uuid,updated_at timestamptz);
    create table campaign_map_settings(campaign_id uuid,active_map_id uuid);
    create table characters(id uuid,campaign_id uuid,is_npc bool,name text,owner_id uuid);
    create table campaign_npcs(id uuid,campaign_id uuid,name text,active bool);
    create table campaign_monsters(id uuid,campaign_id uuid,name text,active bool);
    create table adventure_map_figures(id uuid,map_id uuid,session_id uuid,character_id uuid,q integer,r integer);
    create table combat_instances(id uuid primary key,campaign_id uuid,session_id uuid,map_id uuid,name text,status text,
      round_number integer,phase text,initiative jsonb,settings jsonb,started_by uuid,started_at timestamptz,active_actor_id uuid);
    create table combatants(id uuid primary key,combat_id uuid,campaign_id uuid,source_type text,source_id uuid,source_instance_key text,
      name_snapshot text,side text,controller_user_id uuid,q integer,r integer,flying boolean,visible_to_players boolean,
      current_kp integer,max_kp integer,current_psy integer,max_psy integer,movement_max numeric,movement_remaining numeric,
      status text,state jsonb,sort_order integer);
    create table combat_log(combat_id uuid,campaign_id uuid,round_number integer,phase text,actor_id uuid,
      event_type text,message text,details jsonb,player_visible boolean);
    create table combat_hexes(combat_id uuid,campaign_id uuid,q integer,r integer,movement_mode text,sight_mode text,movement_cost numeric,notes text);
    create table campaign_combat_scenes(id uuid,campaign_id uuid,map_id uuid);
    create table campaign_combat_scene_hexes(scene_id uuid,q integer,r integer,movement_mode text,sight_mode text,movement_cost numeric,notes text);
    create table adventure_hex_state(session_id uuid,map_id uuid,epoch integer default 0);
    create table campaign_map_academy(map_id uuid,configuration jsonb);
    create table arcane_object_definitions(id uuid,width_m numeric,depth_m numeric);
    create table campaign_map_objects(map_id uuid,object_definition_id uuid,live bool,movement_blocking bool,
      scale_factor numeric,x double precision,y double precision,rotation numeric);
    create function public.alea_move_multhex(uuid,integer,integer,numeric,jsonb) returns jsonb language plpgsql as $$
      begin update public.combatants set q=($5->-1->>'q')::int,r=($5->-1->>'r')::int,movement_remaining=$4-1 where id=$1;
        return '{}'::jsonb;end $$;
    insert into game_sessions values ('${session}','${campaign}','active');
    insert into campaign_maps(id,campaign_id,name,player_visible,fully_revealed)
    values ('${overview}','${campaign}','Skelettbyn',true,false),('${detail}','${campaign}','Bystrid',true,false);
    insert into campaign_map_settings values ('${campaign}','${overview}');
    insert into characters values ('${hero}','${campaign}',false,'Astrid','${gm}');
    insert into campaign_monsters values ('${monster}','${campaign}','Skelett',true);
    insert into adventure_map_figures values ('${marker}','${overview}','${session}','${hero}',8,6);
    grant select,update on combat_instances to authenticated;
    grant select on campaign_maps,combat_instances,game_sessions to service_role;
  `);
  const path=migration('20261124220311_adventure_living_hex.sql');
  await db.exec(path.slice(path.indexOf('create function private.adventure_check_path('),path.indexOf('-- V1 clients may still place figures.')));
  await db.exec(migration('20261206194000_adventure_battle_preparation.sql'));
  await db.exec(migration('20261206210500_adventure_battle_preparation_per_map.sql'));
  await db.exec(migration('20261206235700_prepared_adventure_raster_plan.sql'));
  await db.exec(migration('20261206235900_start_prepared_adventure_encounter.sql'));
  await db.exec(migration('20261207063000_stage_prepared_adventure_initiative.sql'));
  await db.exec(migration('20261207074000_play_current_adventure_battle_map.sql'));
  await db.exec(migration('20261206232000_adventure_raster_visibility_levels.sql'));
  if(withBackground)await applyPreparedBackground(db);
  await db.exec(`
    create trigger adventure_encounter_session_slot before insert or update of status,session_id,map_id,settings on combat_instances
      for each row execute function private.guard_adventure_encounter_slot();
    create trigger follow_adventure_combatant after update of q,r on combatants
      for each row when ((old.q,old.r) is distinct from (new.q,new.r)) execute function private.follow_adventure_combatant();
    set role authenticated; set fixture.actor='${gm}'; set fixture.gm='${campaign}';
  `);
}
