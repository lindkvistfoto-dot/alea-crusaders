-- An administrative filing marker only. No campaign, game state, membership
-- or content is modified by archiving or restoring.
create table public.campaign_admin_archive (
  campaign_id uuid primary key references public.campaigns(id) on delete cascade,
  archived_at timestamptz not null default now()
);
alter table public.campaign_admin_archive enable row level security;
revoke all on public.campaign_admin_archive from public, anon, authenticated;
grant select on public.campaign_admin_archive to authenticated;
create policy campaign_admin_archive_read on public.campaign_admin_archive
  for select to authenticated using (
    (select private.is_admin()) or private.is_campaign_gm(campaign_id)
  );

create function public.set_campaign_admin_archived(p_campaign_id uuid, p_archived boolean)
returns uuid language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or private.is_admin() is not true then
    raise exception 'Endast systemadministratörer kan arkivera och återställa kampanjer.' using errcode='42501';
  end if;
  if p_archived is null then raise exception 'Välj arkiveringsåtgärd.' using errcode='22023'; end if;
  perform 1 from public.campaigns where id=p_campaign_id for update;
  if not found then raise exception 'Kampanjen finns inte.' using errcode='22023'; end if;
  if p_archived then
    if exists (select 1 from public.game_sessions where campaign_id=p_campaign_id and status in ('active','paused')) then
      raise exception 'Avsluta kampanjens pågående eller pausade spelmöte före arkivering.' using errcode='55000';
    end if;
    insert into public.campaign_admin_archive(campaign_id) values(p_campaign_id) on conflict do nothing;
  else
    delete from public.campaign_admin_archive where campaign_id=p_campaign_id;
  end if;
  return p_campaign_id;
end $$;
revoke all on function public.set_campaign_admin_archived(uuid,boolean) from public, anon, authenticated;
grant execute on function public.set_campaign_admin_archived(uuid,boolean) to authenticated;
