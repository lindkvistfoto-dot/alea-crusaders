-- A player character occupies one real combat per campaign, across both
-- combat entry points. Existing fights are read, never rewritten/backfilled.
create table private.campaign_combat_character_slots (
  campaign_id uuid not null,
  character_id uuid not null,
  combat_id uuid not null references public.combat_instances(id) on delete cascade,
  primary key (campaign_id,character_id)
);
create index campaign_combat_character_slots_combat_idx on private.campaign_combat_character_slots(combat_id);
alter table private.campaign_combat_character_slots enable row level security;
revoke all on private.campaign_combat_character_slots from public,anon,authenticated;

create function private.reserve_campaign_combat_character(p_campaign uuid,p_character uuid,p_combat uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  -- Historic rows without a slot still occupy their open fight, including paused.
  if exists(select from public.combatants c join public.combat_instances i on i.id=c.combat_id
    where c.source_type='character' and c.source_id=p_character and c.status<>'removed'
      and i.campaign_id=p_campaign and i.id<>p_combat and i.status in ('setup','active','paused')) then
    raise exception 'Rollpersonen är redan med i en öppen strid i kampanjen.' using errcode='23505';
  end if;
  -- The unique key also arbitrates concurrent inserts where neither history
  -- query can see the other's uncommitted combatant yet.
  insert into private.campaign_combat_character_slots as slot(campaign_id,character_id,combat_id)
    values(p_campaign,p_character,p_combat)
    on conflict(campaign_id,character_id) do update set combat_id=excluded.combat_id
      where slot.combat_id=excluded.combat_id;
  if not found then
    raise exception 'Rollpersonen är redan med i en öppen strid i kampanjen.' using errcode='23505';
  end if;
end $$;

create function private.sync_campaign_combat_character_slot() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  fight public.combat_instances;
begin
  if tg_op='UPDATE' then
    if (new.combat_id,new.campaign_id) is distinct from (old.combat_id,old.campaign_id) then
      raise exception 'En kombattant måste stanna i sin strid och kampanj.';
    end if;
    if (new.source_id,new.source_type,new.status='removed') is not distinct from
       (old.source_id,old.source_type,old.status='removed') then return null; end if;
  end if;
  -- Serialize against the same combat's state change. A participant added to a
  -- completed combat does not occupy a slot unless the combat is reopened.
  select * into fight from public.combat_instances where id=
    case when tg_op='DELETE' then old.combat_id else new.combat_id end for share;
  if not found then return null; end if; -- parent deletion already cascades
  if tg_op<>'INSERT' and old.source_type='character' and old.source_id is not null then
    delete from private.campaign_combat_character_slots s
      where s.combat_id=fight.id and s.campaign_id=fight.campaign_id and s.character_id=old.source_id
      and not exists(select from public.combatants c where c.combat_id=fight.id
        and c.source_type='character' and c.source_id=old.source_id and c.status<>'removed');
  end if;
  if tg_op<>'DELETE' and new.source_type='character' and new.status<>'removed'
    and fight.status in ('setup','active','paused') and exists(
      select from public.characters ch where ch.id=new.source_id and ch.campaign_id=fight.campaign_id and not ch.is_npc) then
    perform private.reserve_campaign_combat_character(fight.campaign_id,new.source_id,fight.id);
  end if;
  return null;
end $$;

create function private.sync_campaign_combat_slots_on_status() returns trigger
language plpgsql security definer set search_path='' as $$
declare hero uuid;
begin
  if new.campaign_id is distinct from old.campaign_id then
    raise exception 'En strid måste stanna i sin kampanj.';
  end if;
  if new.status=old.status then return null; end if;
  if new.status='completed' then
    delete from private.campaign_combat_character_slots where combat_id=new.id;
  elsif old.status='completed' or new.status='active' then
    -- Reopening or resuming must check historical participants too, not just
    -- actors that have been added since deployment. Pausing never frees a slot.
    for hero in
      select distinct c.source_id from public.combatants c
      join public.characters ch on ch.id=c.source_id and ch.campaign_id=new.campaign_id and not ch.is_npc
      where c.combat_id=new.id and c.source_type='character' and c.status<>'removed' order by c.source_id
    loop
      perform private.reserve_campaign_combat_character(new.campaign_id,hero,new.id);
    end loop;
  end if;
  return null;
end $$;

create trigger campaign_combat_character_slot after insert or delete or
  update of combat_id,campaign_id,source_id,source_type,status on public.combatants
  for each row execute function private.sync_campaign_combat_character_slot();
create trigger campaign_combat_slots_on_status after update of campaign_id,status on public.combat_instances
  for each row execute function private.sync_campaign_combat_slots_on_status();

revoke all on function private.reserve_campaign_combat_character(uuid,uuid,uuid),
  private.sync_campaign_combat_character_slot(),private.sync_campaign_combat_slots_on_status()
  from public,anon,authenticated;
