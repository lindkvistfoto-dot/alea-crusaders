-- SL makes the map current through the ordinary map control. Play starts
-- and rolls in one transaction on that map, without relocating map figures.
create function public.play_prepared_adventure_encounter(
  p_campaign uuid,p_session uuid,p_map uuid,p_revision integer,p_scene uuid,p_actors jsonb,p_smi jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare fight uuid;
begin
  if auth.uid() is null or (private.is_campaign_gm(p_campaign) or private.is_admin()) is not true then
    raise exception 'Endast SL kan starta striden.' using errcode='42501';
  end if;
  -- Match the lock order of set_shared_current_map (map before setting).
  perform 1 from public.campaign_maps where id=p_map and campaign_id=p_campaign for share;
  perform 1 from public.campaign_map_settings where campaign_id=p_campaign and active_map_id=p_map for share;
  if not found then raise exception 'Gör kartan aktuell före Play.'; end if;
  fight:=public.open_prepared_adventure_encounter(p_campaign,p_session,p_map,p_revision,p_scene,p_actors);
  perform public.roll_prepared_adventure_opening_initiative(fight,p_smi);
  return fight;
end $$;

revoke all on function public.play_prepared_adventure_encounter(uuid,uuid,uuid,integer,uuid,jsonb,jsonb)
  from public,anon,authenticated;
grant execute on function public.play_prepared_adventure_encounter(uuid,uuid,uuid,integer,uuid,jsonb,jsonb)
  to authenticated;
