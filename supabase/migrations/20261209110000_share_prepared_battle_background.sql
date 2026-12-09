-- Explicit consent for this preparation. Existing shared maps keep their discovery state.
alter table private.adventure_battle_preparations
  add column background_shared boolean not null default false;

create function public.share_prepared_battle_background(p_campaign uuid,p_session uuid,p_map uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or (private.is_campaign_gm(p_campaign) or private.is_admin()) is not true then
    raise exception 'Endast SL kan dela stridsbakgrunden.' using errcode='42501';
  end if;
  perform 1 from public.game_sessions where id=p_session and campaign_id=p_campaign and status='active' for share;
  if not found then raise exception 'Spelmötet är inte aktivt.'; end if;
  perform 1 from public.campaign_maps where id=p_map and campaign_id=p_campaign and player_visible for update;
  if not found then raise exception 'Dela först den valda kartan.'; end if;
  perform 1 from public.campaign_map_settings where campaign_id=p_campaign and active_map_id=p_map for share;
  if not found then raise exception 'Gör stridskartan aktuell först.'; end if;
  update private.adventure_battle_preparations set background_shared=true
    where session_id=p_session and campaign_id=p_campaign and map_id=p_map;
  if not found then raise exception 'Spara uppställningen före delning.'; end if;
  update public.campaign_maps set fully_revealed=true where id=p_map and not fully_revealed;
end $$;
revoke all on function public.share_prepared_battle_background(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.share_prepared_battle_background(uuid,uuid,uuid) to authenticated;

create or replace function public.read_adventure_battle_preparation_for_map(p_campaign uuid,p_session uuid,p_map uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if (private.is_campaign_gm(p_campaign) or private.is_admin()) is not true then
    raise exception 'Endast SL kan läsa stridsförberedelsen.' using errcode='42501';
  end if;
  return (select jsonb_build_object('map_id',p.map_id,'revision',p.revision,'figures',p.figures,'background_shared',p.background_shared)
    from private.adventure_battle_preparations p
    join public.game_sessions s on s.id=p.session_id and s.campaign_id=p.campaign_id
    where p.campaign_id=p_campaign and p.session_id=p_session and p.map_id=p_map and s.status='active');
end $$;

-- Only the existing trusted raster service can read this plan. Preserve all room
-- masks when areas exist. For an empty map the chosen backdrop has no room metadata.
create or replace function public.adventure_raster_plan(p_map_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('path',m.image_path,'width',m.width,'height',m.height,'areas',
   coalesce((
     select jsonb_agg(jsonb_build_object('shape_type',a.shape_type,'shape_data',a.shape_data,
       'status',coalesce(s.status,'unknown'),'explored',coalesce(s.status='explored',false)) order by a.sort_order,a.id)
     from public.campaign_map_areas a left join public.campaign_location_state s on s.campaign_id=a.campaign_id and s.location_id=a.location_id
     where a.map_id=m.id and a.campaign_id=m.campaign_id
   ),case when m.fully_revealed and exists (
     select from private.adventure_battle_preparations p
     join public.game_sessions gs on gs.id=p.session_id and gs.campaign_id=p.campaign_id and gs.status='active'
     join public.campaign_map_settings ms on ms.campaign_id=p.campaign_id and ms.active_map_id=p.map_id
     where p.map_id=m.id and p.campaign_id=m.campaign_id and p.background_shared
   ) then jsonb_build_array(jsonb_build_object('shape_type','rect','shape_data',jsonb_build_object(
     'x',0,'y',0,'width',m.width,'height',m.height),'status','explored','explored',true)) else '[]'::jsonb end))
 from public.campaign_maps m where m.id=p_map_id and m.player_visible
$$;
revoke all on function public.adventure_raster_plan(uuid) from public,anon,authenticated;
grant execute on function public.adventure_raster_plan(uuid) to service_role;

-- Exploring linked rooms must not undo an explicitly shared battle background.
CREATE OR REPLACE FUNCTION "public"."reveal_campaign_map"("p_map_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_campaign_id uuid;
begin
  select m.campaign_id
    into v_campaign_id
  from public.campaign_maps m
  where m.id = p_map_id;

  if v_campaign_id is null then
    raise exception 'Kartan finns inte.';
  end if;

  if not (
    private.is_admin()
    or private.is_campaign_gm(v_campaign_id)
  ) then
    raise exception 'Du har inte behörighet att låsa upp kartan.';
  end if;

  update public.campaign_maps m
  set
    fully_revealed = m.fully_revealed and exists (
      select from public.game_sessions gs
      where gs.campaign_id=v_campaign_id and gs.status='active' and
        public.read_adventure_battle_preparation_for_map(v_campaign_id,gs.id,p_map_id)->>'background_shared'='true'
    ),
    player_visible = true,
    first_activated_at = coalesce(first_activated_at, now()),
    last_activated_at = now(),
    updated_at = now()
  where id = p_map_id;

  insert into public.campaign_location_state (
    location_id,
    campaign_id,
    status,
    updated_by,
    updated_at
  )
  select distinct
    a.location_id,
    v_campaign_id,
    'explored',
    auth.uid(),
    now()
  from public.campaign_map_areas a
  join public.campaign_locations l
    on l.id = a.location_id
   and l.campaign_id = v_campaign_id
  where a.map_id = p_map_id
    and a.location_id is not null
  on conflict (location_id)
  do update set
    campaign_id = excluded.campaign_id,
    status = 'explored',
    updated_by = auth.uid(),
    updated_at = now();

  return p_map_id;
end;
$$;
