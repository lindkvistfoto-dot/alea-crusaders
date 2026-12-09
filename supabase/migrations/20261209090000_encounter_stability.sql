create or replace function private.adventure_push_cue() returns trigger
language plpgsql security definer set search_path='' as $$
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
  cue:=cue||jsonb_build_object('fight',fight,'actor',actor,'target',target,
    'cueId',gen_random_uuid(),'sentAt',floor(extract(epoch from clock_timestamp())*1000)::bigint);
  for recipient in select user_id from public.campaign_members where campaign_id=campaign loop
    perform realtime.send(cue,'cue','alea-cues:'||fight::text||':'||recipient::text,true);
  end loop;
  perform set_config('realtime.topic',coalesce(previous_topic,''),true);
  return null;
exception when others then
  -- A failed animation must never roll back a legal game action.
  raise warning 'Adventure cue unavailable (%)',sqlstate;
  return null;
end $$;
revoke all on function private.adventure_push_cue() from public,anon,authenticated;

-- No client writes to a broadcast inbox. Derive sender and destinations here.
create or replace function private.encounter_receipt(f uuid, report jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare dest uuid; clean jsonb; prior text:=current_setting('realtime.topic',true);
begin
 if auth.uid() is null or not private.adventure_live_access(f) or octet_length(report::text)>8192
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

create or replace function public.encounter_sync(f uuid, after_revision bigint, report jsonb)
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
create or replace function private.encounter_discovered(f uuid) returns setof uuid
language sql stable security definer set search_path='' as $$
 select a.id from public.combatants a where a.combat_id=f and private.adventure_live_access(f)
 and private.adventure_live_actor(f,a.id)
$$;
revoke all on function private.encounter_discovered(uuid) from public,anon;
grant execute on function private.encounter_discovered(uuid) to authenticated;

create or replace function public.encounter_board(f uuid, campaign uuid, game uuid, board_map uuid, figures text[], known jsonb)
returns jsonb language sql stable security invoker set search_path='' as $$
 with fight as materialized (
   select id,name,map_id,campaign_id,session_id,status,round_number,phase,active_actor_id,active_responder_id,updated_at,
     jsonb_build_object('rows',settings->'rows','hex_scale',settings->'hex_scale',
       'opening_initiative',settings->'opening_initiative','kandra_retry',settings->'kandra_retry') settings
   from public.combat_instances where id=f and campaign_id=campaign and session_id=game and map_id=board_map
     and private.adventure_live_access(f)
 ), poses as materialized (select * from public.read_adventure_eldsalamander_poses(f)),
 actors as materialized (
   select a.* from public.combatants a where combat_id=f and campaign_id=campaign and visible_to_players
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
   'effects',array(select to_jsonb(e) from public.combatant_effects e where combat_id=f order by created_at),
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
$$;
revoke all on function public.encounter_board(uuid,uuid,uuid,uuid,text[],jsonb) from public,anon;
grant execute on function public.encounter_board(uuid,uuid,uuid,uuid,text[],jsonb) to authenticated;

notify pgrst,'reload schema';
