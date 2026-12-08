-- Only the map, turn and participant references safe for the player cross this boundary.
-- Owner rights are intentional. The base row also contains the GM's undo snapshots.
-- A security barrier prevents user filters from running before these predicates.
create view public.adventure_player_encounters with (security_barrier=true) as
select i.id, i.campaign_id, i.session_id, i.map_id, m.name, i.status,
       i.round_number, i.phase, i.updated_at,
       actor.id as active_actor_id, responder.id as active_responder_id,
       jsonb_build_object('origin','adventure',
         'position_scope',case when i.settings->>'position_scope'='battle' then 'battle' end,
         'opening_initiative',i.settings->'opening_initiative'='true'::jsonb,
         'rows',case when jsonb_typeof(i.settings->'rows')='number' then i.settings->'rows' end,
         'hex_scale',case when jsonb_typeof(i.settings->'hex_scale')='number' then i.settings->'hex_scale' end) as settings
from public.combat_instances i
join public.campaign_maps m on m.id=i.map_id and m.campaign_id=i.campaign_id
join public.game_sessions s on s.id=i.session_id and s.campaign_id=i.campaign_id
left join public.combatants actor on actor.combat_id=i.id and actor.id=i.active_actor_id
  and actor.campaign_id=i.campaign_id and actor.visible_to_players
left join public.combatants responder on responder.combat_id=i.id and responder.id=i.active_responder_id
  and responder.campaign_id=i.campaign_id and responder.visible_to_players
where auth.uid() is not null and (private.is_campaign_member(i.campaign_id)
  or private.is_campaign_gm(i.campaign_id) or private.is_admin())
  and i.settings->>'origin'='adventure' and i.status in ('active','paused') and s.status='active'
  and m.player_visible and (i.settings->>'position_scope' is distinct from 'battle' or m.fully_revealed);
revoke all on public.adventure_player_encounters from public,anon,authenticated;
grant select on public.adventure_player_encounters to authenticated;

-- The client-info header selects an app namespace. A caller can set it manually.
create policy adventure_private_instance on public.combat_instances as restrictive
for select to authenticated using (
  settings->>'origin' is distinct from 'adventure' or private.is_campaign_gm(campaign_id) or private.is_admin()
);

-- Keep classic visibility intact. In adventure, even a hidden hero stays hidden.
create function private.adventure_actor_scope(c uuid, fight uuid, actor uuid, target uuid)
returns boolean language sql stable security definer set search_path='' as $fn$
 select (private.is_admin() or private.is_campaign_gm(c)) or
 (private.is_campaign_member(c) and exists (
   select 1 from public.combat_instances i where i.id=fight and i.campaign_id=c and
   (i.settings->>'origin' is distinct from 'adventure' or (
     (actor is null or exists(select from public.combatants a where a.id=actor and a.combat_id=fight and a.campaign_id=c and a.visible_to_players))
     and (target is null or exists(select from public.combatants a where a.id=target and a.combat_id=fight and a.campaign_id=c and a.visible_to_players))
   ))
 ))
$fn$;
revoke all on function private.adventure_actor_scope(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function private.adventure_actor_scope(uuid,uuid,uuid,uuid) to authenticated;
create policy adventure_visible_actor on public.combatants as restrictive for select to authenticated
using (private.adventure_actor_scope(campaign_id,combat_id,id,null));
create policy adventure_visible_events on public.combat_log as restrictive for select to authenticated
using (private.adventure_actor_scope(campaign_id,combat_id,actor_id,target_id));
create policy adventure_visible_actions on public.combat_actions as restrictive for select to authenticated
using (private.adventure_actor_scope(campaign_id,combat_id,combatant_id,target_combatant_id));
notify pgrst,'reload schema';
