-- Defeat badges are an opt-in projection of the effective combat ledger.
-- This migration does not activate a campaign or publish honor artwork.
create table public.chronicle_bane_rules (
  rule_key text primary key,
  badge_name text not null,
  race_key text unique not null,
  bronze integer not null check (bronze > 0),
  silver integer not null,
  gold integer not null,
  check (bronze < silver and silver < gold)
);
insert into public.chronicle_bane_rules values
 ('skelettbane','Skelettbane','skelett',1,10,25),
 ('orcherbane','Orcherbane','orch',1,10,25);
-- The Orcherbane numbers are defaults for the draft, not an enabled rule in any campaign.
alter table public.chronicle_bane_rules enable row level security;
revoke all on public.chronicle_bane_rules from public, anon, authenticated;
grant select on public.chronicle_bane_rules to authenticated;
create policy chronicle_bane_rules_read on public.chronicle_bane_rules for select to authenticated using (true);

create table public.chronicle_bane_bindings (
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  rule_key text not null references public.chronicle_bane_rules(rule_key),
  honor_id uuid not null references public.honor_definitions(id),
  enabled boolean not null default false,
  primary key (campaign_id,rule_key),
  unique (campaign_id,honor_id)
);
alter table public.chronicle_bane_bindings enable row level security;
revoke all on public.chronicle_bane_bindings from public, anon, authenticated;
grant select,insert,update,delete on public.chronicle_bane_bindings to authenticated;
create policy chronicle_bane_bindings_admin on public.chronicle_bane_bindings to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create unique index chronicle_bane_single_grant on public.honor_grants (honor_id,character_id)
 where source_event_id like 'chronicle.bane:%';

create function private.chronicle_bane_level(p_count bigint, p_bronze integer, p_silver integer, p_gold integer)
returns smallint language sql immutable set search_path = pg_catalog, public
as $$ select (case when p_count>=p_gold then 3 when p_count>=p_silver then 2 when p_count>=p_bronze then 1 else 0 end)::smallint $$;
revoke all on function private.chronicle_bane_level(bigint,integer,integer,integer) from public, anon, authenticated;
grant execute on function private.chronicle_bane_level(bigint,integer,integer,integer) to authenticated;

create function public.chronicle_bane_progress(p_character_id uuid,p_campaign_id uuid)
returns table (rule_key text, badge_name text, defeated bigint, earned_level smallint)
language sql stable security invoker set search_path = pg_catalog, public
as $$
 select r.rule_key,r.badge_name,d.total,private.chronicle_bane_level(d.total,r.bronze,r.silver,r.gold)
 from public.chronicle_bane_rules r
 cross join lateral (
  select count(distinct (e.combat_id,e.target_combatant_id)) as total
  from public.chronicle_effective_events e
  where e.campaign_id=p_campaign_id and e.event_type='combat.defeat'
   and e.actor_source_type='character' and e.actor_source_id=p_character_id
   and e.combat_id is not null and e.target_combatant_id is not null
   and lower(btrim(e.target_race))=r.race_key
 ) d
 where ((select private.is_admin()) or private.is_campaign_gm(p_campaign_id))
   and exists (select 1 from public.characters c where c.id=p_character_id and c.campaign_id=p_campaign_id)
 order by r.rule_key
$$;
revoke all on function public.chronicle_bane_progress(uuid,uuid) from public, anon, authenticated;
grant execute on function public.chronicle_bane_progress(uuid,uuid) to authenticated;

-- Called only from the internal ledger trigger. Journal rolls cannot award a badge.
create function private.chronicle_refresh_bane_grant(p_campaign_id uuid,p_character_id uuid,p_race_key text)
returns void language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  binding record;
  automatic_grant public.honor_grants%rowtype;
  total bigint;
  level smallint;
  tier text;
  writer uuid := auth.uid();
  undone constant text := 'Chronicle: segern räknas inte längre';
begin
  if writer is null or p_character_id is null then return; end if;
  select r.*,b.honor_id into binding
  from public.chronicle_bane_bindings b
  join public.chronicle_bane_rules r using(rule_key)
  join public.honor_definitions d on d.id=b.honor_id
  left join public.honor_relief_variants v on v.id=d.published_variant_id and v.honor_id=d.id and v.status='published'
  join public.arcane_system_assets a on a.asset_key=coalesce(v.image_asset_id,d.image_asset_id)
  where b.campaign_id=p_campaign_id and b.enabled and r.race_key=p_race_key
    and d.category='badge' and d.status='active' and d.grant_mode in ('automatic','both')
    and (d.campaign_id is null or d.campaign_id=b.campaign_id)
    and a.asset_path is not null;
  if not found then return; end if;
  if not exists(select 1 from public.characters c
                where c.id=p_character_id and c.campaign_id=p_campaign_id and not c.is_npc) then return; end if;

  perform pg_advisory_xact_lock(hashtextextended('chronicle-bane:'||binding.honor_id||':'||p_character_id,0));
  select count(distinct (e.combat_id,e.target_combatant_id)) into total
  from public.chronicle_effective_events e
  where e.campaign_id=p_campaign_id and e.event_type='combat.defeat'
    and e.actor_source_type='character' and e.actor_source_id=p_character_id
    and lower(btrim(e.target_race))=binding.race_key
    and e.combat_id is not null and e.target_combatant_id is not null;
  level := private.chronicle_bane_level(total,binding.bronze,binding.silver,binding.gold);
  tier := case level when 1 then 'bronze' when 2 then 'silver' when 3 then 'gold' end;
  select g.* into automatic_grant from public.honor_grants g
  where g.honor_id=binding.honor_id and g.character_id=p_character_id
    and g.source_event_id='chronicle.bane:'||binding.rule_key;
  if found then
    -- A manual revocation is never undone by the automatic evaluator.
    if automatic_grant.revoked_at is not null and automatic_grant.revocation_reason is distinct from undone then return; end if;
    if automatic_grant.revoked_at is not null and exists(
      select 1 from public.honor_grants g where g.honor_id=binding.honor_id
       and g.character_id=p_character_id and g.revoked_at is null and g.id<>automatic_grant.id
    ) then return; end if;

    if level=0 then
      update public.honor_grants set revoked_at=clock_timestamp(),revoked_by=writer,revocation_reason=undone
       where id=automatic_grant.id and revoked_at is null;
    elsif automatic_grant.revoked_at is not null or automatic_grant.earned_gold_stars is distinct from level
       or automatic_grant.award_tier is distinct from tier then
      update public.honor_grants set earned_gold_stars=level,award_tier=tier,revoked_at=null,revoked_by=null,revocation_reason=null
       where id=automatic_grant.id;
    end if;
  elsif level>0 and not exists(
   select 1 from public.honor_grants g where g.honor_id=binding.honor_id and g.character_id=p_character_id and g.revoked_at is null) then
    insert into public.honor_grants(honor_id,character_id,granted_by,reason,source_event_id,earned_gold_stars,award_tier)
    values (binding.honor_id,p_character_id,writer,'Bekräftade segrar i Chronicle',
     'chronicle.bane:'||binding.rule_key,level,tier);
  end if;
end $$;
revoke all on function private.chronicle_refresh_bane_grant(uuid,uuid,text) from public, anon, authenticated;

create function private.chronicle_capture_bane_badge()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
declare old_result record;
begin
  if new.event_type='combat.defeat' and new.actor_source_type='character' then
    perform private.chronicle_refresh_bane_grant(new.campaign_id,new.actor_source_id,lower(btrim(new.target_race)));
  elsif new.event_type='combat.event_correction' then
    for old_result in
      select distinct d.actor_source_id,lower(btrim(d.target_race)) as race
      from public.chronicle_events d where d.source_event_id=new.corrects_event_id
        and d.event_type='combat.defeat' and d.actor_source_type='character' and d.campaign_id=new.campaign_id
      order by d.actor_source_id, race
    loop
      perform private.chronicle_refresh_bane_grant(new.campaign_id,old_result.actor_source_id,old_result.race);
    end loop;
  end if;
  return new;
end $$;
revoke all on function private.chronicle_capture_bane_badge() from public, anon, authenticated;
create trigger chronicle_capture_bane_badge after insert on public.chronicle_events
 for each row when (new.event_type in ('combat.defeat','combat.event_correction'))
 execute function private.chronicle_capture_bane_badge();

-- Expose the tier only for awards and the new managed badges.
create or replace function private.arcane_trophy_grant_levels()
returns table (honor_id uuid, character_id uuid, granted_at timestamptz,
               earned_gold_stars smallint, award_tier text, grant_id uuid)
language sql stable security definer set search_path = '' as $$
  select g.honor_id, g.character_id, g.granted_at, g.earned_gold_stars,
         case when d.category = 'award' or (d.category='badge' and g.source_event_id like 'chronicle.bane:%') then g.award_tier end, g.id
  from public.honor_grants g
  join public.honor_definitions d on d.id = g.honor_id
  join public.characters c on c.id = g.character_id
  where g.revoked_at is null and d.status = 'active' and d.visibility = 'public'
    and d.category in ('award','badge','medal')
    and (d.campaign_id is null or d.campaign_id = c.campaign_id)
    and exists (select 1 from public.campaign_members m
                where m.campaign_id = c.campaign_id and m.user_id = auth.uid());
$$;
revoke all on function private.arcane_trophy_grant_levels() from public, anon;
grant execute on function private.arcane_trophy_grant_levels() to authenticated;

