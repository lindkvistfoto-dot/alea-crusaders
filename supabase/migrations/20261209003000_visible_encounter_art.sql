-- Players need the miniature, never access to the underlying monster register.
create or replace function public.read_adventure_figure_art(p_encounter uuid)
returns table(actor_id uuid,hero_key text,poses jsonb)
language sql stable security definer set search_path='' as $$
 select a.id,
   case when a.side='heroes' then
     case when ch.data->>'heroClassProfile' in ('astrid','lyra','evalin') then ch.data->>'heroClassProfile'
          when ch.data->>'id' in ('astrid','lyra','evalin') then ch.data->>'id' end end,
   coalesce((select jsonb_object_agg(p.pose_key,p.image_path order by p.combatant_type)
     from public.combatant_battle_poses p
     where p.combatant_id=a.source_id and p.is_active and p.publication_status='published'
       and p.image_path ~ '^hermes/battle-pose-cutout/[a-f0-9-]{36}/[a-f0-9]{64}[.]webp$'
       and ((a.source_type='monster' and p.combatant_type in ('monster','enemy')
           and exists(select from public.campaign_monsters m where m.id=a.source_id and m.campaign_id=a.campaign_id))
         or (a.source_type='npc' and p.combatant_type='campaign-npc'
           and exists(select from public.campaign_npcs n where n.id=a.source_id and n.campaign_id=a.campaign_id))
         or (ch.id is not null and p.combatant_type in ('character','character-npc')))), '{}'::jsonb)
 from public.combatants a
 left join public.characters ch on a.source_type='character' and ch.id=a.source_id and ch.campaign_id=a.campaign_id
 where a.combat_id=p_encounter and private.adventure_live_access(p_encounter)
   and private.adventure_live_actor(p_encounter,a.id)
$$;
revoke all on function public.read_adventure_figure_art(uuid) from public,anon;
grant execute on function public.read_adventure_figure_art(uuid) to authenticated;
