import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
const sql=name=>readFileSync(new URL('../../supabase/migrations/'+name,import.meta.url),'utf8');
export const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
export async function icarusDB(x=3,y=5){
 const db=new PGlite(),f=id(1),a=id(2);
 const baseline=sql('20261030091654_development_schema_baseline.sql');
 const footprint=baseline.slice(baseline.indexOf('CREATE OR REPLACE FUNCTION "public"."alea_footprint_cells"'),baseline.indexOf('CREATE OR REPLACE FUNCTION "public"."alea_move_multhex"'));
 await db.exec(`
 create role authenticated;create role anon;create schema auth;create schema private;
 create function auth.uid() returns uuid language sql as $$select '${a}'::uuid$$;
 create function private.adventure_live_access(uuid) returns boolean language sql as $$select true$$;
 create table wakes(fight uuid);
 create function private.adventure_notify(uuid,boolean) returns void language sql as $$insert into public.wakes values ($1)$$;
 create function private.is_admin() returns boolean language sql as $$select false$$;
 create function private.is_campaign_gm(uuid) returns boolean language sql as $$select true$$;
 create function private.turn_roster(uuid,uuid) returns table(id uuid,owned boolean) language sql as $$select $2,true$$;
 create table campaign_map_areas(map_id uuid,campaign_id uuid,location_id uuid,shape_type text,shape_data jsonb);
 create function private.adventure_figure_discovered(uuid,uuid,int,int) returns boolean language sql as $$select true$$;
 create function private.adventure_motion_visible(uuid,uuid,jsonb) returns boolean language sql as $$select true$$;
 create function private.adventure_emit(uuid,uuid,uuid,text,jsonb) returns void language sql as $$select$$;
 create table campaign_maps(id uuid,campaign_id uuid,width int,height int,pixels_per_meter numeric,objects_initialized_at timestamptz,fully_revealed bool,player_visible bool);
 create table campaign_map_academy(map_id uuid,configuration jsonb);
 create table campaign_map_objects(map_id uuid,x float8,y float8,rotation numeric,scale_factor numeric,object_definition_id uuid,live bool,movement_blocking bool);
 create table arcane_object_definitions(id uuid,width_m numeric,depth_m numeric);
 create table adventure_map_figures(id uuid,map_id uuid,campaign_id uuid,session_id uuid,q int,r int,footprint jsonb);
 create table private.place_maps(map_id uuid,published jsonb,enabled boolean);
 create table combat_instances(id uuid,campaign_id uuid,map_id uuid,session_id uuid,active_actor_id uuid,phase text,status text,round_number int,settings jsonb,updated_at timestamptz);
 create table combatants(id uuid,combat_id uuid,campaign_id uuid,q int,r int,status text,current_kp int,movement_max int,movement_remaining numeric,state jsonb,name_snapshot text,source_instance_key text,flying boolean,updated_at timestamptz);
 create table combat_hexes(combat_id uuid,q int,r int,movement_mode text,notes text);
 create table combat_battlefield_objects(combat_id uuid,q int,r int,properties jsonb,rotation smallint,footprint jsonb);
 create table rule_effects(id uuid default gen_random_uuid(),code text unique,name text,description text,polarity text,category text,stacking text,modifiers jsonb,active bool,target_type text,duration_unit text,expiration_condition text);
 create table combatant_effects(combat_id uuid,combatant_id uuid,effect_id uuid,status text,applied_round int,expires_round int,expires_at timestamptz,source_combatant_id uuid);
 create table combat_area_effects(combat_id uuid,effect_id uuid,status text,applied_round int,expires_round int,center_q int,center_r int,radius int);
 ${footprint}
 create function private.place_cells(int,int,jsonb) returns table(q int,r int) language sql as $$select * from public.alea_footprint_cells($1,$2,'single',0)$$;
 insert into campaign_maps values ('${f}','${f}',900,600,33.333,null,true,true);
 insert into campaign_map_academy values ('${f}','{}');
 insert into combat_instances values ('${f}','${f}','${f}','${f}','${a}','movement','active',2,'{"origin":"adventure"}');
 insert into combatants values ('${a}','${f}','${f}',${x},${y},'active',12,8,8,'{}','Lyra','${a}',false);
 insert into adventure_map_figures values ('${a}','${f}','${f}','${f}',${x},${y},'{}');
 insert into private.place_maps values ('${f}','{"terrain":[]}',true);
 insert into rule_effects(code,active,modifiers) values ('spell_flyga',true,'{"type":"flight","ignore_terrain":true}');
 ${sql('20261124220727_adventure_hex_trail_boundary.sql')}
 ${sql('20261210191000_icarus_air_passage.sql')}
 create trigger follow after update of q,r on combatants for each row when ((old.q,old.r) is distinct from (new.q,new.r)) execute function private.follow_adventure_combatant();
 `);
 return db;
}
