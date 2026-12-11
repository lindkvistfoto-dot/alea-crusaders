-- Read only, for an isolated test campaign. Run as a database reviewer with
-- psql -v campaign_id=... -v map_id=... -f scripts/acceptance/place-map-audit.sql
-- Compare before/after a draft edit and each Play. Never expose this GM view to players.
with board as (
 select b.* from private.place_maps b
 where b.campaign_id=:'campaign_id'::uuid and b.map_id=:'map_id'::uuid
), battles as (
 select i.* from public.combat_instances i join board b using (campaign_id,map_id)
)
select b.revision, b.enabled, b.played_session,
 (select count(*) from public.campaign_combat_scenes s where s.map_id=b.map_id) as scene_links,
 b.published ? 'scene' as imported_scene_key,
 jsonb_array_length(b.published->'terrain') as terrain_cells,
 (select count(*) from battles where status in ('setup','active','paused')) as open_battles,
 (select jsonb_agg(jsonb_build_object('figure',f.id,'draft',array[d->'q',d->'r'],
   'published',array[p->'q',p->'r'],'live',array[f.q,f.r]) order by f.id)
  from public.adventure_map_figures f
  left join lateral jsonb_array_elements(b.draft->'figures') d on d->>'id'=f.id::text
  left join lateral jsonb_array_elements(b.published->'figures') p on p->>'id'=f.id::text
  where f.map_id=b.map_id and f.session_id=b.played_session) as positions,
 (select jsonb_agg(jsonb_build_object('id',i.id,'status',i.status,'revision',i.settings->'place_revision',
  'scene',i.settings->'adventure_scene','round',i.round_number,
  'actions',(select count(*) from public.combat_actions a where a.combat_id=i.id),
  'reports',(select count(*) from private.group_endings e where e.combat_id=i.id)) order by i.started_at)
  from battles i) as history
from board b;
