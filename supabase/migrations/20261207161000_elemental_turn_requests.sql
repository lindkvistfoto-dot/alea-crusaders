-- A player can ask the active SL client to execute one normal elemental turn action.
-- No player receives direct writes to combatants, actions, log, or the fight.
create table public.elemental_turn_requests (
 id uuid primary key,
 combat_id uuid not null references public.combat_instances(id) on delete cascade,
 actor_id uuid not null references public.combatants(id) on delete cascade,
 requester uuid not null,
 round_number integer not null,
 from_q integer not null,
 from_r integer not null,
 remaining numeric not null,
 command jsonb not null,
 status text not null default 'pending' check(status in ('pending','claimed','done','rejected','review')),
 claimed_by uuid,
 created_at timestamptz not null default clock_timestamp()
);
create unique index elemental_turn_one_outstanding on public.elemental_turn_requests(combat_id)
 where status in ('pending','claimed');
create index elemental_turn_recent on public.elemental_turn_requests(combat_id, requester, created_at desc);
alter table public.elemental_turn_requests enable row level security;
revoke all on public.elemental_turn_requests from public, anon, authenticated;

create function private.elemental_turn_owned(p_actor uuid,p_user uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists (
  select 1 from public.combatants a
  join public.combatants caster on caster.combat_id=a.combat_id
   and caster.campaign_id=a.campaign_id and caster.id::text=a.state->>'summoner_id'
  join public.characters ch on ch.id=caster.source_id and ch.campaign_id=a.campaign_id
  join public.campaign_npcs n on n.id=a.source_id and n.campaign_id=a.campaign_id
  where a.id=p_actor and p_user is not null and a.controller_user_id=p_user
   and caster.source_type='character' and caster.controller_user_id=p_user and ch.owner_id=p_user
   and a.source_type='npc' and a.visible_to_players and a.source_instance_key like 'summon:%'
   and a.state->>'summon_controller'='summoner' and a.state->>'summon_template_key'=n.npc_key
   and n.npc_key in ('eldsalamander_frammanad','sylf_frammanad','gnom_frammanad','undin_frammanad')
 )
$$;
revoke all on function private.elemental_turn_owned(uuid,uuid) from public, anon, authenticated;

create function public.request_elemental_turn(p_id uuid,p_actor uuid,p_round integer,
 p_q integer,p_r integer,p_remaining numeric,p_command jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.combatants; i public.combat_instances; e public.elemental_turn_requests;
 u uuid:=auth.uid(); kind text:=p_command->>'kind';
begin
 select * into a from public.combatants where id=p_actor;
 if not found or private.is_campaign_member(a.campaign_id) is not true
    or private.elemental_turn_owned(p_actor,u) is not true then
  raise exception 'Du kan inte styra denna elementar.' using errcode='42501';
 end if;
 select * into strict i from public.combat_instances where id=a.combat_id and campaign_id=a.campaign_id for update;
 select * into strict a from public.combatants where id=p_actor and combat_id=i.id for update;
 if private.elemental_turn_owned(p_actor,u) is not true then
  raise exception 'Du kan inte styra denna elementar.' using errcode='42501';
 end if;
 select * into e from public.elemental_turn_requests where id=p_id;
 if found then
  if (e.actor_id,e.requester,e.round_number,e.from_q,e.from_r,e.remaining,e.command)
      is distinct from (p_actor,u,p_round,p_q,p_r,p_remaining,p_command) then
   raise exception 'Begäran stämmer inte med tidigare drag.' using errcode='22023';
  end if;
  return jsonb_build_object('id',e.id,'status',e.status);
 end if;
 if i.status<>'active' or i.phase<>'movement' or i.active_actor_id is distinct from p_actor
    or i.round_number is distinct from p_round or a.status in ('dead','removed','defeated')
    or (a.q,a.r,a.movement_remaining) is distinct from (p_q,p_r,p_remaining) then
  raise exception 'Det är inte elementarens aktuella drag.' using errcode='40001';
 end if;
 if p_id is null or jsonb_typeof(p_command) is distinct from 'object' or length(p_command::text)>400
    or coalesce(kind,'') not in ('move','attack','end') then
  raise exception 'Ogiltigt drag.' using errcode='22023';
 end if;
 if kind='move' and (coalesce(p_command->>'q','') !~ '^-?[0-9]{1,5}$'
      or coalesce(p_command->>'r','') !~ '^-?[0-9]{1,5}$'
      or (p_command-'kind'-'q'-'r')<>'{}'::jsonb) then
  raise exception 'Ogiltigt mål.' using errcode='22023';
 elsif kind='attack' then
  if coalesce(p_command->>'target','') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
     or coalesce(length(p_command->>'weapon'),0) not between 1 and 150
     or (p_command-'kind'-'target'-'weapon')<>'{}'::jsonb then
   raise exception 'Ogiltig attack.' using errcode='22023';
  end if;
  if not exists(select 1 from public.combatants b where b.id=(p_command->>'target')::uuid
   and b.combat_id=i.id and b.campaign_id=i.campaign_id and b.visible_to_players and b.id<>a.id
   and b.status not in ('dead','removed','defeated')) then
   raise exception 'Ogiltigt mål.' using errcode='22023';
  end if;
 elsif kind='end' and (p_command-'kind')<>'{}'::jsonb then
  raise exception 'Ogiltigt drag.' using errcode='22023';
 end if;
 -- An unclaimed request never follows the table into a later turn.
 update public.elemental_turn_requests set status='rejected'
  where combat_id=i.id and status='pending'
   and (actor_id<>p_actor or round_number<>p_round or created_at<clock_timestamp()-interval '30 seconds');
 -- An interrupted execution is never requeued. Keep its original turn closed
 -- to further remote requests; the SL can still finish it in their controls.
 update public.elemental_turn_requests set status='review'
  where combat_id=i.id and status='claimed'
   and (actor_id<>p_actor or round_number<>p_round or created_at<clock_timestamp()-interval '45 seconds');
 if exists(select from public.elemental_turn_requests where combat_id=i.id
    and actor_id=p_actor and round_number=p_round and status='review') then
  raise exception 'SL måste kontrollera det tidigare draget.' using errcode='55000';
 end if;
 insert into public.elemental_turn_requests(id,combat_id,actor_id,requester,round_number,from_q,from_r,remaining,command)
  values(p_id,i.id,p_actor,u,p_round,p_q,p_r,p_remaining,p_command);
 return jsonb_build_object('id',p_id,'status','pending');
end $$;

create function public.claim_elemental_turn(p_combat uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare i public.combat_instances; a public.combatants; e public.elemental_turn_requests;
begin
 select * into i from public.combat_instances where id=p_combat;
 if not found or auth.uid() is null or (private.is_campaign_gm(i.campaign_id) or private.is_admin()) is not true then
  raise exception 'Endast SL får verkställa drag.' using errcode='42501';
 end if;
 select * into strict i from public.combat_instances where id=p_combat for update;
 select * into e from public.elemental_turn_requests where combat_id=p_combat and status='pending' for update;
 if not found then return null; end if;
 select * into a from public.combatants where id=e.actor_id and combat_id=p_combat for update;
 if not found or not (i.status='active' and i.phase='movement' and i.active_actor_id is not distinct from e.actor_id
   and i.round_number=e.round_number and (a.q,a.r,a.movement_remaining) is not distinct from (e.from_q,e.from_r,e.remaining))
   or a.status in ('dead','removed','defeated') or e.created_at<clock_timestamp()-interval '30 seconds'
   or private.elemental_turn_owned(e.actor_id,e.requester) is not true then
  update public.elemental_turn_requests set status='rejected' where id=e.id;
  return null;
 end if;
 update public.elemental_turn_requests set status='claimed',claimed_by=auth.uid() where id=e.id;
 return jsonb_build_object('id',e.id,'actor_id',e.actor_id,'round_number',e.round_number,
  'q',e.from_q,'r',e.from_r,'remaining',e.remaining,'command',e.command);
end $$;

create function public.finish_elemental_turn(p_id uuid,p_status text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_status is null or p_status not in ('done','rejected','review') then return false; end if;
 update public.elemental_turn_requests e set status=p_status
 from public.combat_instances i where e.id=p_id and i.id=e.combat_id and e.status='claimed' and e.claimed_by=auth.uid()
  and (private.is_campaign_gm(i.campaign_id) or private.is_admin());
 return found;
end $$;

create function public.read_elemental_turn(p_id uuid)
returns text language sql stable security definer set search_path='' as $$
 select case when e.status='pending' and
   (e.created_at<statement_timestamp()-interval '30 seconds' or i.status<>'active'
    or i.active_actor_id is distinct from e.actor_id or i.round_number<>e.round_number) then 'rejected'
   when e.status='claimed' and e.created_at<statement_timestamp()-interval '45 seconds' then 'review'
   else e.status end
 from public.elemental_turn_requests e join public.combat_instances i on i.id=e.combat_id
 where e.id=p_id and e.requester=auth.uid() and private.is_campaign_member(i.campaign_id)
$$;

revoke all on function public.request_elemental_turn(uuid,uuid,integer,integer,integer,numeric,jsonb),
 public.claim_elemental_turn(uuid),public.finish_elemental_turn(uuid,text),public.read_elemental_turn(uuid)
 from public, anon, authenticated;
grant execute on function public.request_elemental_turn(uuid,uuid,integer,integer,integer,numeric,jsonb),
 public.claim_elemental_turn(uuid),public.finish_elemental_turn(uuid,text),public.read_elemental_turn(uuid) to authenticated;

-- Unlike placed figures, a summoned actor has no map-figure ID. Supply only
-- this participant's own explicitly visible actors to their embedded view.
create function public.read_owned_elemental_actors(p_combat uuid)
returns setof public.combatants language sql stable security definer set search_path='' as $$
 select a.* from public.combatants a join public.combat_instances i on i.id=a.combat_id and i.campaign_id=a.campaign_id
 where i.id=p_combat and i.status in ('active','paused') and a.status not in ('removed','dead','defeated')
 and a.controller_user_id=auth.uid() and private.is_campaign_member(i.campaign_id)
 and private.elemental_turn_owned(a.id,auth.uid())
 order by a.sort_order
$$;
revoke all on function public.read_owned_elemental_actors(uuid) from public, anon, authenticated;
grant execute on function public.read_owned_elemental_actors(uuid) to authenticated;

-- Overview-map fights keep summons in the battle only. They still pass the
-- original floor, route, footprint and movement checks as other actors do.
create or replace function public.move_adventure_combatant(p_combatant_id uuid,p_from_q integer,p_from_r integer,
  p_expected_remaining numeric,p_path jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.combatants; i public.combat_instances; f public.adventure_map_figures;
  m public.campaign_maps; route jsonb; result jsonb;
begin
  select * into strict c from public.combatants where id=p_combatant_id for update;
  select * into strict i from public.combat_instances where id=c.combat_id and settings->>'origin'='adventure' and status='active';
  if (private.is_campaign_gm(i.campaign_id) or private.is_admin()) is not true then
    raise exception 'Endast SL kan flytta en kombattant.' using errcode='42501';
  end if;
  if i.settings->>'position_scope'='battle' or (
    c.source_type='npc' and c.source_instance_key like 'summon:%' and c.state->>'summon_controller'='summoner'
    and exists(select from public.campaign_npcs n where n.id=c.source_id and n.campaign_id=c.campaign_id
      and n.npc_key=c.state->>'summon_template_key'
      and n.npc_key in ('eldsalamander_frammanad','sylf_frammanad','gnom_frammanad','undin_frammanad'))
  ) then
    f.q=c.q;f.r=c.r;
  else
    select * into strict f from public.adventure_map_figures where id=c.source_instance_key::uuid
      and map_id=i.map_id and session_id=i.session_id for update;
  end if;
  if (f.q,f.r) is distinct from (p_from_q,p_from_r) then raise exception 'Figuren har flyttats.'; end if;
  select * into strict m from public.campaign_maps where id=i.map_id;
  select jsonb_agg(jsonb_build_array(h->'q',h->'r') order by step) into route
    from jsonb_array_elements(p_path) with ordinality cells(h,step);
  perform private.adventure_check_path(m,f,route);
  perform set_config('alea.adventure_path_actor',c.id::text,true);
  result=public.alea_move_multhex(c.id,p_from_q,p_from_r,p_expected_remaining,p_path);
  perform set_config('alea.adventure_path_actor','',true);
  return result;
end $$;
