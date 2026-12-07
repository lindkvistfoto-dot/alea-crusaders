-- A placed summon can be visible without making its campaign NPC record public.
-- Return only the runtime ID and verified public cutout, never the NPC row.
create function public.read_adventure_eldsalamander_poses(p_encounter uuid)
returns table(combatant_id uuid, image_path text)
language sql stable security definer set search_path='' as $$
 select actor.id, pose.image_path
 from public.combat_instances fight
 join public.game_sessions session on session.id=fight.session_id and session.campaign_id=fight.campaign_id
 join public.campaign_maps map on map.id=fight.map_id and map.campaign_id=fight.campaign_id
 join public.combatants actor on actor.combat_id=fight.id and actor.campaign_id=fight.campaign_id
 join public.campaign_npcs template on template.id=actor.source_id and template.campaign_id=fight.campaign_id
 join public.combatant_battle_poses pose on pose.combatant_id=template.id and pose.combatant_type='campaign-npc'
 where fight.id=p_encounter and fight.status='active' and session.status='active'
   and fight.settings->>'origin'='adventure'
   and actor.source_type='npc' and actor.source_instance_key like 'summon:%'
   and actor.state->>'summon_template_key'='eldsalamander_frammanad'
   and actor.state->>'summoning_action_id' is not null
   and actor.status not in ('dead','removed') and actor.current_kp>0
   and actor.state->>'in_reserve'='false'
   and template.npc_key='eldsalamander_frammanad'
   and pose.pose_key='standard' and pose.publication_status='published' and pose.is_active
   and pose.image_path ~ ('^hermes/battle-pose-cutout/'||pose.id::text||'/[a-f0-9]{64}\.webp$')
   and (private.is_campaign_gm(fight.campaign_id) or private.is_admin()
     or (private.is_campaign_member(fight.campaign_id) and actor.visible_to_players and map.player_visible
       and case when fight.settings->>'position_scope'='battle' then map.fully_revealed
         else private.adventure_figure_discovered(map.id, map.campaign_id, actor.q, actor.r) end))
 order by actor.id
$$;
revoke all on function public.read_adventure_eldsalamander_poses(uuid) from public,anon;
grant execute on function public.read_adventure_eldsalamander_poses(uuid) to authenticated;
