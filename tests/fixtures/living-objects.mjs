import {readFileSync} from 'node:fs';
import {icarusDB,id} from './icarus-db.mjs';
import {section,sql} from './live-icarus.mjs';
const f=id(1),a=id(2);
const figures=sql('20261122212206_adventure_map_figures');
const ground=sql('20261124220311_adventure_living_hex');
const cached=sql('20261214201544_live_motion_and_cue_plans');
const objects=sql('20261123233629_object_library_collections');
export async function install(db){
 await db.exec(`
  alter table combatants add column visible_to_players boolean default true;
  alter table adventure_map_figures add column character_id uuid,add column npc_character_id uuid,add column npc_id uuid,add column monster_id uuid;
  create table characters(id uuid,campaign_id uuid,is_npc boolean);
  create table game_sessions(id uuid,campaign_id uuid,status text);
  insert into game_sessions values ('${f}','${f}','active');
  alter table campaign_map_objects add column id uuid default gen_random_uuid() primary key,
    add column campaign_id uuid, add column prepared_id uuid, add column layer_order int,
    add column locked boolean, add column player_visible boolean, add column max_bep int,add column current_bep int,
    add column light_blocking bool,add column shadow_casting bool,add column created_at timestamptz;
  ${objects.slice(objects.indexOf('create or replace function public.edit_living_map_object'))}
  ${figures.slice(figures.indexOf('create function private.validate_adventure_figure'),figures.indexOf('create trigger adventure_figure_add'))}
  ${ground.slice(ground.indexOf('create function private.adventure_check_path'),ground.indexOf('-- V1 clients'))}
  ${cached.slice(cached.indexOf('CREATE OR REPLACE FUNCTION private.salamander_ground'),cached.indexOf('CREATE OR REPLACE FUNCTION private.adventure_notify'))}
  create or replace function private.adventure_check_path(m public.campaign_maps,f public.adventure_map_figures,route jsonb)
  returns void language sql as $$select private.salamander_ground(m,f,route)$$;
  create table moves(data jsonb);
  create or replace function private.adventure_emit(uuid,uuid,uuid,text,jsonb) returns void language sql as $$insert into public.moves values ($5)$$;
  ${section('jordvag')}
 `);
}
export async function openingDB(){
 const db=await icarusDB();
 await install(db);
 const living=sql('20261123224005_arcane_living_objects');
 const proj=living.slice(living.indexOf('create or replace function public.read_adventure_player_objects'),living.indexOf('create function public.read_living_map_objects'));
 await db.exec(`
   alter table campaign_map_objects add column updated_at timestamptz default now();
   alter table arcane_object_definitions add column name text,add column object_type text,add column height_m numeric,
    add column image_asset_key text,add column image_crop jsonb;
   create table combat_actions(id uuid primary key,campaign_id uuid,combat_id uuid,combatant_id uuid,action_type text,
     status text,source_data jsonb,result jsonb,player_visible bool,updated_at timestamptz,target_combatant_id uuid);
   create table combat_log(combat_id uuid,campaign_id uuid,round_number int,phase text,actor_id uuid,event_type text,
    message text,details jsonb,player_visible bool);
   create function private.is_campaign_member(uuid) returns boolean language sql as $$select true$$;
   create function private.is_campaign_map_object_discovered(uuid,uuid,point) returns boolean language sql as $$select false$$;
   ${proj}
   ${section('oppna')}
   insert into arcane_object_definitions(id,width_m,depth_m,name,object_type) values
    ('${f}',1.25,0.14,'Förstärkt trädörr','map-object'),('${id(4)}',1,.6,'Träkista, stängd','chest');
   insert into campaign_map_objects(id,campaign_id,map_id,x,y,rotation,scale_factor,object_definition_id,live,
      player_visible,movement_blocking,light_blocking,layer_order,locked) values
    ('${id(3)}','${f}','${f}',375,250,90,1,'${f}',false,true,false,false,1,true),
    ('${id(5)}','${f}','${f}',490,250,0,1,'${id(4)}',false,true,true,false,2,false);
   select edit_living_map_object('${f}',false,'edit','${id(3)}','{"opening_grade":2}');
   select edit_living_map_object('${f}',false,'edit','${id(5)}','{"opening_grade":0}');
   insert into combat_actions values ('${id(8)}','${f}','${f}','${a}','spell','resolving',
    '{"magic_binding":{"code":"spell_oppna","kind":"object"},"effect_grade":1,"casting_spell":true,"ready_round":2}',null,true);
 `);
 return db;
}
