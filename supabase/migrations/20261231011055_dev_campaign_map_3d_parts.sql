-- DEV. Private, standalone 3D scenes belong to one campaign map.
-- Compressed data only. No public asset path or client publication permission.
create table public.campaign_map_3d_parts (
  campaign_id uuid not null,
  map_id uuid not null,
  version int not null check (version > 0),
  part smallint not null check (part between 0 and 63),
  payload bytea not null check (octet_length(payload) between 1 and 786432),
  primary key (campaign_id, map_id, version, part),
  foreign key (map_id,campaign_id) references public.campaign_maps(id,campaign_id) on delete cascade
);
alter table public.campaign_map_3d_parts enable row level security;
revoke all on public.campaign_map_3d_parts from public, anon, authenticated;
grant select on public.campaign_map_3d_parts to authenticated;
create policy map_3d_managers on public.campaign_map_3d_parts for select to authenticated
  using ((select private.is_admin()) or private.is_campaign_gm(campaign_id));

-- Keep one request bounded. As with location clips, PostgREST serves bytea
-- directly to the client and the caller's row policies stay in force.
create function public.read_campaign_map_3d(p_campaign uuid,p_map uuid,p_version int,p_block int)
returns bytea language sql stable security invoker set search_path='' as $$
  select string_agg(p.payload,''::bytea order by p.part)
  from public.campaign_map_3d_parts p
  where p.campaign_id=p_campaign and p.map_id=p_map and p.version=p_version
    and p_block between 0 and 15 and (p.part / 4) = p_block
$$;
revoke all on function public.read_campaign_map_3d(uuid,uuid,int,int) from public, anon, authenticated;
grant execute on function public.read_campaign_map_3d(uuid,uuid,int,int) to authenticated;
