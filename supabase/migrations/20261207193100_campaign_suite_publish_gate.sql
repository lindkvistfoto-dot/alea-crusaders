-- Place after tested campaign presentation/create/archive/data-scope migrations.
-- Changes only the administrative marker. Does not stop, pause, or write combat.
create or replace function public.set_campaign_admin_archived(p_campaign_id uuid, p_archived boolean)
returns uuid language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or private.is_admin() is not true then
    raise exception 'Endast systemadministratörer kan arkivera och återställa kampanjer.' using errcode='42501';
  end if;
  if p_archived is null then raise exception 'Välj arkiveringsåtgärd.' using errcode='22023'; end if;
  perform 1 from public.campaigns where id=p_campaign_id for update;
  if not found then raise exception 'Kampanjen finns inte.' using errcode='22023'; end if;
  if p_archived then
    if exists (select 1 from public.game_sessions where campaign_id=p_campaign_id and status in ('active','paused')) or
       exists (select 1 from public.combat_instances where campaign_id=p_campaign_id and status in ('active','paused')) then
      raise exception 'Avsluta kampanjens pågående eller pausade spelmöte eller strid före arkivering.' using errcode='55000';
    end if;
    insert into public.campaign_admin_archive(campaign_id) values(p_campaign_id) on conflict do nothing;
  else
    delete from public.campaign_admin_archive where campaign_id=p_campaign_id;
  end if;
  return p_campaign_id;
end $$;
revoke all on function public.set_campaign_admin_archived(uuid,boolean) from public,anon;
grant execute on function public.set_campaign_admin_archived(uuid,boolean) to authenticated;

-- Harmless schema capability (no user rows, credentials, history table or writes).
-- A missing RPC or version 0 leaves the entire legacy UI untouched.
create function public.read_campaign_suite_version()
returns integer language sql stable security invoker set search_path='' as $$
  select case when auth.uid() is not null
    and pg_catalog.to_regclass('public.campaign_presentation') is not null
    and pg_catalog.to_regclass('public.campaign_admin_archive') is not null
    and pg_catalog.to_regprocedure('public.create_campaign_from_admin(uuid,text)') is not null
    and pg_catalog.to_regprocedure('public.set_campaign_admin_archived(uuid,boolean)') is not null
    and pg_catalog.to_regprocedure('public.save_campaign_presentation(uuid,text,uuid,uuid,uuid)') is not null
    and pg_catalog.to_regprocedure('public.campaign_linked_medal(uuid)') is not null
    and (select count(*)=7 from pg_catalog.pg_constraint where contype='f' and conrelid in (
      pg_catalog.to_regclass('public.campaign_combat_scenes'),
      pg_catalog.to_regclass('public.campaign_npcs'),pg_catalog.to_regclass('public.campaign_monsters'),
      pg_catalog.to_regclass('public.campaign_location_npc_links'),pg_catalog.to_regclass('public.campaign_location_monster_links')
    ) and conname in (
      'campaign_combat_scenes_source_event_campaign_fkey',
      'campaign_npcs_current_location_campaign_fkey','campaign_monsters_current_location_campaign_fkey',
      'campaign_location_npc_links_location_campaign_fkey','campaign_location_npc_links_npc_campaign_fkey',
      'campaign_location_monster_links_location_campaign_fkey','campaign_location_monster_links_monster_campaign_fkey'
    ))
  then 1 else 0 end
$$;
revoke all on function public.read_campaign_suite_version() from public,anon;
grant execute on function public.read_campaign_suite_version() to authenticated;
