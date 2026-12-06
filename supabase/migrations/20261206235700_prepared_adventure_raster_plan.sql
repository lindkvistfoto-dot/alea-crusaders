-- Only the trusted raster service receives art for a deliberately shared
-- and fully revealed tactical map bound to a concrete open prepared fight.
-- Authenticated access to the exact fight is checked using RLS at the Edge.
create function public.prepared_adventure_raster_plan(p_map_id uuid,p_encounter_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('path',m.image_path,'width',m.width,'height',m.height,'encounter',i.id,
   'areas',jsonb_build_array(jsonb_build_object('status','explored','explored',true,
      'shape_type','rect','shape_data',jsonb_build_object('x',0,'y',0,'width',m.width,'height',m.height))))
 from public.combat_instances i
 join public.campaign_maps m on m.id=i.map_id and m.campaign_id=i.campaign_id
 join public.game_sessions s on s.id=i.session_id and s.campaign_id=i.campaign_id
 where i.id=p_encounter_id and m.id=p_map_id and m.player_visible and m.fully_revealed
   and i.status in ('active','paused') and s.status='active'
   and i.settings->>'origin'='adventure' and i.settings->>'position_scope'='battle'
$$;
revoke all on function public.prepared_adventure_raster_plan(uuid,uuid) from public,anon,authenticated;
grant execute on function public.prepared_adventure_raster_plan(uuid,uuid) to service_role;
