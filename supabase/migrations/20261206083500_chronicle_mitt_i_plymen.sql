-- Mitt i plymen: one effective bronze/silver/gold award per character and
-- game meeting. The existing DEV draft UUID is a fail-closed binding: this
-- migration does not create, rename, publish or enable any definition.
--
-- Preserve the existing one-active-grant constraint for all other awards
-- and for manual grants. The existing honor_event_idempotency index enforces
-- one automatic record for each meeting (including revoked records).
create unique index honor_one_active_grant_except_plymen_sessions
  on public.honor_grants (honor_id, character_id)
  where revoked_at is null and not (
    honor_id = 'a3d613fb-6061-4bf9-ac99-00268e757df8'::uuid
    and coalesce(source_event_id, '') like 'chronicle.award:mitt-i-plymen:session:%'
  );
drop index public.honor_one_active_grant;

-- The existing GM/manual INSERT policy must not let clients mint records
-- in the engine's namespace. The definer below writes as the table owner.
create policy honor_grants_reserve_chronicle_plymen_source
  on public.honor_grants as restrictive for insert to authenticated
  with check (not (
    honor_id = 'a3d613fb-6061-4bf9-ac99-00268e757df8'::uuid
    and coalesce(source_event_id, '') like 'chronicle.award:mitt-i-plymen:session:%'
  ));

create function private.chronicle_is_confirmed_head_hit(p_payload jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select coalesce(
    p_payload #> '{result,success}' = 'true'::jsonb
    and p_payload #> '{result,hit_resolved}' = 'true'::jsonb
    and p_payload #> '{result,awaiting_parry}' is distinct from 'true'::jsonb
    and p_payload #>> '{result,parry_decision}' is distinct from 'parried'
    and p_payload #>> '{result,hit_location,key}' = 'head'
    -- A hit can land while armor absorbs all its damage.
    and jsonb_typeof(p_payload #> '{result,damage,net_damage}') = 'number'
    and p_payload #> '{result,damage,net_damage}' >= '0'::jsonb,
    false
  )
$$;
revoke all on function private.chronicle_is_confirmed_head_hit(jsonb) from public, anon, authenticated;

create function private.chronicle_reconcile_mitt_i_plymen(p_campaign uuid,p_session uuid,p_character uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  definition constant uuid := 'a3d613fb-6061-4bf9-ac99-00268e757df8';
  retracted constant text := 'Chronicle: huvudträffar räcker inte längre för Mitt i plymen';
  writer uuid := auth.uid();
  grant_source text := 'chronicle.award:mitt-i-plymen:session:' || p_session;
  tally bigint;
  tier text;
  automatic_grant public.honor_grants%rowtype;
begin
  if writer is null or p_session is null or p_character is null then return; end if;
  if not coalesce(private.is_admin() or private.is_campaign_gm(p_campaign),false) then return; end if;
  if not exists (
    select 1 from public.honor_definitions d
    join public.arcane_system_assets a on a.asset_key = d.image_asset_id
    where d.id = definition and d.category = 'award' and d.status = 'active'
      and d.grant_mode in ('automatic','both') and (d.campaign_id is null or d.campaign_id = p_campaign)
      and nullif(a.asset_path,'') is not null
  ) or not exists (
    select 1 from public.game_sessions s where s.id = p_session and s.campaign_id = p_campaign
  ) or not exists (
    select 1 from public.characters c where c.id = p_character and c.campaign_id = p_campaign and not c.is_npc
  ) then return; end if;

  -- Serialize automatic reconciliations within a meeting. With READ COMMITTED,
  -- the following statement sees the facts committed by an earlier reconciler.
  perform pg_advisory_xact_lock(hashtextextended('chronicle-mitt-i-plymen:' || p_session,0));
  select count(distinct (e.source_action_id, e.target_combatant_id)) into tally
  from public.chronicle_effective_events e
  where e.campaign_id = p_campaign and e.session_id = p_session and e.event_type = 'combat.attack_resolved'
    and e.actor_source_type = 'character' and e.actor_source_id = p_character
    and e.combat_id is not null and e.source_action_id is not null
    and e.target_combatant_id is not null and e.actor_combatant_id <> e.target_combatant_id
    and private.chronicle_is_confirmed_head_hit(e.payload);

  tier := case when tally >= 5 then 'gold' when tally = 4 then 'silver' when tally = 3 then 'bronze' end;
  select g.* into automatic_grant from public.honor_grants g
  where g.honor_id = definition and g.character_id = p_character and g.source_event_id = grant_source
  for update;
  if found then
    -- Do not reopen an explicit administrator/SL revocation.
    if automatic_grant.revoked_at is not null and automatic_grant.revocation_reason is distinct from retracted then return; end if;
    if tier is null then
      update public.honor_grants set revoked_at = clock_timestamp(), revoked_by = writer, revocation_reason = retracted
        where id = automatic_grant.id and revoked_at is null;
    elsif automatic_grant.revoked_at is not null or automatic_grant.award_tier is distinct from tier then
      update public.honor_grants set award_tier = tier, revoked_at = null, revoked_by = null, revocation_reason = null
        where id = automatic_grant.id;
    end if;
  elsif tier is not null then
    insert into public.honor_grants (honor_id,character_id,granted_by,reason,source_event_id,award_tier)
    values (definition,p_character,writer,'Bekräftade huvudträffar under samma spelmöte',grant_source,tier);
  end if;
end
$$;
revoke all on function private.chronicle_reconcile_mitt_i_plymen(uuid,uuid,uuid) from public, anon, authenticated;

create function private.chronicle_capture_mitt_i_plymen()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  fact public.chronicle_events%rowtype;
begin
  if new.event_type = 'combat.event_correction' then
    select e.* into fact from public.chronicle_events e
       where e.id = new.corrects_event_id and e.event_type = 'combat.attack_resolved'
         and e.campaign_id = new.campaign_id and e.session_id = new.session_id;
    if not found then return new; end if;
  else
    fact := new;
  end if;
  if fact.actor_source_type = 'character' and fact.combat_id is not null
     and fact.source_action_id is not null and fact.target_combatant_id is not null
     and fact.actor_combatant_id <> fact.target_combatant_id
     and private.chronicle_is_confirmed_head_hit(fact.payload) then
    perform private.chronicle_reconcile_mitt_i_plymen(fact.campaign_id,fact.session_id,fact.actor_source_id);
  end if;
  return new;
end
$$;
revoke all on function private.chronicle_capture_mitt_i_plymen() from public, anon, authenticated;

-- Chronicle revisions retract the old fact and write a replacement in the same
-- transaction. Reconcile from the final ledger, never from that transient gap.
create constraint trigger chronicle_capture_mitt_i_plymen
  after insert on public.chronicle_events deferrable initially deferred for each row
  when (new.event_type in ('combat.attack_resolved','combat.event_correction'))
  execute function private.chronicle_capture_mitt_i_plymen();

comment on function private.chronicle_reconcile_mitt_i_plymen(uuid,uuid,uuid) is
 'Mitt i plymen: threshold 3/4/5 effective head hits in one game meeting. No backfill on deployment. Successful registered weapon attack, not a miss, stopped parry, pending hit or unrecorded attempt. No allegiance filter.';
