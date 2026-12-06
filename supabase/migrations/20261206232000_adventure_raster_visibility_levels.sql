-- Only the trusted raster service receives geometry and discovery status.
-- Keep the existing boolean for older Edge deployments and leave every
-- player-facing map info/role policy untouched.
create or replace function public.adventure_raster_plan(p_map_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('path',m.image_path,'width',m.width,'height',m.height,'areas',coalesce((
 select jsonb_agg(jsonb_build_object('shape_type',a.shape_type,'shape_data',a.shape_data,
     'status',coalesce(s.status,'unknown'),'explored',coalesce(s.status='explored',false)) order by a.sort_order,a.id)
 from public.campaign_map_areas a left join public.campaign_location_state s on s.campaign_id=a.campaign_id and s.location_id=a.location_id
 where a.map_id=m.id and a.campaign_id=m.campaign_id),'[]'::jsonb))
 from public.campaign_maps m where m.id=p_map_id and m.player_visible
$$;
revoke all on function public.adventure_raster_plan(uuid) from public,anon,authenticated;
grant execute on function public.adventure_raster_plan(uuid) to service_role;
