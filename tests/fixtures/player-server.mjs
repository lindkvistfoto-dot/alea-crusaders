import {PGlite} from '@electric-sql/pglite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const sql=name=>readFileSync(new URL('../../supabase/migrations/'+name+'.sql',import.meta.url),'utf8');
export const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const fight=id(1),player=id(2),gm=id(3),other=id(4),hero=id(5),pet=id(6),enemy=id(7);
export async function turnDatabase(){
 const db=new PGlite();
 await db.exec(`
 create role authenticated;create role anon;
 create schema private;grant usage on schema private to authenticated;create schema auth;
 create function auth.uid() returns uuid language sql as $$select current_setting('fixture.uid')::uuid$$;
 create function private.is_admin() returns boolean language sql as 'select false';
 create table campaign_members(campaign_id uuid,user_id uuid,role text);
 create function private.is_campaign_member(uuid) returns boolean language sql as $$select exists(select from public.campaign_members where campaign_id=$1 and user_id=auth.uid())$$;
 create function private.is_campaign_gm(uuid) returns boolean language sql as $$select exists(select from public.campaign_members where campaign_id=$1 and user_id=auth.uid() and role='gm')$$;
 create function private.adventure_figure_discovered(uuid,uuid,int,int) returns boolean language sql as 'select $3>0';
 create function private.adventure_trail_visible(uuid,uuid,jsonb) returns boolean language sql as 'select true';
 create table campaign_maps(id uuid,campaign_id uuid,player_visible bool,fully_revealed bool);
 create table game_sessions(id uuid,campaign_id uuid,status text);
 create table characters(id uuid primary key,campaign_id uuid,owner_id uuid,is_npc bool);
 create table combat_instances(id uuid primary key,campaign_id uuid,map_id uuid,session_id uuid,status text,settings jsonb,active_actor_id uuid,round_number int,phase text,updated_at timestamptz);
 create table combatants(id uuid primary key,combat_id uuid,campaign_id uuid,source_type text,source_id uuid,source_instance_key text,state jsonb,status text,visible_to_players bool,q int,r int,current_kp int default 10);
 create table campaign_npcs(id uuid,campaign_id uuid,npc_key text);
 create table combatant_battle_poses(id uuid,combatant_id uuid,combatant_type text,pose_key text,publication_status text,is_active bool,image_path text);
 create table combat_actions(id uuid,combat_id uuid,campaign_id uuid,combatant_id uuid,target_combatant_id uuid,action_type text,status text,round_number int,player_visible bool,result jsonb);
 create table adventure_map_figures(id uuid,campaign_id uuid,map_id uuid,session_id uuid,player_visible bool,q int,r int);
 insert into campaign_members values ('${fight}','${player}','player'),('${fight}','${other}','player'),('${fight}','${gm}','gm');
 insert into characters values ('${hero}','${fight}','${player}',false);
 insert into game_sessions values ('${fight}','${fight}','active');
 insert into campaign_maps values ('${fight}','${fight}',true,true);
 insert into combat_instances values ('${fight}','${fight}','${fight}','${fight}','active','{"origin":"adventure","position_scope":"battle"}','${hero}',1,'movement',now());
 insert into combatants(id,combat_id,campaign_id,source_type,source_id,source_instance_key,state,status,visible_to_players,q,r) values
 ('${hero}','${fight}','${fight}','character','${hero}','${hero}','{}','active',true,1,1),
 ('${pet}','${fight}','${fight}','npc','${id(9)}','summon:cast:2','{"summoner_id":"${hero}","summon_controller":"summoner","summoning_action_id":"cast"}','active',true,2,1),
 ('${enemy}','${fight}','${fight}','monster',null,null,'{}','active',false,3,1);
 `);
 const live=sql('20261208203000_encounter_live_motion');
 await db.exec(live.slice(live.indexOf('create function private.adventure_live_access'),live.indexOf('create policy read_active_motion')));
 await db.exec(`
 create table campaigns(id uuid primary key);insert into campaigns values ('${fight}');
 create table campaign_map_settings(campaign_id uuid,active_map_id uuid);
 insert into campaign_map_settings values ('${fight}','${fight}');
 create table adventure_hex_state(campaign_id uuid,map_id uuid,session_id uuid,round_no int default 0,
   paused_round int default 0,epoch int default 0,spent jsonb default '{}',trails jsonb default '{}',unique(map_id,session_id));
 create table combat_hexes(combat_id uuid,q int,r int,movement_mode text);
 create table combat_log(combat_id uuid,campaign_id uuid,round_number int,phase text,actor_id uuid,event_type text,message text,details jsonb,player_visible bool);
 alter table adventure_map_figures add primary key(id),add character_id uuid,add npc_id uuid,add name text,add race text,add gender text,add unique(session_id,map_id,q,r);
 alter table combatants add name_snapshot text default 'Sylf',add side text default 'heroes',add max_kp int default 10,add current_psy int default 4,
   add max_psy int default 5,add movement_max int default 8,add movement_remaining int default 2,add controller_user_id uuid,add flying bool default false,add sort_order int default 1;
 alter table combat_actions add source_data jsonb default '{}';
 insert into campaign_npcs values ('${id(9)}','${fight}','sylf_frammanad');
 create function private.adventure_check_path(campaign_maps,adventure_map_figures,jsonb) returns void language sql as 'select null::void';
 create function private.adventure_move_max(adventure_map_figures) returns integer language sql as 'select 8';
 create function public.open_prepared_adventure_encounter(uuid,uuid,uuid,int,uuid,jsonb) returns uuid language sql as $$select '${id(40)}'::uuid$$;
 create function public.roll_prepared_adventure_opening_initiative(uuid,jsonb) returns void language plpgsql as $$
 begin if (select count(*) from jsonb_object_keys($2))<>2 then raise exception 'missing initiative';end if;end $$;
 `);
 const folder=new URL('../../supabase/migrations/',import.meta.url);
 const candidates=readdirSync(folder).filter(file=>file.endsWith('_live_player_turns.sql'));
 assert.equal(candidates.length,1);
 const turns=readFileSync(new URL(candidates[0],folder),'utf8');
 await db.exec(turns.slice(turns.indexOf('-- A summon has no adventure_map_figures')));

 return db;
}

export async function serverDatabase(){
 const db=await turnDatabase();
 const geometry=sql('20261124220311_adventure_living_hex');
 const follow=sql('20261206235900_start_prepared_adventure_encounter');
 await db.exec(`
   delete from combatants;
   delete from characters;
   alter table characters add data jsonb default '{}';
   alter table combat_instances add active_responder_id uuid, add initiative jsonb;
   alter table combatants alter column movement_remaining type numeric,alter column movement_max type numeric;
   alter table combatants add action_plan jsonb,add updated_at timestamptz;
   alter table combat_actions alter id set default gen_random_uuid(),add phase text,add slot_key text,
      add sequence int,add created_by uuid,add updated_at timestamptz;
   alter table combat_log add id bigserial;
   alter table combat_hexes add notes text;
   alter table campaign_maps add width int default 1000,add height int default 600,
      add objects_initialized_at timestamptz,add pixels_per_meter numeric default 30;
   create table combat_area_events(id bigint,combat_id uuid);
   create table combat_area_effects(combat_id uuid,status text);
   create table combatant_effects(combat_id uuid,combatant_id uuid,status text);
   create table campaign_map_academy(map_id uuid,configuration jsonb);
   create table campaign_map_objects(map_id uuid,object_definition_id uuid,live bool,movement_blocking bool,
      x float8,y float8,rotation numeric,scale_factor numeric);
   create table arcane_object_definitions(id uuid,width_m numeric,depth_m numeric);
   drop function private.adventure_check_path(campaign_maps,adventure_map_figures,jsonb);
   ${geometry.slice(geometry.indexOf('create function private.adventure_check_path'),geometry.indexOf('revoke all on function private.adventure_check_path'))}
   ${follow.slice(follow.indexOf('create or replace function private.follow_adventure_combatant'),follow.indexOf('end $$;',follow.indexOf('create or replace function private.follow_adventure_combatant'))+7)}
   create trigger follow_actor after update of q,r on public.combatants for each row execute function private.follow_adventure_combatant();
   create function public.alea_footprint_shape(jsonb,text) returns text language sql as $$select 'single'::text$$;
   create function public.alea_footprint_cells(int,int,text,int) returns table(q int,r int) language sql as $$select $1,$2$$;
   create table walks(steps int);
   create function private.chronicle_walk(uuid,uuid,uuid,uuid,integer,uuid,uuid,integer)
     returns void language sql as $$insert into public.walks values ($8)$$;
   create table cues(kind text,actor uuid,path jsonb);
   create function private.adventure_emit(uuid,uuid,uuid,text,jsonb) returns void language sql as $$insert into public.cues values ($4,$2,$5)$$;
   insert into combatants(id,combat_id,campaign_id,q,r,status,current_kp,movement_max,movement_remaining,
        state,name_snapshot,side,source_type,source_id,source_instance_key,sort_order,visible_to_players) values
      ('${player}','${fight}','${fight}',3,5,'active',10,8,8,'{"initiative_rank":1,"smi":10}','Lyra','heroes','character','${player}','${player}',0,true),
      ('${other}','${fight}','${fight}',8,5,'active',10,8,8,'{"initiative_rank":2,"smi":12}','B','heroes','character','${other}','${other}',1,true),
      ('${id(9)}','${fight}','${fight}',9,5,'active',12,8,8,'{"initiative_rank":3,"smi":8}','Vakt','enemies','monster',null,null,2,true);
   insert into characters(id,campaign_id,owner_id,is_npc) values
     ('${player}','${fight}','${player}',false),('${other}','${fight}','${other}',false);
   insert into adventure_map_figures(id,map_id,campaign_id,session_id,q,r,player_visible)
     select id,'${fight}','${fight}','${fight}',q,r,true from combatants;
   update combat_instances set active_actor_id='${player}',round_number=2,
      initiative='{"status":"resolved","order":["${player}","${other}","${id(9)}"]}';
   ${sql('20261214113500_live_server_turns')}
 `);
 return db;
}
