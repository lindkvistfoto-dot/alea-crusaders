-- Explicit consent for this preparation. Existing shared maps keep their discovery state.
alter table private.adventure_battle_preparations
  add column background_shared boolean not null default false,
  add column background_encounter_id uuid;

-- Only a temporarily exposed map has an owner. A map already revealed before
-- Play never acquires one, so session cleanup cannot undo its permanent flag.
create unique index adventure_background_one_encounter_per_map
  on private.adventure_battle_preparations(map_id) where background_encounter_id is not null;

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
  perform 1 from private.adventure_battle_preparations
    where session_id=p_session and campaign_id=p_campaign and map_id=p_map for update;
  if not found then raise exception 'Spara uppställningen före delning.'; end if;
  update private.adventure_battle_preparations set background_shared=true
    where session_id=p_session and map_id=p_map and not background_shared;
  if found then
    update public.campaign_maps set updated_at=now() where id=p_map;
  end if;
end $$;
revoke all on function public.share_prepared_battle_background(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.share_prepared_battle_background(uuid,uuid,uuid) to authenticated;

create or replace function public.read_adventure_battle_preparation_for_map(p_campaign uuid,p_session uuid,p_map uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if (private.is_campaign_gm(p_campaign) or private.is_admin()) is not true then
    raise exception 'Endast SL kan läsa stridsförberedelsen.' using errcode='42501';
  end if;
  return (select jsonb_build_object('map_id',p.map_id,'revision',p.revision,'figures',p.figures,'background_shared',p.background_shared,
    'background_available',p.background_shared or (m.fully_revealed and not exists (
      select from private.adventure_battle_preparations owner where owner.map_id=m.id and owner.background_encounter_id is not null)))
    from private.adventure_battle_preparations p
    join public.campaign_maps m on m.id=p.map_id and m.campaign_id=p.campaign_id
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
   ),case when exists (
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

-- Exploring linked rooms changes discovery independently of the battle background.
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

-- Existing encounter projection, motion and turn readers use fully_revealed.
-- Expose that compatibility flag only in the transaction that actually starts
-- a scoped fight. The existing open/initiative checks still roll back together.
create or replace function public.play_prepared_adventure_encounter(
  p_campaign uuid,p_session uuid,p_map uuid,p_revision integer,p_scene uuid,p_actors jsonb,p_smi jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare fight uuid; permanent boolean;
begin
  if auth.uid() is null or (private.is_campaign_gm(p_campaign) or private.is_admin()) is not true then
    raise exception 'Endast SL kan starta striden.' using errcode='42501';
  end if;
  perform 1 from public.game_sessions where id=p_session and campaign_id=p_campaign and status='active' for share;
  if not found then raise exception 'Spelmötet är inte aktivt.'; end if;
  select m.fully_revealed into permanent from public.campaign_maps m
    where m.id=p_map and m.campaign_id=p_campaign for update;
  perform 1 from public.campaign_map_settings where campaign_id=p_campaign and active_map_id=p_map for share;
  if not found then raise exception 'Gör kartan aktuell före Play.'; end if;
  permanent:=permanent and not exists(select from private.adventure_battle_preparations
    where map_id=p_map and background_encounter_id is not null);
  if permanent is not true then
    perform 1 from private.adventure_battle_preparations
      where campaign_id=p_campaign and session_id=p_session and map_id=p_map and background_shared for update;
    if not found then raise exception 'Dela och visa hela stridskartan för spelarna innan du startar på en separat karta.'; end if;
    update public.campaign_maps set fully_revealed=true where id=p_map and not fully_revealed;
  end if;
  fight:=public.open_prepared_adventure_encounter(p_campaign,p_session,p_map,p_revision,p_scene,p_actors);
  perform public.roll_prepared_adventure_opening_initiative(fight,p_smi);
  if not permanent then
    update private.adventure_battle_preparations set background_encounter_id=fight
      where session_id=p_session and map_id=p_map;
  end if;
  return fight;
end $$;

-- Keep direct map readers consistent at commit, including updates from older
-- clients. Only a flag owned by an exact prepared fight can be restored/cleared.
create function private.sync_prepared_battle_background() returns trigger
language plpgsql security definer set search_path='' as $$
declare campaign uuid; owner record; open_fight boolean; show_map boolean;
begin
  campaign:=case when tg_op='DELETE' then old.campaign_id else new.campaign_id end;
  for owner in select p.map_id,p.session_id,p.background_encounter_id from private.adventure_battle_preparations p
    where p.campaign_id=campaign and p.background_encounter_id is not null order by p.map_id for update
  loop
    select s.status in ('active','paused') and i.status in ('active','paused'),
      s.status='active' and i.status in ('active','paused') and exists(
        select from public.campaign_map_settings ms where ms.campaign_id=campaign and ms.active_map_id=i.map_id)
      into open_fight,show_map
      from public.game_sessions s join public.combat_instances i on i.session_id=s.id and i.campaign_id=s.campaign_id
      where s.id=owner.session_id and i.id=owner.background_encounter_id and i.map_id=owner.map_id
        and i.settings->>'origin'='adventure' and i.settings->>'position_scope'='battle';
    update public.campaign_maps set fully_revealed=(show_map is true)
      where id=owner.map_id and fully_revealed is distinct from (show_map is true);
    if open_fight is not true then
      update private.adventure_battle_preparations set background_encounter_id=null
        where session_id=owner.session_id and map_id=owner.map_id;
    end if;
  end loop;
  return null;
end $$;

create trigger prepared_background_current_map after insert or delete or update of active_map_id
  on public.campaign_map_settings for each row execute function private.sync_prepared_battle_background();
create trigger prepared_background_meeting after update of status on public.game_sessions
  for each row when (old.status is distinct from new.status) execute function private.sync_prepared_battle_background();
create trigger prepared_background_encounter after update of status,settings,map_id,session_id on public.combat_instances
  for each row when (old.settings->>'position_scope'='battle' and (
    old.status is distinct from new.status or old.map_id is distinct from new.map_id or old.session_id is distinct from new.session_id
    or old.settings->>'position_scope' is distinct from new.settings->>'position_scope'
    or old.settings->>'origin' is distinct from new.settings->>'origin'))
  execute function private.sync_prepared_battle_background();
create trigger prepared_background_deleted_encounter after delete on public.combat_instances
  for each row when (old.settings->>'position_scope'='battle') execute function private.sync_prepared_battle_background();

-- Deleting a meeting also cascades to its private preparations.
create function private.release_deleted_prepared_background() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update public.campaign_maps set fully_revealed=false where id=old.map_id and fully_revealed;
  return old;
end $$;
create trigger prepared_background_deleted_preparation before delete on private.adventure_battle_preparations
  for each row when (old.background_encounter_id is not null) execute function private.release_deleted_prepared_background();
revoke all on function private.sync_prepared_battle_background(),private.release_deleted_prepared_background() from public,anon,authenticated;
