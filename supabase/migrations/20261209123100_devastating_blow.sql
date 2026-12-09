-- No binding is seeded. Only a reviewed database change can select a campaign and definition.
create table private.devastating_blow_rules (
  campaign_id uuid primary key references public.campaigns on delete cascade,
  honor_id uuid not null references public.honor_definitions on delete restrict
);
alter table private.devastating_blow_rules enable row level security;
revoke all on private.devastating_blow_rules from public,anon,authenticated,service_role;

-- NULL on every existing grant. Keep both legacy uniqueness rules for all ordinary rows,
-- including manual awards that happen to refer to the same Chronicle fact.
alter table public.honor_grants add column devastating_blow_combat_id uuid;
create unique index honor_one_devastating_blow_per_fighter on public.honor_grants
  (devastating_blow_combat_id,character_id) where devastating_blow_combat_id is not null;
create unique index honor_one_active_ordinary_grant on public.honor_grants(honor_id,character_id)
  where devastating_blow_combat_id is null and revoked_at is null and not (
    honor_id='a3d613fb-6061-4bf9-ac99-00268e757df8'::uuid
    and coalesce(source_event_id,'') like 'chronicle.award:mitt-i-plymen:session:%');
drop index public.honor_one_active_grant_except_plymen_sessions;
create unique index honor_ordinary_event_idempotency on public.honor_grants(honor_id,character_id,source_event_id)
  where devastating_blow_combat_id is null and source_event_id is not null;
drop index public.honor_event_idempotency;
create policy devastating_blow_server_insert on public.honor_grants as restrictive for insert to authenticated
  with check (devastating_blow_combat_id is null);
create policy devastating_blow_server_update on public.honor_grants as restrictive for update to authenticated
  using (devastating_blow_combat_id is null) with check (devastating_blow_combat_id is null);
create policy devastating_blow_server_delete on public.honor_grants as restrictive for delete to authenticated
  using (devastating_blow_combat_id is null);

-- Read-only calculation. #1229 freezes the public action IDs and both visible combatants
-- before the battle closes. Late revisions can remove an eligible fact but cannot add
-- a new action or promote an unseen target into that published set.
create function private.devastating_blow_winners(ending private.group_endings)
returns table (recipient uuid,fact_id bigint,tier text)
language sql stable set search_path='' as $$
  select distinct on (e.actor_source_id) e.actor_source_id,e.id,
    case when damage.gross >= '20'::jsonb then 'gold'
         when damage.gross >= '15'::jsonb then 'silver' else 'bronze' end
  from public.chronicle_effective_events e
  cross join lateral (select e.payload #> '{result,damage,gross_damage}' as gross) damage
  where e.id=any(ending.facts) and e.campaign_id=ending.campaign_id
    and e.session_id=ending.session_id and e.combat_id=ending.combat_id
    and e.event_type='combat.attack_resolved' and e.actor_source_type='character'
    and e.source_action_id is not null and e.actor_combatant_id<>e.target_combatant_id
    and e.payload #>> '{result,outcome}' in ('success','special','perfect')
    and e.payload #> '{result,success}'='true'::jsonb
    and e.payload #> '{result,hit_resolved}'='true'::jsonb
    and e.payload #> '{result,awaiting_parry}' is distinct from 'true'::jsonb
    and e.payload #>> '{result,parry_decision}' is distinct from 'parried'
    and e.payload #> '{result,damage,spell_damage}' is distinct from 'true'::jsonb
    and jsonb_typeof(damage.gross)='number' and damage.gross >= '10'::jsonb
    and jsonb_typeof(e.payload #> '{result,damage,net_damage}')='number'
    and e.payload #> '{result,damage,net_damage}' >= '0'::jsonb
  order by e.actor_source_id,damage.gross desc,e.id
$$;

-- The existing finish trigger writes the reason after recovery and discards replaced
-- encounters. This hook sees its final decision in the same transaction, before any reader.
create function private.award_devastating_blow() returns trigger
language plpgsql security definer set search_path='' as $$
declare definition uuid; winner record; granted uuid; item jsonb; items jsonb:='[]';
begin
  if auth.uid() is null or not coalesce(private.is_campaign_gm(new.campaign_id) or private.is_admin(),false)
    then return null; end if;
  select d.id into definition from private.devastating_blow_rules r
    join public.honor_definitions d on d.id=r.honor_id
    where r.campaign_id=new.campaign_id and (d.campaign_id is null or d.campaign_id=r.campaign_id)
      and d.status='active' and d.category='award' and d.visibility='public' and d.grant_mode in ('automatic','both')
    for share of r,d;
  if not found then return null; end if;
  for winner in select w.* from private.devastating_blow_winners(new) w
    join public.characters ch on ch.id=w.recipient and ch.campaign_id=new.campaign_id
      and not ch.is_npc and (ch.owner_id=any(new.audience) or exists(
        select from public.campaign_members m where m.campaign_id=new.campaign_id
          and m.user_id=ch.owner_id and m.role='gm'))
    where exists(select from public.game_session_participants p where p.character_id=ch.id
      and p.session_id=new.session_id and p.campaign_id=new.campaign_id and p.participant_kind='player' and p.left_at is null)
  loop
    insert into public.honor_grants(honor_id,character_id,granted_by,award_tier,reason,source_event_id,devastating_blow_combat_id)
      values(definition,winner.recipient,auth.uid(),winner.tier,'Avgjord vapenträff före rustning.',
        'chronicle.event:'||winner.fact_id,new.combat_id)
      on conflict (devastating_blow_combat_id,character_id) where devastating_blow_combat_id is not null
      do nothing returning id into granted;
    if found then
      select value into strict item from jsonb_array_elements(private.ending_awards(
        new.campaign_id,new.session_id,new.combat_id,array[winner.recipient],array[winner.fact_id]))
        where value->>'id'=granted::text;
      items:=items||jsonb_build_array(item);
    end if;
  end loop;
  if items<>'[]'::jsonb then
    update private.group_endings set awards=awards||items where sequence=new.sequence;
    -- Also cover callers that finish the battle and meeting inside a single transaction.
    update private.group_endings set awards=awards||items where session_id=new.session_id and combat_id is null;
  end if;
  return null;
end $$;
create trigger award_devastating_blow after update of reason on private.group_endings for each row
  when (new.combat_id is not null and old.reason is null and new.reason is not null)
  execute function private.award_devastating_blow();

create function private.correct_devastating_blow() returns trigger
language plpgsql security definer set search_path='' as $$
declare ending private.group_endings%rowtype; owned public.honor_grants%rowtype; winner record;
begin
  -- A committed Chronicle correction is authoritative regardless of who resolved the action.
  if not exists(select from private.devastating_blow_rules where campaign_id=new.campaign_id)
    and not exists(select from public.honor_grants where devastating_blow_combat_id=new.combat_id)
    then return null; end if;
  -- Serialize simultaneous corrections and a close. NO KEY UPDATE is compatible with
  -- the Chronicle insert's FK key-share lock, including when two facts are retracted.
  perform 1 from public.combat_instances where id=new.combat_id and campaign_id=new.campaign_id for no key update;
  select * into owned from public.honor_grants where devastating_blow_combat_id=new.combat_id
    and source_event_id='chronicle.event:'||new.corrects_event_id and revoked_at is null for update;
  if not found then return null; end if;
  perform 1 from public.game_sessions where id=new.session_id for share;
  select * into ending from private.group_endings where combat_id=new.combat_id and
    campaign_id=new.campaign_id and session_id=new.session_id;
  if not found then return null; end if;
  select * into winner from private.devastating_blow_winners(ending) where recipient=owned.character_id;
  if not found then
    update public.honor_grants set revoked_at=clock_timestamp(),revoked_by=coalesce(auth.uid(),owned.granted_by),
      revocation_reason='Den avgörande träffen har korrigerats.' where id=owned.id;
  else
    update public.honor_grants set award_tier=winner.tier,source_event_id='chronicle.event:'||winner.fact_id
      where id=owned.id;
    update private.group_endings s set awards=(
      select jsonb_agg(case when item->>'id'=owned.id::text then item||jsonb_build_object(
        'tier',winner.tier,'source','chronicle.event:'||winner.fact_id) else item end order by ord)
      from jsonb_array_elements(s.awards) with ordinality a(item,ord))
      where s.session_id=ending.session_id and (s.combat_id=ending.combat_id or s.combat_id is null)
        and s.awards @> jsonb_build_array(jsonb_build_object('id',owned.id));
  end if;
  return null;
end $$;
create constraint trigger correct_devastating_blow after insert on public.chronicle_events
  deferrable initially deferred for each row when (new.event_type='combat.event_correction' and new.combat_id is not null)
  execute function private.correct_devastating_blow();
revoke all on function private.devastating_blow_winners(private.group_endings),
  private.award_devastating_blow(),private.correct_devastating_blow() from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
