-- A read-only placement scale in the existing authenticated response.
CREATE OR REPLACE FUNCTION public.read_adventure_hex(p_map uuid, p_session uuid, p_manager boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('round',coalesce(s.round_no,0),'epoch',coalesce(s.epoch,0),'prefs',coalesce(s.prefs,'{}'),
   'dispositions',case when p_manager and (private.is_campaign_gm(m.campaign_id) or private.is_admin()) then coalesce(s.dispositions,'{}') else '{}'::jsonb end,
   'gridPixelsPerMeter',coalesce(
     (select (a.configuration->>'pixelsPerMeter')::float8 from public.campaign_map_academy a
       where a.map_id=m.id and a.campaign_id=m.campaign_id),
     (to_jsonb(m)->>'pixels_per_meter')::float8,m.height/45.0),
   'trails',case when not p_manager then (select coalesce(jsonb_object_agg(f.id,t.value->'cells'),'{}')
     from jsonb_each(s.trails) t join public.adventure_map_figures f on f.id=t.key::uuid
     where f.map_id=m.id and f.session_id=g.id and f.player_visible and
       (t.value->>'until')::timestamptz>now() and
       t.value->'cells'->-1=jsonb_build_array(f.q,f.r) and private.adventure_trail_visible(m.id,m.campaign_id,t.value->'cells'))
     else '{}'::jsonb end,
   'budgets',case when p_manager and (private.is_campaign_gm(m.campaign_id) or private.is_admin()) and s.round_no>0 then
     (select coalesce(jsonb_object_agg(f.id,jsonb_build_object('max',private.adventure_move_max(f),'spent',coalesce((s.spent->>f.id::text)::int,0))),'{}')
      from public.adventure_map_figures f where f.session_id=p_session and f.map_id=m.id) else '{}'::jsonb end)
 from public.campaign_maps m join public.game_sessions g on g.campaign_id=m.campaign_id and g.id=p_session
 left join public.adventure_hex_state s on s.map_id=m.id and s.session_id=g.id
 where m.id=p_map and g.status='active' and
 ((p_manager and (private.is_admin() or private.is_campaign_gm(m.campaign_id))) or
 (m.player_visible and (private.is_campaign_member(m.campaign_id) or private.is_admin() or private.is_campaign_gm(m.campaign_id))))
$function$;
