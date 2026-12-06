-- Campaign presentation links only; deliberately no new medal or grant.
create table public.campaign_presentation (
  campaign_id uuid primary key references public.campaigns(id) on delete cascade,
  poster_image_id uuid,
  banner_image_id uuid,
  medal_id uuid references public.honor_definitions(id) on delete set null,
  foreign key (poster_image_id, campaign_id) references public.campaign_images(id,campaign_id) on delete set null (poster_image_id),
  foreign key (banner_image_id, campaign_id) references public.campaign_images(id,campaign_id) on delete set null (banner_image_id)
);
alter table public.campaign_presentation enable row level security;
revoke all on public.campaign_presentation from public, anon, authenticated;
grant select,insert,update on public.campaign_presentation to authenticated;

create policy campaign_presentation_member_read on public.campaign_presentation for select to authenticated
  using (private.is_admin() or private.is_campaign_gm(campaign_id) or private.is_campaign_member(campaign_id));
create policy campaign_presentation_manager_insert on public.campaign_presentation for insert to authenticated
  with check (private.is_admin() or private.is_campaign_gm(campaign_id));
create policy campaign_presentation_manager_update on public.campaign_presentation for update to authenticated
  using (private.is_admin() or private.is_campaign_gm(campaign_id))
  with check (private.is_admin() or private.is_campaign_gm(campaign_id));

-- Same active public medal definitions used by Troférummet; no grant required to configure it.
create function private.validate_campaign_presentation_medal()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.medal_id is not null and not exists (
    select 1 from public.honor_definitions d
      where d.id = new.medal_id and d.category = 'medal'
        and d.status = 'active' and d.visibility = 'public'
        and (d.campaign_id is null or d.campaign_id = new.campaign_id)
  ) then
    raise exception 'Välj en aktiv medalj som är synlig för kampanjen.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.validate_campaign_presentation_medal() from public, anon, authenticated;
create trigger validate_campaign_presentation_medal before insert or update on public.campaign_presentation
  for each row execute function private.validate_campaign_presentation_medal();

-- Publish only the two chosen image IDs to members; other image links stay unchanged.
create policy campaign_images_presentation_read on public.campaign_images for select to authenticated
  using (private.is_campaign_member(campaign_id) and exists (
    select 1 from public.campaign_presentation p
    where p.campaign_id = campaign_images.campaign_id and campaign_images.id in (p.poster_image_id,p.banner_image_id)
  ));
create policy campaign_images_presentation_storage_read on storage.objects for select to authenticated
  using (bucket_id = 'campaign-location-assets' and exists (
    select 1 from public.campaign_images i join public.campaign_presentation p on p.campaign_id=i.campaign_id
    where i.storage_bucket=objects.bucket_id and i.storage_path=objects.name
      and split_part(objects.name,'/',1)=i.campaign_id::text
      and i.id in (p.poster_image_id,p.banner_image_id) and private.is_campaign_member(i.campaign_id)
  ));

create function public.save_campaign_presentation(
  p_campaign_id uuid, p_description text, p_poster_image_id uuid, p_banner_image_id uuid, p_medal_id uuid
)
returns uuid language plpgsql security invoker set search_path = '' as $$
begin
  if not coalesce(private.is_admin() or private.is_campaign_gm(p_campaign_id), false) then
    raise exception 'SL-behörighet krävs.' using errcode='42501';
  end if;
  update public.campaigns set description = nullif(btrim(p_description), '') where id = p_campaign_id;
  if not found then raise exception 'Kampanjen hittades inte.' using errcode='P0002'; end if;
  insert into public.campaign_presentation (campaign_id,poster_image_id,banner_image_id,medal_id)
  values (p_campaign_id,p_poster_image_id,p_banner_image_id,p_medal_id)
  on conflict (campaign_id) do update set poster_image_id=excluded.poster_image_id,
    banner_image_id=excluded.banner_image_id,medal_id=excluded.medal_id;
  return p_campaign_id;
end;
$$;
revoke all on function public.save_campaign_presentation(uuid,text,uuid,uuid,uuid) from public, anon;
grant execute on function public.save_campaign_presentation(uuid,text,uuid,uuid,uuid) to authenticated;

-- Only the linked public medal can be fetched through this display projection.
-- A published variant must belong to the same definition; draft art is not used.
create function public.campaign_linked_medal(p_campaign_id uuid)
returns table (id uuid, name text, description text, image_asset_id text)
language sql stable security definer set search_path = '' as $$
  select d.id,d.name,d.description,coalesce(v.image_asset_id,d.image_asset_id)
  from public.campaign_presentation p
  join public.honor_definitions d on d.id=p.medal_id
  left join public.honor_relief_variants v on v.id=d.published_variant_id and v.honor_id=d.id and v.status='published'
  where p.campaign_id=p_campaign_id
    and d.category='medal' and d.status='active' and d.visibility='public'
    and (d.campaign_id is null or d.campaign_id=p_campaign_id)
    and (private.is_admin() or private.is_campaign_gm(p_campaign_id) or private.is_campaign_member(p_campaign_id));
$$;
revoke all on function public.campaign_linked_medal(uuid) from public, anon;
grant execute on function public.campaign_linked_medal(uuid) to authenticated;
