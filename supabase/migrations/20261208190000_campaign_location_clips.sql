-- Short, private MP4 clips. Room lists request metadata only. Both binary fields
-- are fetched separately, behind the same campaign and exploration checks.
create table public.campaign_location_clips (
 id uuid primary key default gen_random_uuid(),
 campaign_id uuid not null,
 location_id uuid not null,
 title text not null check (length(btrim(title)) between 1 and 160),
 player_visible boolean not null default false,
 poster bytea not null check (octet_length(poster) between 1 and 524288),
 video bytea not null check (octet_length(video) between 1 and 20971520),
 foreign key (location_id,campaign_id) references public.campaign_locations(id,campaign_id) on delete cascade
);
create index campaign_location_clips_room on public.campaign_location_clips(campaign_id,location_id);
alter table public.campaign_location_clips enable row level security;
revoke all on public.campaign_location_clips from public,anon,authenticated;
grant select,update(player_visible) on public.campaign_location_clips to authenticated;

create policy location_clips_read on public.campaign_location_clips for select to authenticated
 using (private.is_admin() or private.is_campaign_gm(campaign_id)
   or (player_visible and private.adventure_location_shared(location_id,campaign_id)));
create policy location_clips_share on public.campaign_location_clips for update to authenticated
 using (private.is_admin() or private.is_campaign_gm(campaign_id))
 with check ((private.is_admin() or private.is_campaign_gm(campaign_id))
   and (not player_visible or exists (
     select 1 from public.campaign_map_areas a
     join public.campaign_maps m on m.id=a.map_id and m.campaign_id=a.campaign_id and m.player_visible
     join public.campaign_location_state s on s.campaign_id=a.campaign_id and s.location_id=a.location_id and s.status='explored'
     where a.campaign_id=campaign_location_clips.campaign_id and a.location_id=campaign_location_clips.location_id
   )));

create function public.read_location_clip(p_campaign uuid,p_clip uuid,p_poster boolean)
returns bytea language sql stable security invoker set search_path='' as $$
 select case when p_poster then c.poster else c.video end
 from public.campaign_location_clips c where c.campaign_id=p_campaign and c.id=p_clip
$$;
revoke all on function public.read_location_clip(uuid,uuid,boolean) from public,anon;
grant execute on function public.read_location_clip(uuid,uuid,boolean) to authenticated;

-- Keep the existing opaque reveal references, live session checks and image behavior.
CREATE OR REPLACE FUNCTION private.gallery_picture(p_campaign uuid, p_source text, p_picture uuid)
 RETURNS TABLE(id uuid, source text, location_id uuid, title text, storage_bucket text, storage_path text, player_visible boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select a.id,'legacy'::text,a.location_id,a.title,'campaign-location-assets'::text,a.storage_path,a.player_visible
 from public.campaign_location_assets a where p_source='legacy' and a.campaign_id=p_campaign and (p_picture is null or a.id=p_picture) and a.asset_type='image'
 union all
 select l.id,'library'::text,l.object_id,i.title,i.storage_bucket,i.storage_path,l.player_visible
 from public.campaign_image_links l join public.campaign_images i on i.id=l.image_id and i.campaign_id=l.campaign_id
 where p_source='library' and l.campaign_id=p_campaign and (p_picture is null or l.id=p_picture) and l.object_type='place'
 union all
 select c.id,'clip'::text,c.location_id,c.title,null::text,null::text,c.player_visible
 from public.campaign_location_clips c where p_source='clip' and c.campaign_id=p_campaign and (p_picture is null or c.id=p_picture)
$function$;

CREATE OR REPLACE FUNCTION public.read_arcane_reveal(p_session uuid, p_command uuid, p_ref text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select to_jsonb(p) from public.game_sessions s
 cross join (values ('legacy'),('library'),('clip')) as kinds(source)
 cross join lateral private.gallery_picture(s.campaign_id,kinds.source,null) p
 where s.id=p_session and s.status='active' and private.gather_session_allowed(s.id)
 and p.player_visible and private.adventure_location_shared(p.location_id,s.campaign_id)
 and encode(sha256(convert_to(p_command::text||p.source||p.id::text,'UTF8')),'hex')=p_ref
 limit 1
$function$;

CREATE OR REPLACE FUNCTION public.command_arcane_reveal(p_campaign uuid, p_source text, p_picture uuid, p_action text, p_command uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare pic record; meeting uuid; delivery text:='refresh'; desired boolean;
begin
 if auth.uid() is null or not (private.is_campaign_gm(p_campaign) or private.is_admin()) then
  raise exception 'Endast SL får dela eller presentera platsmaterial.' using errcode='42501';
 end if;
 if p_picture is null or p_command is null or p_action is null or p_action not in ('share','share_only','revoke','frame','full') then raise exception 'Ogiltig åtgärd.';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_campaign::text,0));
 select * into pic from private.gallery_picture(p_campaign,p_source,p_picture);
 if not found then raise exception 'Materialet kunde inte hittas.';end if;
 if p_action<>'revoke' and not exists (
  select 1 from public.campaign_map_areas a join public.campaign_maps m on m.id=a.map_id and m.campaign_id=a.campaign_id and m.player_visible
  join public.campaign_location_state s on s.campaign_id=a.campaign_id and s.location_id=a.location_id and s.status='explored'
  where a.campaign_id=p_campaign and a.location_id=pic.location_id
 ) then raise exception 'Visa platsen som utforskad på en delad karta innan materialet visas för spelarna.';end if;
 select id into meeting from public.game_sessions where campaign_id=p_campaign and status='active' ;
 if p_action in ('share','share_only','revoke') then
  desired:=p_action in ('share','share_only');
  if p_action='share' and not pic.player_visible then delivery:='full';end if;
  if p_source='clip' then
   update public.campaign_location_clips set player_visible=desired
   where campaign_id=p_campaign and id=p_picture;
   if not found then raise exception 'Filmen kunde inte uppdateras.'; end if;
  else
   -- A converted legacy picture can have two references for the same room/file.
   update public.campaign_location_assets a set player_visible=desired
   where pic.storage_bucket='campaign-location-assets' and a.campaign_id=p_campaign and a.location_id=pic.location_id
     and a.asset_type='image' and a.storage_path=pic.storage_path and a.player_visible<>desired;
   update public.campaign_image_links l set player_visible=desired from public.campaign_images i
   where l.image_id=i.id and l.campaign_id=i.campaign_id and l.campaign_id=p_campaign and l.object_type='place'
    and l.object_id=pic.location_id and i.storage_bucket=pic.storage_bucket and i.storage_path=pic.storage_path and l.player_visible<>desired;
  end if;
 else
  if not pic.player_visible then raise exception 'Dela materialet innan det presenteras.';end if;
  if meeting is null then raise exception 'Starta ett spelmöte för att presentera materialet.';end if;
  delivery:=p_action;
 end if;

 if meeting is not null then perform private.emit_arcane_reveal(p_campaign,meeting,p_source,p_picture,delivery,p_command);end if;
 return jsonb_build_object('mode',delivery,'session',meeting);
end $function$;

notify pgrst, 'reload schema';
