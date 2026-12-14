-- Live player projection. Keep the existing scopes and table policies.
set local lock_timeout='3s';
set local statement_timeout='20s';
do $guard$
begin
 lock table public.combat_instances in share row exclusive mode;
 if exists(select from public.combat_instances where status in ('active','paused')) then
  raise exception 'Install between encounters only';
 end if;
 if exists(select from (values
   ('private.adventure_push_cue()','03a0d3a27f77b8d44dccf94f6e33c9aa'),
   ('private.adventure_live_access(uuid)','27db275b1da734f6e2d3a172fe763a90'),
   ('private.adventure_live_actor(uuid, uuid)','35fcefaeb73b72c69808b5e38077562f'),
   ('private.adventure_motion_visible(uuid, uuid, jsonb)','fbd2fecfd892a2ff0cbe4856e9f4f0dd'),
   ('public.read_adventure_eldsalamander_poses(uuid)','1cdb56b509c6ef28f65e885b010e3be3'),
   ('public.read_adventure_live(uuid, bigint)','3857b73d6f97c468e369e8b60a656127'),
   ('private.turn_roster(uuid, uuid)','812f957a2353f94e02b93bb2d3e8659d'),
   ('private.turn_version(uuid)','5b1f28b88991e6a48ba7f41d109012e1')
 ) expected(proc,signature) left join pg_proc p on p.oid=to_regprocedure(expected.proc)
 where md5(p.prosrc) is distinct from expected.signature) then
  raise exception 'Unexpected definition of a LIVE encounter routine';
 end if;
end $guard$;

-- Reuse plans on a pooled connection. Authentication, membership, position
-- and visibility are evaluated anew on every execution.
CREATE OR REPLACE FUNCTION private.adventure_push_cue()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
declare
  fight uuid; actor uuid; target uuid; campaign uuid; recipient uuid;
  cue jsonb; loss integer; previous_topic text:=current_setting('realtime.topic',true);
begin
  if tg_table_name='adventure_live_events' then
    fight:=new.encounter_id; actor:=new.actor_id; target:=new.target_id;
    if new.kind not in ('move','dice') then return null; end if;
    if new.kind='move' and not private.adventure_motion_visible(fight,actor,new.payload) then return null; end if;
    -- Board-only revisions can intervene. Only paint immediately if the
    -- preceding animation was received, otherwise use ordered catch-up.
    cue:=jsonb_build_object('kind',new.kind,'revision',new.revision,'data',new.payload,
      'previous',(select max(v.revision) from private.adventure_live_events v
                  where v.encounter_id=fight and v.revision<new.revision
                    and v.moved_at>clock_timestamp()-interval '15 seconds'));
  elsif tg_table_name='combat_log' then
    fight:=new.combat_id; actor:=new.actor_id; target:=new.target_id;
    if target is null or new.player_visible is not true or new.phase<>'damage' then return null; end if;
    loss:=(new.details->>'kp_before')::integer-(new.details->>'kp_after')::integer;
    if loss is null or loss<=0 or (new.details->>'kp_after')::integer<0 then return null; end if;
    -- Never send the full log, remaining enemy HP, names or private notes.
    cue:=jsonb_build_object('kind','loss','logId',new.id,'data',loss);
  else
    fight:=new.id; actor:=new.active_actor_id;
    if actor is null then return null; end if;
    cue:=jsonb_build_object('kind','turn','data',new.round_number);
  end if;
  select i.campaign_id into campaign from public.combat_instances i
    join public.campaign_maps m on m.id=i.map_id and m.campaign_id=i.campaign_id
    join public.game_sessions s on s.id=i.session_id and s.campaign_id=i.campaign_id
    where i.id=fight and i.status='active' and s.status='active'
      and i.settings->>'origin'='adventure' and m.player_visible
      and (i.settings->>'position_scope' is distinct from 'battle' or m.fully_revealed);
  if campaign is null or (actor is not null and not private.adventure_live_actor(fight,actor))
     or (target is not null and not private.adventure_live_actor(fight,target)) then return null; end if;
  cue:=cue||jsonb_build_object('cueId',gen_random_uuid(),'fight',fight,'actor',actor,'target',target,
    'sentAt',floor(extract(epoch from clock_timestamp())*1000)::bigint);
  for recipient in select user_id from public.campaign_members where campaign_id=campaign loop
    perform realtime.send(cue,'cue','alea-cues:'||fight::text||':'||recipient::text,true);
  end loop;
  perform set_config('realtime.topic',coalesce(previous_topic,''),true);
  return null;
exception when others then
  -- A failed animation must never roll back a legal game action.
  raise warning 'Adventure cue unavailable (%)',sqlstate;
  return null;
end $function$
;

CREATE OR REPLACE FUNCTION private.adventure_live_access(fight uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
#variable_conflict use_column
begin
 return (
 select auth.uid() is not null and exists(
   select from public.combat_instances i
   join public.campaign_maps m on m.id=i.map_id and m.campaign_id=i.campaign_id
   join public.game_sessions s on s.id=i.session_id and s.campaign_id=i.campaign_id
   where i.id=fight and i.status='active' and s.status='active'
     and i.settings->>'origin'='adventure' and m.player_visible
     and (i.settings->>'position_scope' is distinct from 'battle' or m.fully_revealed)
     and (private.is_campaign_member(i.campaign_id) or private.is_campaign_gm(i.campaign_id) or private.is_admin()))
 );
end
$function$;

CREATE OR REPLACE FUNCTION private.adventure_live_actor(fight uuid, actor uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
#variable_conflict use_column
begin
 return (
 select exists(select from public.combatants a
   where a.id=actor and a.combat_id=fight and a.visible_to_players
     and a.status<>'removed' and coalesce(a.state->>'in_reserve','false')<>'true'
     and (private.adventure_motion_visible(fight,actor,'[]'::jsonb) or
       (a.source_instance_key like 'summon:%' and exists(select from public.read_adventure_eldsalamander_poses(fight) p where p.combatant_id=actor))))
 );
end
$function$;

CREATE OR REPLACE FUNCTION private.adventure_motion_visible(fight uuid, actor uuid, path jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
#variable_conflict use_column
begin
 return (
 select exists(
   select from public.combat_instances i
   join public.campaign_maps m on m.id=i.map_id and m.campaign_id=i.campaign_id
   join public.combatants a on a.combat_id=i.id and a.campaign_id=i.campaign_id
   where i.id=fight and a.id=actor and a.visible_to_players and m.player_visible
     and i.status='active' and i.settings->>'origin'='adventure'
     and case when i.settings->>'position_scope'='battle' then m.fully_revealed
       else ((a.source_instance_key like 'summon:%' and a.status<>'removed'
         and coalesce(a.state->>'in_reserve','false')<>'true'
         and private.adventure_figure_discovered(m.id,m.campaign_id,a.q,a.r))
       or exists(select from public.adventure_map_figures f where f.id::text=a.source_instance_key
         and f.map_id=m.id and f.session_id=i.session_id and f.campaign_id=i.campaign_id and f.player_visible
         and private.adventure_figure_discovered(m.id,m.campaign_id,f.q,f.r)))
       and (m.fully_revealed or not exists(
         select from generate_series(1,jsonb_array_length(path)-1) s
         where private.adventure_trail_visible(m.id,m.campaign_id,
           jsonb_build_array(path->(s-1),path->s)) is not true))
     end
 )
 );
end
$function$;

CREATE OR REPLACE FUNCTION public.read_adventure_eldsalamander_poses(p_encounter uuid)
 RETURNS TABLE(combatant_id uuid, image_path text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
#variable_conflict use_column
begin
 return query
 select actor.id, pose.image_path
 from public.combat_instances fight
 join public.game_sessions session on session.id=fight.session_id and session.campaign_id=fight.campaign_id
 join public.campaign_maps map on map.id=fight.map_id and map.campaign_id=fight.campaign_id
 join public.combatants actor on actor.combat_id=fight.id and actor.campaign_id=fight.campaign_id
 join public.campaign_npcs template on template.id=actor.source_id and template.campaign_id=fight.campaign_id
 join public.combatant_battle_poses pose on pose.combatant_id=template.id and pose.combatant_type='campaign-npc'
 where fight.id=p_encounter and fight.status='active' and session.status='active'
   and fight.settings->>'origin'='adventure'
   and actor.source_type='npc' and (actor.source_instance_key like 'summon:%' or actor.state->>'summon_bond'=actor.source_instance_key)
   and actor.state->>'summon_template_key'=template.npc_key
   and actor.state->>'summoning_action_id' is not null
   and actor.status not in ('dead','removed') and actor.current_kp>0
   and actor.state->>'in_reserve'='false'
   and template.npc_key in ('eldsalamander_frammanad','sylf_frammanad','gnom_frammanad','undin_frammanad')
   and pose.pose_key='standard' and pose.publication_status='published' and pose.is_active
   and pose.image_path ~ ('^hermes/battle-pose-cutout/'||pose.id::text||'/[a-f0-9]{64}\.webp$')
   and (private.is_campaign_gm(fight.campaign_id) or private.is_admin()
     or (private.is_campaign_member(fight.campaign_id) and actor.visible_to_players and map.player_visible
       and case when fight.settings->>'position_scope'='battle' then map.fully_revealed
         else private.adventure_figure_discovered(map.id, map.campaign_id, actor.q, actor.r) end))
 order by actor.id;
end
$function$;

CREATE OR REPLACE FUNCTION public.read_adventure_live(p_encounter uuid, p_after bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
#variable_conflict use_column
begin
 return (
 select jsonb_build_object('revision',coalesce(s.revision,0),'state',coalesce(s.state_revision,0),
   'events',coalesce((select jsonb_agg(jsonb_build_object('revision',v.revision,'actor',v.actor_id,
     'target',v.target_id,'kind',v.kind,'data',v.payload) order by v.revision)
    from private.adventure_live_events v where v.encounter_id=e.id and v.revision>p_after
      and v.moved_at>statement_timestamp()-interval '15 seconds'
      and private.adventure_live_actor(e.id,v.actor_id)
      and (v.target_id is null or private.adventure_live_actor(e.id,v.target_id))
      and case when v.kind='move' then private.adventure_motion_visible(e.id,v.actor_id,v.payload) else true end
   ),'[]'::jsonb))
 from public.combat_instances e left join public.adventure_live_signals s on s.encounter_id=e.id
 where e.id=p_encounter and private.adventure_live_access(e.id)
 );
end
$function$;

CREATE OR REPLACE FUNCTION private.turn_roster(fight uuid, viewer uuid)
 RETURNS TABLE(id uuid, owned boolean, summoned boolean)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
#variable_conflict use_column
begin
 return query
 with recursive roster as materialized (
   select a.* from public.combatants a join public.combat_instances i
     on i.id=a.combat_id and i.campaign_id=a.campaign_id where i.id=fight
 ), controlled(id) as (
   select a.id from roster a
   left join private.adventure_summons b on b.fighting=fight and b.campaign=a.campaign_id
     and b.id::text=a.state->>'summon_bond' and a.source_type='npc'
   join public.characters c on c.id=case when a.source_type='character' then a.source_id else b.caster end
     and c.campaign_id=a.campaign_id
   join public.campaign_members m on m.campaign_id=c.campaign_id and m.user_id=c.owner_id
   where c.is_npc is not true and c.owner_id=viewer and m.role='player'
   union
   select a.id from controlled caster join roster a on a.state->>'summoner_id'=caster.id::text
   where a.source_type='npc' and a.state->>'summon_controller'='summoner'
     and split_part(a.source_instance_key,':',1)='summon'
     and split_part(a.source_instance_key,':',2)=a.state->>'summoning_action_id'
 )
 select a.id, c.id is not null and a.status<>'dead', a.state->>'summoning_action_id' is not null
 from roster a left join controlled c on c.id=a.id
 where a.status<>'removed' and coalesce(a.state->>'in_reserve','false')<>'true'
   and coalesce(a.state->>'summon_dismissed','false')<>'true'
   and private.adventure_motion_visible(fight,a.id,'[]'::jsonb);
end
$function$;

CREATE OR REPLACE FUNCTION private.turn_version(fight uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
#variable_conflict use_column
begin
 return (
 select md5(concat_ws('/',x.xmin::text,
   (select string_agg(a.id::text||a.xmin::text,',' order by a.id) from public.combatants a where a.combat_id=x.id),
   (select string_agg(a.id::text||a.xmin::text,',' order by a.id) from public.combat_actions a where a.combat_id=x.id)))
 from public.combat_instances x where x.id=fight
 );
end
$function$;

-- No client writes to a broadcast inbox. Derive sender and destinations here.
create function private.encounter_receipt(f uuid, report jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare dest uuid; clean jsonb; prior text:=current_setting('realtime.topic',true);
begin
 if auth.uid() is null or private.adventure_live_access(f) is not true or octet_length(report::text)>8192
    or jsonb_typeof(report->'frames') is distinct from 'array' or jsonb_array_length(report->'frames')>64
 then raise insufficient_privilege; end if;
 select jsonb_build_object('fight',f,'user',auth.uid(),'connected',(report->>'connected')::boolean,
   'rejoins',(report->>'rejoins')::integer,'requests',(report->>'requests')::integer,
   'frames',coalesce(jsonb_agg(jsonb_build_object('key',x->>'key','at',(x->>'at')::bigint))
     filter(where x->>'key' ~ '^(r[0-9]{1,19}|l[0-9]{1,19}|[0-9a-f-]{36})$'),'[]'::jsonb))
 into clean from jsonb_array_elements(report->'frames') x;
 for dest in select m.user_id from public.campaign_members m join public.combat_instances i
   on i.campaign_id=m.campaign_id where i.id=f and m.role='gm'
 loop perform realtime.send(clean,'receipt','alea-cues:'||f||':'||dest,true); end loop;
 perform set_config('realtime.topic',coalesce(prior,''),true);
end $$;
revoke all on function private.encounter_receipt(uuid,jsonb) from public,anon;
grant execute on function private.encounter_receipt(uuid,jsonb) to authenticated;

create function public.encounter_sync(f uuid, after_revision bigint, report jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare batch jsonb;
begin
 batch:=public.read_adventure_live(f,after_revision);
 if batch is null then return null; end if;
 if report is not null then
   begin perform private.encounter_receipt(f,report);
   exception when others then report:=null; end;
 end if;
 return batch||jsonb_build_object('accepted',report is not null,
   'turns',public.adventure_player_turn(f,'state','{}'),
   'clock',floor(extract(epoch from clock_timestamp())*1000)::bigint);
end $$;
revoke all on function public.encounter_sync(uuid,bigint,jsonb) from public,anon;
grant execute on function public.encounter_sync(uuid,bigint,jsonb) to authenticated;

-- Intersect the map selection with server discovery. Never elevate the table
-- reads below. RLS and the caller's column grants still apply.
CREATE FUNCTION private.encounter_discovered(f uuid)
 RETURNS SETOF uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
#variable_conflict use_column
begin
 return query

 select a.id from public.combatants a where a.combat_id=f and private.adventure_live_access(f)
 and private.adventure_live_actor(f,a.id);
end
$function$;

revoke all on function private.encounter_discovered(uuid) from public,anon;
grant execute on function private.encounter_discovered(uuid) to authenticated;

CREATE FUNCTION public.encounter_board(f uuid, campaign uuid, game uuid, board_map uuid, figures text[], known jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
#variable_conflict use_column
begin
 return (

 with fight as materialized (
   select id,name,map_id,campaign_id,session_id,status,round_number,phase,active_actor_id,active_responder_id,updated_at,
     settings
   from public.adventure_player_encounters where id=f and campaign_id=campaign and session_id=game and map_id=board_map
     and status='active' and private.adventure_live_access(f)
 ), poses as materialized (select * from public.read_adventure_eldsalamander_poses(f)),
 actors as materialized (
   select a.* from public.combatants a where combat_id=f and campaign_id=campaign and visible_to_players
     and coalesce(a.state->>'summon_dismissed','false')<>'true'
     and a.id in (select private.encounter_discovered(f))
     and ((a.source_instance_key not like 'summon:%' and a.source_instance_key=any(figures))
       or a.id in (select combatant_id from poses) or
       (a.source_instance_key like 'summon:%' and a.state->>'summoning_action_id' is not null))
 ), logs as (
   select l.* from public.combat_log l where combat_id=f and player_visible
     and (actor_id is null or actor_id in (select id from actors))
     and (target_id is null or target_id in (select id from actors))
 ), indicators as (
   select id,round_number,phase,actor_id,target_id,event_type,player_visible,
     jsonb_build_object('kp_before',details->'kp_before','kp_after',details->'kp_after') details
   from logs where (phase='damage' or event_type in ('turn_end','turn_undo'))
     and (actor_id is not null or target_id is not null)
 ), versions as (select id,to_jsonb(i) item,md5(to_jsonb(i)::text) tag from indicators i)
 select jsonb_build_object('fight',to_jsonb(b)||jsonb_build_object(
   'active_actor_id',(select id from actors where id=b.active_actor_id),
   'active_responder_id',(select id from actors where id=b.active_responder_id)),'poses',array(select to_jsonb(p) from poses p),
   'hexes',array(select to_jsonb(h) from public.combat_hexes h where combat_id=f order by r,q),
   'objects',array(select to_jsonb(o) from public.combat_battlefield_objects o where combat_id=f and visible_to_players order by r,q),
   'effects',array(select to_jsonb(e) from public.combatant_effects e where combat_id=f
     and combatant_id in (select id from actors) order by created_at),
   'areas',array(select to_jsonb(e) from public.combat_area_effects e where combat_id=f order by created_at),
   'actors',array(select to_jsonb(a) from actors a order by sort_order,name_snapshot),
   'log',array(select to_jsonb(l) from logs l where actor_id is not null and
     (event_type<>'gm_event_pending' or details->>'queue_status'='pending') order by created_at desc,id desc limit 60),
   'tags',coalesce((select jsonb_object_agg(id,tag) from versions),'{}'::jsonb),
   'changed',array(select item from versions where known->>id::text is distinct from tag),
   'actions',array(select to_jsonb(a) from public.combat_actions a where combat_id=f and player_visible
     and combatant_id in (select id from actors) and (target_combatant_id is null or target_combatant_id in (select id from actors))
     and (a.round_number>=greatest(1,b.round_number-1) or result->>'cast_round'=b.round_number::text
       or (action_type='parry' and a.status='resolved' and result->'shield_durability'->>'destroyed'='true')
       or (action_type='spell' and a.status='planned' and source_data->>'casting_spell'='true'))
     order by a.round_number desc,sequence,created_at))
 from fight b
 );
end
$function$;

revoke all on function public.encounter_board(uuid,uuid,uuid,uuid,text[],jsonb) from public,anon;
grant execute on function public.encounter_board(uuid,uuid,uuid,uuid,text[],jsonb) to authenticated;

notify pgrst,'reload schema';
