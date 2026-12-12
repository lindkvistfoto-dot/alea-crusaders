-- ARCANE HONOURS: draft Bane catalog for all current rule races.
-- No activation, retroactive credit, image publication, or modification of existing honors.
create temp table chronicle_bane_seed (
 race_key text primary key, badge_name text not null, race_plural text not null
) on commit drop;

insert into chronicle_bane_seed values
 ('manniska','Människobane','människor'),
 ('anka','Ankbane','ankor'),
 ('halvlangdsman','Halvlängdsmannabane','halvlängdsmän'),
 ('kattman','Kattmannabane','kattmän'),
 ('vargman','Vargmannabane','vargmän'),
 ('svanman','Svanmannabane','svanmän'),
 ('kentaur','Kentaurbane','kentaurer'),
 ('minotaur','Minotaurbane','minotaurer'),
 ('reptilman','Reptilmannabane','reptilmän'),
 ('karkion','Karkionbane','karkioner'),
 ('skogsalv','Skogsalvsbane','skogsalver'),
 ('graalv','Gråalvsbane','gråalver'),
 ('silveralv','Silveralvsbane','silveralver'),
 ('grottalv','Grottalvsbane','grottalver'),
 ('dvarg','Dvärgabane','dvärgar'),
 ('cyklop','Cyklopbane','cykloper'),
 ('jatte','Jättebane','jättar'),
 ('rese','Resebane','resar'),
 ('svartalf','Svartalfsbane','svartalfer'),
 ('svartnisse','Svartnissebane','svartnissar');

insert into public.chronicle_bane_rules(rule_key,badge_name,race_key,bronze,silver,gold)
select s.race_key||'bane',s.badge_name,s.race_key,1,10,25
from chronicle_bane_seed s join public.rule_races r on r.id=s.race_key
on conflict (race_key) do nothing;

-- Derive the catalog draft owner only from the verified existing DEV pilots.
-- If neither pilot exists in this environment, seed no honor definitions here.
with owner_source as (
 select d.created_by from private.chronicle_bane_badge_defaults p
 join public.honor_definitions d on d.id=p.honor_id
 where p.rule_key in ('skelettbane','orcherbane') and d.campaign_id is null
 order by p.rule_key limit 1
), candidates as (
 select md5('alea:arcane-honours:bane:'||s.race_key)::uuid id,s.*,o.created_by
 from chronicle_bane_seed s join public.chronicle_bane_rules r on r.race_key=s.race_key
 cross join owner_source o
 where not exists (select 1 from public.honor_definitions d
  where d.campaign_id is null and d.category='badge' and lower(d.name)=lower(s.badge_name))
), created as (
 insert into public.honor_definitions(id,name,type,description,requirement_text,category,status,grant_mode,created_by,tier_criteria)
 select id,badge_name,'achievement','Stridsbadge för bekräftade segrar mot fientliga '||race_plural||'.',
  'Besegra 1, 10 eller 25 fientliga '||race_plural||'.','badge','draft','manual',created_by,
  jsonb_build_object('bronze','Besegra 1 fientlig motståndare av rätt ras',
                     'silver','Besegra 10 fientliga '||race_plural,
                     'gold','Besegra 25 fientliga '||race_plural)
 from candidates on conflict (id) do nothing
 returning id
)
insert into private.chronicle_bane_badge_defaults(rule_key,honor_id)
select r.rule_key,c.id from candidates c join created i using(id)
join public.chronicle_bane_rules r on r.race_key=c.race_key
on conflict do nothing;

with target as (
 select d.id honor_id,d.created_by,s.race_key
 from chronicle_bane_seed s join public.chronicle_bane_rules r on r.race_key=s.race_key
 join private.chronicle_bane_badge_defaults p using(rule_key)
 join public.honor_definitions d on d.id=p.honor_id
 where d.id=md5('alea:arcane-honours:bane:'||s.race_key)::uuid
 and d.status='draft' and d.preview_variant_id is null
), added as (
 insert into public.honor_relief_variants(id,honor_id,name,material,status,allow_overhang,created_by)
 select md5('alea:arcane-honours:bane:art:'||race_key)::uuid,honor_id,'ARCANE Grundmotiv','other','draft',false,created_by
 from target on conflict (id) do nothing returning id,honor_id
)
update public.honor_definitions d set preview_variant_id=added.id
from added where d.id=added.honor_id and d.preview_variant_id is null;

-- Save eligibility on the original defeat, never from a later team or race edit.
-- Raw target_race remains untouched for Chronicle statistics.
create function private.chronicle_snapshot_bane_defeat()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
 actor_side text;
 target_side text;
 race_id text;
begin
 select a.side,t.side into actor_side,target_side
 from public.combatants a join public.combatants t
   on t.combat_id=a.combat_id and t.campaign_id=a.campaign_id
 where a.id=new.actor_combatant_id and t.id=new.target_combatant_id
   and a.combat_id=new.combat_id and a.campaign_id=new.campaign_id;

 if new.actor_source_type='character' and actor_side='heroes' and target_side='enemies' then
   select r.id into race_id from public.rule_races r
   where lower(btrim(new.target_race)) in (lower(r.id),lower(r.name))
   order by (lower(r.id)=lower(btrim(new.target_race))) desc,r.id
   limit 1;
 end if;

 new.payload := (coalesce(new.payload,'{}'::jsonb) - 'bane_race_key')
                || jsonb_build_object('bane_race_key',race_id);
 return new;
end $$;
revoke all on function private.chronicle_snapshot_bane_defeat() from public, anon, authenticated;
create trigger chronicle_snapshot_bane_defeat before insert on public.chronicle_events
 for each row when (new.event_type='combat.defeat')
 execute function private.chronicle_snapshot_bane_defeat();

-- Legacy facts without a typed side snapshot are not eligible. No guessing
-- from the current enemy team or from the combatant's display name.
create or replace function public.chronicle_bane_progress(p_character_id uuid,p_campaign_id uuid)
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
   and (e.payload->>'bane_race_key')=r.race_key
 ) d
 where ((select private.is_admin()) or private.is_campaign_gm(p_campaign_id))
   and exists (select 1 from public.characters c where c.id=p_character_id and c.campaign_id=p_campaign_id)
 order by r.rule_key
$$;

create or replace function private.chronicle_refresh_bane_grant(p_campaign_id uuid,p_character_id uuid,p_race_key text)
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
    and (e.payload->>'bane_race_key')=binding.race_key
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

create or replace function private.chronicle_capture_bane_badge()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
declare old_result record;
begin
  if new.event_type='combat.defeat' and new.actor_source_type='character' then
    perform private.chronicle_refresh_bane_grant(new.campaign_id,new.actor_source_id,(new.payload->>'bane_race_key'));
  elsif new.event_type='combat.event_correction' then
    for old_result in
      select distinct d.actor_source_id,(d.payload->>'bane_race_key') as race
      from public.chronicle_events d where d.source_event_id=new.corrects_event_id
        and d.event_type='combat.defeat' and d.actor_source_type='character' and d.campaign_id=new.campaign_id
      order by d.actor_source_id, race
    loop
      perform private.chronicle_refresh_bane_grant(new.campaign_id,old_result.actor_source_id,old_result.race);
    end loop;
  end if;
  return new;
end $$;
