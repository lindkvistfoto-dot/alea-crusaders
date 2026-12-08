-- Both raster RPCs run with the invoker's rights. The Edge service needs
-- these source columns after checking map and encounter access with the caller's JWT.
grant select (id, campaign_id, image_path, width, height, player_visible, fully_revealed)
  on public.campaign_maps to service_role;
grant select (id, campaign_id, map_id, location_id, shape_type, shape_data, sort_order)
  on public.campaign_map_areas to service_role;
grant select (campaign_id, location_id, status)
  on public.campaign_location_state to service_role;
grant select (id, campaign_id, session_id, map_id, status, settings)
  on public.combat_instances to service_role;
grant select (id, campaign_id, status)
  on public.game_sessions to service_role;
