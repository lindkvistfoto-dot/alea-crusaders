import {readFileSync} from 'node:fs';
import {icarusDB,id} from './icarus-db.mjs';

const sql=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
const fight=id(1),player=id(2),sl=id(3),other=id(4);

export async function serverDatabase(){
  const db=await icarusDB();
  const turns=sql('supabase/migrations/20261209051612_adventure_player_turns.sql');
  const places=sql('supabase/migrations/20261209224500_place_map_setups.sql');
  const live=sql('supabase/migrations/20261208203000_encounter_live_motion.sql');
  await db.exec(`
    create or replace function auth.uid() returns uuid language sql as $$select current_setting('fixture.uid')::uuid$$;
    set fixture.uid='${player}';
    create or replace function private.is_campaign_gm(uuid) returns boolean language sql as $$select auth.uid()='${sl}'::uuid$$;
    create table campaigns(id uuid primary key,created_by uuid,name text);
    insert into campaigns values ('${fight}','${sl}','Fristående kampanj');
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

    create table cues(actor uuid,kind text,path jsonb);
    create or replace function private.adventure_emit(uuid,uuid,uuid,text,jsonb) returns void language sql as $$insert into public.cues values ($2,$4,$5)$$;
    drop function private.adventure_live_access(uuid);
    ${live.slice(live.indexOf('create function private.adventure_live_access'),live.indexOf('create policy read_active_motion'))}
    drop function private.adventure_motion_visible(uuid,uuid,jsonb);
    ${turns.slice(0,turns.indexOf('create or replace function public.move_adventure'))}
    drop function private.turn_roster(uuid,uuid);
    ${turns.slice(turns.indexOf('create table private.adventure_summons'),turns.indexOf('-- The casting round'))}
    grant usage on schema private to authenticated;
    insert into campaign_members values ('${fight}','${sl}','gm'),('${fight}','${other}','player');
    alter table characters add data jsonb default '{}';
    alter table combat_instances add initiative jsonb;
    alter table combatants add current_psy int,add sort_order int,add action_plan jsonb,add side text default 'heroes';
    alter table combat_actions alter id set default gen_random_uuid(),add campaign_id uuid,add combatant_id uuid,
      add phase text,add action_type text,add slot_key text,add source_data jsonb,add target_combatant_id uuid,add sequence int,
      add result jsonb,add player_visible bool,add created_by uuid,add updated_at timestamptz;
    alter table combat_log add id bigserial,add campaign_id uuid,add round_number int,add phase text,add actor_id uuid,
      add target_id uuid,add message text,add player_visible boolean;
    create table combat_area_events(id bigint,combat_id uuid);
    create table private.place_undo(fight uuid primary key,snapshots jsonb);
    ${places.slice(places.indexOf('create function private.place_keep_undo()'),places.indexOf('create function public.read_place_undo('))}
    create table walks(steps int);
    create function private.chronicle_walk(uuid,uuid,uuid,uuid,integer,uuid,uuid,integer)
      returns void language sql as $$insert into public.walks values ($8)$$;
    update combatants set state='{"initiative_rank":1,"smi":10}',sort_order=0;
    insert into combatants(id,combat_id,campaign_id,q,r,status,current_kp,movement_max,movement_remaining,
        state,name_snapshot,side,source_type,source_id,source_instance_key,sort_order) values
      ('${other}','${fight}','${fight}',8,5,'active',10,8,8,'{"initiative_rank":2,"smi":12}','B','heroes','character','${other}','${other}',1),
      ('${id(9)}','${fight}','${fight}',9,5,'active',12,8,8,'{"initiative_rank":3,"smi":8}','Vakt','enemies','monster',null,null,2);
    insert into characters(id,campaign_id,owner_id,is_npc) values ('${other}','${fight}','${other}',false);
    insert into adventure_map_figures(id,map_id,campaign_id,session_id,q,r,footprint) values ('${other}','${fight}','${fight}','${fight}',8,5,'{}');
    update combat_instances set settings=settings||'{"position_scope":"battle"}',
      initiative='{"status":"resolved","order":["${player}","${other}","${id(9)}"]}';
    ${sql('supabase/migrations/20261214101500_player_server_turns.sql')}
  `);
  return db;
}
