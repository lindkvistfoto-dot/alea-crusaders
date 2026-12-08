-- Reserve the existing summon template's standard pose for the verified
-- CORE release. Never create an NPC, replace an image or activate a draft.
insert into public.combatant_battle_poses
  (id, combatant_type, combatant_id, pose_key, base_key, mounting_profile, is_active, publication_status)
select 'a732d9a3-e9a2-48b0-ac0a-e254c8fbb296', 'campaign-npc', n.id, 'standard',
       'arcane-paper-doll-hexagon-base', '{}'::jsonb, false, 'draft'
from public.campaign_npcs n
where n.id='96cf0fd4-a9fa-4ca2-ab19-22a07af9e248'
  and n.npc_key='eldsalamander_frammanad'
  and not exists (
    select from public.combatant_battle_poses p
    where p.combatant_type='campaign-npc' and p.combatant_id=n.id and p.pose_key='standard'
  );
