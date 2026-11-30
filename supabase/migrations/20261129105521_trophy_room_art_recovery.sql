-- Include adventure medals in the same member-scoped display projections as the side walls.
create or replace function private.arcane_trophy_public_definitions_rows()
returns table (
  id uuid,
  name text,
  description text,
  category text,
  status text,
  visibility text,
  campaign_id uuid,
  image_asset_id text,
  badge_frame_assets jsonb,
  published_variant_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, d.name, d.description, d.category, d.status, d.visibility,
         d.campaign_id, d.image_asset_id, d.badge_frame_assets,
         d.published_variant_id
  from public.honor_definitions d
  where d.category in ('award', 'badge', 'medal')
    and d.status = 'active'
    and d.visibility = 'public'
    and (
      d.campaign_id is null
      or exists (
        select 1 from public.campaign_members m
        where m.campaign_id = d.campaign_id
          and m.user_id = auth.uid()
      )
    );
$$;

create or replace function private.arcane_trophy_public_grants_rows()
returns table (
  honor_id uuid,
  character_id uuid,
  granted_at timestamptz,
  earned_gold_stars smallint
)
language sql
stable
security definer
set search_path = ''
as $$
  select g.honor_id, g.character_id, g.granted_at, g.earned_gold_stars
  from public.honor_grants g
  join public.honor_definitions d on d.id = g.honor_id
  join public.characters c on c.id = g.character_id
  where g.revoked_at is null
    and d.category in ('award', 'badge', 'medal')
    and d.status = 'active'
    and d.visibility = 'public'
    and (d.campaign_id is null or d.campaign_id = c.campaign_id)
    and exists (
      select 1 from public.campaign_members m
      where m.campaign_id = c.campaign_id
        and m.user_id = auth.uid()
    );
$$;

-- Look up only the private display object that matches a current, public,
-- granted honor. Players cannot read HERMES job records or original objects.
create or replace function private.can_read_granted_honor_image(display_path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.hermes_alea_jobs j
    join public.honor_definitions d on
      (j.target_kind = 'definition' and j.target_id = d.id
       and d.image_asset_id = 'hermes-alea:' || j.id::text)
      or (j.target_kind = 'relief' and d.category = 'badge'
          and j.target_id = d.published_variant_id and exists (
            select 1 from public.honor_relief_variants v
            where v.id = j.target_id and v.honor_id = d.id and v.status = 'published'
              and v.image_asset_id = 'hermes-alea:' || j.id::text))
    join public.honor_grants g on g.honor_id = d.id and g.revoked_at is null
    join public.characters c on c.id = g.character_id
    join public.campaign_members m on m.campaign_id = c.campaign_id and m.user_id = auth.uid()
    where j.output_path = display_path and j.state = 'activated'
      and j.output_delete_reserved_at is null and j.output_deleted_at is null
      and d.status = 'active' and d.visibility = 'public'
      and d.category in ('award', 'badge', 'medal')
      and (d.campaign_id is null or d.campaign_id = c.campaign_id)
  );
$$;
revoke all on function private.can_read_granted_honor_image(text) from public, anon;
grant execute on function private.can_read_granted_honor_image(text) to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage'
      and tablename = 'objects' and policyname = 'read_granted_honor_display') then
    create policy read_granted_honor_display on storage.objects for select to authenticated
      using (bucket_id = 'hermes-alea-display' and private.can_read_granted_honor_image(name));
  end if;
end;
$$;

-- Witnessed legacy selections only. Keep other previews, later edits and all
-- grant rows intact. A published image must exist in this environment.
do $$
declare
  item record;
  frame_key constant text := 'arcane-badge-frame-bronze-mechanism';
begin
  for item in
    select d.id as honor_id, v.id as variant_id
    from (values
      ('808245c1-bfa6-4b74-9311-7207eef6a10e'::uuid,'446dbc5d-147e-4b40-9917-fde7791a72e5'::uuid,'c7b951f98b1b54f2'),
      ('1e818591-c71a-4a2b-bbec-2714ace86c6a','454de9cb-ec82-414f-bec8-f49dc40bcf3a','1cac751d76ed32cf'),
      ('78ea391e-fa3d-4f22-b6a2-c04705dc99d7','eae54960-036a-4d59-a786-cb729c9e95c3','c01f84b4c0bbc612')
    ) as known(honor_id,variant_id,image_suffix)
    join public.honor_definitions d on d.id = known.honor_id
    join public.honor_relief_variants v on v.honor_id = d.id and v.id = known.variant_id
    join public.arcane_system_assets art on art.asset_key = v.image_asset_id
    join public.arcane_system_assets frame on frame.asset_key = frame_key
    where d.category = 'badge' and d.status = 'active' and d.visibility = 'public'
      and d.published_variant_id is null and d.image_asset_id is null
      and d.preview_variant_id = v.id and v.status in ('draft','published')
      and v.image_asset_id = 'arcane-honor-relief-' || v.id::text || '-' || known.image_suffix
      and exists (select 1 from public.honor_grants g where g.honor_id = d.id and g.revoked_at is null)
      and exists (select 1 from storage.objects o where o.bucket_id = 'alea-hermes-public' and o.name = art.asset_path)
      and exists (select 1 from storage.objects o where o.bucket_id = 'alea-hermes-public' and o.name = frame.asset_path)
    for update of d, v
  loop
    update public.honor_relief_variants set status = 'published' where id = item.variant_id;
    update public.honor_definitions
       set published_variant_id = item.variant_id,
           badge_frame_assets = jsonb_build_object(item.variant_id::text,frame_key) || coalesce(badge_frame_assets,'{}'::jsonb)
     where id = item.honor_id;
  end loop;
end;
$$;
