-- Preserve the legacy share-and-present command. The new action only announces a visibility refresh.
create or replace function public.command_arcane_reveal(p_campaign uuid,p_source text,p_picture uuid,p_action text,p_command uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare pic record; meeting uuid; delivery text:='refresh'; desired boolean;
begin
 if auth.uid() is null or not (private.is_campaign_gm(p_campaign) or private.is_admin()) then
  raise exception 'Endast SL får dela eller presentera platsbilder.' using errcode='42501';
 end if;
 if p_picture is null or p_command is null or p_action is null or p_action not in ('share','share_only','revoke','frame','full') then raise exception 'Ogiltig bildåtgärd.';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_campaign::text,0));
 select * into pic from private.gallery_picture(p_campaign,p_source,p_picture);
 if not found then raise exception 'Platsbilden kunde inte hittas.';end if;
 if p_action<>'revoke' and not exists (
  select 1 from public.campaign_map_areas a join public.campaign_maps m on m.id=a.map_id and m.campaign_id=a.campaign_id and m.player_visible
  join public.campaign_location_state s on s.campaign_id=a.campaign_id and s.location_id=a.location_id and s.status='explored'
  where a.campaign_id=p_campaign and a.location_id=pic.location_id
 ) then raise exception 'Visa platsen som utforskad på en delad karta innan bilden visas för spelarna.';end if;
 select id into meeting from public.game_sessions where campaign_id=p_campaign and status='active' ;
 if p_action in ('share','share_only','revoke') then
  desired:=p_action in ('share','share_only');
  -- A converted legacy picture can have two references for the same room/file.
  if p_action='share' and not pic.player_visible then delivery:='full';end if;
  update public.campaign_location_assets a set player_visible=desired
  where pic.storage_bucket='campaign-location-assets' and a.campaign_id=p_campaign and a.location_id=pic.location_id
    and a.asset_type='image' and a.storage_path=pic.storage_path and a.player_visible<>desired;
  update public.campaign_image_links l set player_visible=desired from public.campaign_images i
  where l.image_id=i.id and l.campaign_id=i.campaign_id and l.campaign_id=p_campaign and l.object_type='place'
   and l.object_id=pic.location_id and i.storage_bucket=pic.storage_bucket and i.storage_path=pic.storage_path and l.player_visible<>desired;
 else
  if not pic.player_visible then raise exception 'Dela bilden innan den presenteras.';end if;
  if meeting is null then raise exception 'Starta ett spelmöte för att presentera bilden.';end if;
  delivery:=p_action;
 end if;

 if meeting is not null then perform private.emit_arcane_reveal(p_campaign,meeting,p_source,p_picture,delivery,p_command);end if;
 return jsonb_build_object('mode',delivery,'session',meeting);
end $$;

