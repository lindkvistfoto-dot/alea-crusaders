-- Record committed walking alongside the other Chronicle facts, without
-- backfilling, publishing positions, or adding a request to the move path.
create index chronicle_walk_combat_turn_idx
 on public.chronicle_events (combat_id, round_number, actor_combatant_id)
 where event_type='play.walked' and combat_id is not null;
create unique index chronicle_walk_request_idx
 on public.chronicle_events (campaign_id, actor_source_id, (payload->>'request'))
 where event_type='play.walked' and combat_id is null and payload ? 'request';

create function private.chronicle_walk(campaign uuid, meeting uuid, battle uuid, board uuid,
  round_no integer, actor uuid, walker uuid, steps integer, request_id text default null)
returns void language sql set search_path='' as $$
 insert into public.chronicle_events(campaign_id,session_id,combat_id,map_id,round_number,phase,
   actor_combatant_id,actor_source_type,actor_source_id,actor_name,event_type,occurred_at,payload)
 select campaign,meeting,battle,board,round_no,case when battle is not null then 'movement' end,
   actor,'character',ch.id,ch.name,'play.walked',clock_timestamp(),
   jsonb_strip_nulls(jsonb_build_object('steps',steps,'request',request_id))
 from public.characters ch
 where ch.id=walker and ch.campaign_id=campaign and not ch.is_npc and steps>0
$$;
revoke all on function private.chronicle_walk(uuid,uuid,uuid,uuid,integer,uuid,uuid,integer,text)
 from public,anon,authenticated,service_role;

-- The existing undo writes this marker only after restoring the previous turn.
-- Do not observe position writes: e.g. knockback, respawn and undo are not walks.
create function private.chronicle_undo_walk() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.actor_id is null or not exists(
   select from public.combat_instances i where i.id=new.combat_id and i.campaign_id=new.campaign_id
     and i.round_number=new.round_number and i.active_actor_id=new.actor_id and i.status='active') then
   return new;
 end if;
 insert into public.chronicle_events(campaign_id,session_id,combat_id,map_id,corrects_event_id,
   event_type,occurred_at,round_number,phase,payload)
 select f.campaign_id,f.session_id,f.combat_id,f.map_id,f.id,'play.walk_correction',
   clock_timestamp(),f.round_number,f.phase,'{"reason":"turn_undo"}'
 from public.chronicle_events f
 where f.event_type='play.walked' and f.combat_id=new.combat_id and f.campaign_id=new.campaign_id
   and f.round_number=new.round_number and f.actor_combatant_id=new.actor_id
 on conflict (corrects_event_id) do nothing;
 return new;
end $$;
revoke all on function private.chronicle_undo_walk() from public,anon,authenticated,service_role;
create trigger chronicle_undo_walk after insert on public.combat_log
 for each row when (new.event_type='turn_undo') execute function private.chronicle_undo_walk();

-- Respect both the report roster and access to each ending. For exploration
-- only count meetings the viewer may see (the current meeting or a published,
-- readable meeting ending). Nothing about a walked route is shown to players.
create function private.report_walked(anchor private.group_endings, scope_index integer, hero uuid)
returns bigint language sql stable set search_path='' as $$
 select sum((f.payload->>'steps')::int)
 from public.chronicle_effective_events f
 where f.campaign_id=anchor.campaign_id and f.actor_source_id=hero
   and f.actor_source_type='character' and f.event_type='play.walked'
   and case scope_index
    when 0 then anchor.combat_id is not null and f.combat_id=anchor.combat_id
    when 1 then f.session_id=anchor.session_id
    when 2 then true else false end
   and case when f.combat_id is not null then exists(
    select from private.group_endings e where e.campaign_id=f.campaign_id and e.combat_id=f.combat_id
      and e.session_id is not distinct from f.session_id and private.can_read_ending(e)
      and (e.sequence=anchor.sequence or e.report->'characterCards' @> jsonb_build_array(jsonb_build_object('id',hero))))
   else f.session_id=anchor.session_id or exists(
    select from private.group_endings e where e.campaign_id=f.campaign_id and e.session_id=f.session_id
      and e.combat_id is null and private.can_read_ending(e))
   end
$$;
revoke all on function private.report_walked(private.group_endings,integer,uuid)
 from public,anon,authenticated,service_role;

-- Patch the installed definitions while preserving canonical movement logic
-- and all intervening terrain changes. Fail closed if a landmark drifted.
do $integration$
declare change record;src text;
begin
 for change in select * from (values
 ('public.haj_move_combatant(uuid,integer,integer,numeric,jsonb)',
  $old$ RETURN jsonb_build_object('id',p_combatant_id,$old$,
  $new$ IF v_actor.source_type='character' AND NOT v_flight THEN
  PERFORM private.chronicle_walk(i.campaign_id,i.session_id,i.id,i.map_id,v_actor.current_round,
    p_combatant_id,v_actor.source_id,v_index)
    FROM public.combat_instances i WHERE i.id=v_actor.combat_id;
 END IF;
 RETURN jsonb_build_object('id',p_combatant_id,$new$),
 ('public.command_adventure_hex(uuid,uuid,integer,text,jsonb)',
  $old$   return jsonb_build_array(jsonb_build_object('id',f.id));$old$,
  $new$   if f.character_id is not null then
     perform private.chronicle_walk(m.campaign_id,p_session,null,p_map,null,null,f.character_id,cost,
       case when p_values->>'request_id' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
         then p_values->>'request_id' end);
   end if;
   return jsonb_build_array(jsonb_build_object('id',f.id));$new$),
 ('private.report_character_cards(private.group_endings,integer)',
  $old$     'evidence',count(*),$old$,
  $new$     'evidence',count(*),
     'steps',private.report_walked(anchor,scope_index,h.id),$new$)
 ) changes(signature,needle,replacement)
 loop
  select pg_get_functiondef(change.signature::regprocedure) into strict src;
  if array_length(string_to_array(src,change.needle),1)<>2 then
   raise exception 'Unexpected movement statistics integration: %',change.signature;
  end if;
  execute replace(src,change.needle,change.replacement);
 end loop;
end $integration$;
