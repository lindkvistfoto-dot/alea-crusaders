-- LIVE promotion from DEV #1229, #1267 and #1284 in a single transaction.
-- Kandra rehearsal replacement checks are specific to DEV. LIVE has no such battles.
-- Preserve prior grants and historic reports. No award rule is activated.
set local lock_timeout = '4s';
do $preflight$
begin
 if exists(select from public.combat_instances where status in ('active','paused'))
    or exists(select from public.game_sessions where status in ('active','paused')) then
    raise exception 'Installera mellan spelmöten och strider.';
 end if;
 if md5((select prosrc from pg_proc where oid='public.haj_move_combatant(uuid,integer,integer,numeric,jsonb)'::regprocedure)) is distinct from '97459fc89c2687c4ca21941693cab184'
 or md5((select prosrc from pg_proc where oid='public.command_adventure_hex(uuid,uuid,integer,text,jsonb)'::regprocedure)) is distinct from '5b8ae9b2027725741e4983ed6073d10e' then
    raise exception 'LIVE movement routines have changed. Recheck the step integration.';
 end if;
end $preflight$;

-- LIVE section: shared_endings
-- Manual awards stay unscoped unless the grantor chooses a specific meeting or fight.
alter table public.honor_grants
  add column ending_session_id uuid,
  add column ending_combat_id uuid;

create function private.validate_ending_grant() returns trigger
language plpgsql security definer set search_path='' as $$
declare campaign uuid;
begin
  if tg_op='UPDATE' then
    if (old.ending_session_id,old.ending_combat_id) is distinct from (new.ending_session_id,new.ending_combat_id)
      or (old.ending_session_id is not null and old.character_id<>new.character_id) then
      raise exception 'Utdelningens avslut och mottagare kan inte bytas.';
    end if;
    return new;
  end if;
  if new.ending_session_id is null and new.ending_combat_id is null then return new; end if;
  select campaign_id into campaign from public.characters where id=new.character_id;
  if not coalesce(private.is_campaign_gm(campaign) or private.is_admin(),false) then
    raise exception 'Endast SL kan knyta utdelningen till ett avslut.';
  end if;
  perform 1 from public.game_sessions where id=new.ending_session_id and campaign_id=campaign and status='active' for share;
  if not found then raise exception 'Det valda spelmötet är inte aktivt.'; end if;
  if new.ending_combat_id is not null then
    perform 1 from public.combat_instances where id=new.ending_combat_id and session_id=new.ending_session_id
      and campaign_id=campaign and status in ('active','paused') for share;
    if not found then raise exception 'Striden hör inte till det aktiva spelmötet.'; end if;
  end if;
  return new;
end $$;
create trigger validate_ending_grant before insert or update of ending_session_id,ending_combat_id,character_id on public.honor_grants
for each row execute function private.validate_ending_grant();

create table private.group_endings (
  sequence bigint generated always as identity primary key,
  campaign_id uuid not null references public.campaigns on delete cascade,
  session_id uuid not null references public.game_sessions on delete cascade,
  combat_id uuid references public.combat_instances on delete cascade,
  published_at timestamptz not null default clock_timestamp(),
  audience uuid[] not null,
  closing_admin uuid default (case when private.is_admin() then auth.uid() end),
  message text,
  reason text,
  rounds integer,
  facts bigint[] not null default '{}',
  highlights jsonb not null default '[]',
  awards jsonb not null default '[]'
);
create unique index group_ending_combat on private.group_endings(combat_id) where combat_id is not null;
create unique index group_ending_meeting on private.group_endings(session_id) where combat_id is null;
create index group_ending_history on private.group_endings(campaign_id,sequence desc);
alter table private.group_endings enable row level security;
revoke all on private.group_endings from public,anon,authenticated,service_role;

create function private.ending_audience(c uuid,s uuid) returns uuid[]
language sql stable set search_path='' as $$
  select array(select distinct ch.owner_id from public.game_session_participants p
    join public.characters ch on ch.id=p.character_id and ch.campaign_id=c and not ch.is_npc
    join public.campaign_members m on m.campaign_id=c and m.user_id=ch.owner_id and m.role='player'
    where p.session_id=s and p.campaign_id=c and p.left_at is null and p.participant_kind='player')
$$;

-- Capture public names/tiers at close. Retain grant identity privately for subsequent retractions.
create function private.ending_awards(c uuid,s uuid,f uuid,recipients uuid[],facts bigint[]) returns jsonb
language sql stable set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'title',d.name,'recipient',ch.name,
    'tier',g.award_tier,'character',ch.id,'definition',d.id,'source',g.source_event_id)), '[]')
  from public.honor_grants g join public.honor_definitions d on d.id=g.honor_id
  join public.characters ch on ch.id=g.character_id and ch.campaign_id=c and not ch.is_npc
  where ch.id=any(recipients) and g.revoked_at is null and d.status='active' and d.visibility='public'
    and (d.campaign_id is null or d.campaign_id=c)
    and ((g.source_event_id is null and g.ending_session_id=s and g.ending_combat_id is not distinct from f)
      or (f is null and d.id='a3d613fb-6061-4bf9-ac99-00268e757df8'
          and g.source_event_id='chronicle.award:mitt-i-plymen:session:'||s)
      or exists(select from unnest(facts) e where g.source_event_id='chronicle.event:'||e))
$$;

create function private.capture_group_combat_ending() returns trigger
language plpgsql security definer set search_path='' as $$
declare visible uuid[]; recipients uuid[]; facts bigint[]; highlights jsonb;
begin
  perform 1 from public.game_sessions where id=old.session_id and campaign_id=old.campaign_id
    and status in ('active','paused') for share;
  if not found then return new; end if;
  -- Evaluate visibility before the combat ceases to be active; never read the GM report.
  select array(select a.id from public.combatants a where a.combat_id=old.id and a.campaign_id=old.campaign_id
    and a.visible_to_players and a.status<>'removed' and coalesce(a.state->>'in_reserve','false')<>'true'
    and (old.settings->>'origin' is distinct from 'adventure'
      or private.adventure_motion_visible(old.id,a.id,'[]'))) into visible;
  select array(select source_id from public.combatants where id=any(visible) and source_type='character') into recipients;
  select array(select e.id from public.chronicle_effective_events e join public.combat_actions a on a.id=e.source_action_id
    and a.combat_id=old.id and a.campaign_id=old.campaign_id and a.player_visible
    where e.session_id=old.session_id and e.campaign_id=old.campaign_id and e.combat_id=old.id
      and e.event_type in ('combat.attack_resolved','combat.parry_resolved')
      and e.actor_combatant_id=any(visible) and e.target_combatant_id=any(visible)) into facts;
  select coalesce(jsonb_agg(to_jsonb(item) order by item.id),'[]') into highlights from (
    select e.id,e.round_number as round,e.event_type as kind,a.name_snapshot as actor,t.name_snapshot as target
    from public.chronicle_effective_events e
    join public.combatants a on a.id=e.actor_combatant_id
    join public.combatants t on t.id=e.target_combatant_id
    where e.id=any(facts) order by e.id desc limit 6
  ) item;
  insert into private.group_endings(campaign_id,session_id,combat_id,audience,rounds,facts,highlights,awards)
    values(old.campaign_id,old.session_id,old.id,private.ending_audience(old.campaign_id,old.session_id),
      greatest(1,old.round_number),facts,highlights,private.ending_awards(old.campaign_id,old.session_id,old.id,recipients,facts))
    on conflict do nothing;
  return new;
end $$;
create trigger capture_group_combat_ending before update of status on public.combat_instances for each row
  when (old.status in ('active','paused') and new.status='completed' and old.session_id is not null)
  execute function private.capture_group_combat_ending();

-- The finish RPC sets its reason after projectile recovery, within the same transaction.
create function private.finalize_group_combat_ending() returns trigger
language plpgsql security definer set search_path='' as $$
begin
    update private.group_endings e set reason=i.settings->>'finish_reason'
      from public.combat_instances i where i.id=new.id and e.combat_id=i.id
      and i.settings->>'finish_reason' in ('enemies_defeated','party_fled','interrupted');
  return null;
end $$;
create constraint trigger finalize_group_combat_ending after update on public.combat_instances
  deferrable initially deferred for each row when(old.status in ('active','paused') and new.status='completed')
  execute function private.finalize_group_combat_ending();

create function private.capture_group_meeting_ending() returns trigger
language plpgsql security definer set search_path='' as $$
declare recipients uuid[]; awards jsonb;
begin
  select array(select character_id from public.game_session_participants where campaign_id=new.campaign_id
    and session_id=new.id and participant_kind='player') into recipients;
  select private.ending_awards(new.campaign_id,new.id,null,recipients,'{}') ||
    coalesce(jsonb_agg(grant_row),'[]') into awards
    from private.group_endings e cross join lateral jsonb_array_elements(e.awards) grant_row
    where e.session_id=new.id and e.campaign_id=new.campaign_id and e.combat_id is not null;
  insert into private.group_endings(campaign_id,session_id,audience,awards)
    values(new.campaign_id,new.id,private.ending_audience(new.campaign_id,new.id),
      awards) on conflict do nothing;
  return null;
end $$;
create trigger capture_group_meeting_ending after update of status on public.game_sessions for each row
  when(old.status<>'closed' and new.status='closed') execute function private.capture_group_meeting_ending();

-- Existing session history is campaign-readable. Keep explicitly shared prose inside the
-- participant projection rather than writing a new message to that broader history field.
create function private.close_group_meeting(p_campaign uuid,p_session uuid,p_message text)
returns void language plpgsql security definer set search_path='' as $$
declare current_status text;
begin
  if auth.uid() is null or not coalesce(private.is_campaign_gm(p_campaign) or private.is_admin(),false) then
    raise exception 'Endast SL kan avsluta spelmötet.' using errcode='42501';
  end if;
  select status into current_status from public.game_sessions where id=p_session and campaign_id=p_campaign for update;
  if not found then raise exception 'Spelmötet saknas.'; end if;
  if current_status='closed' then return; end if;
  update public.game_sessions set status='closed',ended_at=now(),ended_by=auth.uid(),updated_at=now() where id=p_session;
  update private.group_endings set message=nullif(btrim(p_message),'') where session_id=p_session and combat_id is null;
end $$;
create function public.close_group_meeting(p_campaign uuid,p_session uuid,p_message text)
returns void language sql security invoker set search_path='' as $$
  select private.close_group_meeting(p_campaign,p_session,p_message)
$$;

create function private.read_group_endings(p_campaign uuid,p_before bigint,p_limit integer,p_meetings uuid[]) returns setof jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',e.sequence::text,'session',e.session_id,'kind',case when e.combat_id is null then 'meeting' else 'battle' end,
    'closed',e.published_at,'reason',e.reason,'rounds',e.rounds,'message',e.message,
    'highlights',(select coalesce(jsonb_agg(item-'id' order by f.id),'[]')
      from jsonb_array_elements(e.highlights) item join public.chronicle_effective_events f
      on f.id=(item->>'id')::bigint and f.session_id=e.session_id and f.combat_id=e.combat_id and f.campaign_id=e.campaign_id),
    'events',(select jsonb_build_object('attacks',count(*) filter(where f.event_type='combat.attack_resolved'),
      'parries',count(*) filter(where f.event_type='combat.parry_resolved')) from public.chronicle_effective_events f
      where f.id=any(e.facts) and f.campaign_id=e.campaign_id and f.session_id=e.session_id and f.combat_id=e.combat_id),
    'awards',(select coalesce(jsonb_agg(jsonb_build_object('title',v->>'title','tier',v->>'tier','recipient',v->>'recipient')
      order by v->>'recipient',v->>'title',v->>'id'),'[]') from (
        select distinct on (item->>'id') item as v from jsonb_array_elements(e.awards) item
      ) grants join public.honor_grants g on g.id=(v->>'id')::uuid and g.revoked_at is null
        and g.source_event_id is not distinct from (v->>'source') and g.award_tier is not distinct from (v->>'tier')
      join public.honor_definitions d on d.id=g.honor_id and d.id=(v->>'definition')::uuid
        and d.status='active' and d.visibility='public' and (d.campaign_id is null or d.campaign_id=e.campaign_id)
      join public.characters ch on ch.id=g.character_id and ch.id=(v->>'character')::uuid and ch.campaign_id=e.campaign_id
      where g.source_event_id is null or g.source_event_id not like 'chronicle.event:%'
        or exists(select from public.chronicle_effective_events fact where fact.campaign_id=e.campaign_id
           and fact.session_id=e.session_id and g.source_event_id='chronicle.event:'||fact.id)))
  from private.group_endings e where e.campaign_id=p_campaign and (p_meetings is null or (e.combat_id is null and e.session_id=any(p_meetings))) and (p_before is null or e.sequence<p_before)
    and auth.uid() is not null and (private.is_campaign_gm(p_campaign) or (e.closing_admin=auth.uid() and private.is_admin()) or
      (auth.uid()=any(e.audience) and private.is_campaign_member(p_campaign)))
  order by e.sequence desc limit greatest(1,least(coalesce(p_limit,12),30))
$$;
create function public.read_group_endings(p_campaign uuid,p_before bigint default null,p_limit integer default 12,p_meetings uuid[] default null)
returns setof jsonb language sql stable security invoker set search_path='' as $$
  select * from private.read_group_endings(p_campaign,p_before,p_limit,p_meetings)
$$;
revoke all on function private.validate_ending_grant(),private.capture_group_combat_ending(),
  private.finalize_group_combat_ending(),private.capture_group_meeting_ending(),
  private.ending_audience(uuid,uuid),private.ending_awards(uuid,uuid,uuid,uuid[],bigint[]),
  private.close_group_meeting(uuid,uuid,text),public.close_group_meeting(uuid,uuid,text),
  private.read_group_endings(uuid,bigint,integer,uuid[]),public.read_group_endings(uuid,bigint,integer,uuid[])
  from public,anon,authenticated,service_role;
grant execute on function private.close_group_meeting(uuid,uuid,text),public.close_group_meeting(uuid,uuid,text),
  private.read_group_endings(uuid,bigint,integer,uuid[]),public.read_group_endings(uuid,bigint,integer,uuid[]) to authenticated;

-- LIVE section: devastating_blow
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

-- LIVE section: battle_reports
-- A published ending survives the map and combat frame. Only the authenticated
-- reader may dismiss it. The acknowledgement never mutates a grant or battle.
alter table private.group_endings add column report jsonb not null default '{}';
create table private.ending_dismissals(
  ending bigint references private.group_endings(sequence) on delete cascade,
  reader uuid not null references auth.users(id) on delete cascade,
  dismissed_at timestamptz not null default now(), primary key(ending,reader)
);
alter table private.ending_dismissals enable row level security;
revoke all on private.ending_dismissals from public,anon,authenticated,service_role;

-- The legacy GM archive embeds private totals and notes in settings. Readers
-- of a finished report must use the filtered projection even outside adventure mode.
create policy finished_summary_private on public.combat_instances as restrictive for select to authenticated
 using (status<>'completed' or not (settings ? 'end_summary')
   or private.is_campaign_gm(campaign_id) or private.is_admin());

create function private.can_read_ending(e private.group_endings) returns boolean
language sql stable set search_path='' as $$
 select auth.uid() is not null and
   (private.is_campaign_gm(e.campaign_id) or (e.closing_admin=auth.uid() and private.is_admin())
    or (auth.uid()=any(e.audience) and private.is_campaign_member(e.campaign_id)))
$$;

-- Freeze the public roster before exploration replaces the board. Do not copy
-- private scene titles, monster vitals, raw messages, actions or GM notes.
create or replace function private.capture_group_combat_ending() returns trigger
language plpgsql security definer set search_path='' as $$
declare visible uuid[]; recipients uuid[]; facts bigint[]; snapshot jsonb;
begin
  perform 1 from public.game_sessions where id=old.session_id and campaign_id=old.campaign_id
    and status in ('active','paused') for share;
  if not found then return new; end if;
  select array(select a.id from public.combatants a where a.combat_id=old.id and a.campaign_id=old.campaign_id
    and a.visible_to_players and a.status<>'removed' and coalesce(a.state->>'in_reserve','false')<>'true'
    and (old.settings->>'origin' is distinct from 'adventure'
      or private.adventure_motion_visible(old.id,a.id,'[]')
      -- Motion requires an active fight. Closing from pause must use the same
      -- map discovery check without authorizing any motion while paused.
      or (old.status='paused' and exists(
        select from public.campaign_maps m where m.id=old.map_id and m.campaign_id=old.campaign_id and m.player_visible
        and case when old.settings->>'position_scope'='battle' then m.fully_revealed
          else (a.source_instance_key like 'summon:%' and private.adventure_figure_discovered(m.id,m.campaign_id,a.q,a.r))
            or exists(select from public.adventure_map_figures f where f.id::text=a.source_instance_key
              and f.map_id=m.id and f.session_id=old.session_id and f.campaign_id=m.campaign_id and f.player_visible
              and private.adventure_figure_discovered(m.id,m.campaign_id,f.q,f.r))
        end)))) into visible;
  select array(select source_id from public.combatants where id=any(visible) and source_type='character') into recipients;
  select array(select e.id from public.chronicle_effective_events e join public.combat_actions a on a.id=e.source_action_id
    and a.combat_id=old.id and a.campaign_id=old.campaign_id and a.player_visible
    where e.session_id=old.session_id and e.campaign_id=old.campaign_id and e.combat_id=old.id
      and e.event_type in ('combat.attack_resolved','combat.parry_resolved','combat.spell_resolved')
      and e.actor_combatant_id=any(visible)
      and (e.target_combatant_id=any(visible) or (e.target_combatant_id is null and e.event_type='combat.spell_resolved'))
      and not exists(select from public.chronicle_effective_events t where t.source_event_id=e.id
        and t.event_type in ('combat.spell_target','combat.defeat') and (t.target_combatant_id=any(visible)) is not true)
    order by e.id) into facts;
  select jsonb_build_object(
    'title',(select m.name from public.campaign_maps m where m.id=old.map_id and m.campaign_id=old.campaign_id and m.player_visible),
    'participants',count(*),
    'defeated',count(*) filter(where side='enemies' and (status in ('dead','defeated','unconscious') or current_kp<=0)),
    'heroes',coalesce(jsonb_agg(jsonb_build_object('name',name_snapshot,'status',status,
      'kp',current_kp,'max',max_kp) order by name_snapshot,id) filter(where side='heroes'),'[]'),
    'enemyVictory',coalesce(bool_and(status in ('dead','defeated','unconscious') or current_kp<=0)
       filter(where side='heroes'),false) and count(*) filter(where side='enemies' and status='active' and current_kp>0)>0
  ) into snapshot from public.combatants where id=any(visible);
  insert into private.group_endings(campaign_id,session_id,combat_id,audience,rounds,facts,report,awards)
    values(old.campaign_id,old.session_id,old.id,private.ending_audience(old.campaign_id,old.session_id),
      greatest(1,old.round_number),facts,snapshot,private.ending_awards(old.campaign_id,old.session_id,old.id,recipients,facts))
    on conflict do nothing;
  return new;
end $$;

-- Use the same effective facts for counters, highlights and the paged public log.
-- Multi-target spell results replace their parent damage, so each loss counts once.
create function private.report_amount(n jsonb) returns numeric language sql immutable set search_path='' as $$
 select case when jsonb_typeof(n)='number' then greatest(0,n::text::numeric) else 0 end
$$;
create function private.report_events(e private.group_endings)
returns table(seq bigint,action_fact bigint,kind text,damage numeric,healing numeric,entry jsonb)
language sql stable set search_path='' as $$
 with facts as (
   select f.*,coalesce(f.payload->'target_result',f.payload->'result') as result
   from public.chronicle_effective_events f
   where f.campaign_id=e.campaign_id and f.combat_id=e.combat_id and f.session_id=e.session_id
    and (f.id=any(e.facts) or (f.source_event_id=any(e.facts) and f.event_type in ('combat.spell_target','combat.defeat')))
 ), amounts as (
   select f.*,case when event_type='combat.defeat' or (event_type='combat.spell_resolved'
      and exists(select from facts t where t.source_event_id=f.id and t.event_type='combat.spell_target'))
      then null else result->'damage' end as hit
   from facts f
 ), totals as (
   select a.*,case when jsonb_typeof(hit->'kp_before')='number' and jsonb_typeof(hit->'kp_after')='number'
      then greatest(0,private.report_amount(hit->'kp_before')-private.report_amount(hit->'kp_after'))
      else private.report_amount(hit->'net_damage') end as lost,
      case when event_type='combat.spell_resolved' then private.report_amount(result->'healing_restored') else 0 end as restored
   from amounts a
 )
 select id,coalesce(source_event_id,id),event_type,lost,restored,jsonb_build_object('round',round_number,'kind',event_type,
   'actor',actor_name,'target',target_name,'damage',lost,'healing',restored,
   'gross',private.report_amount(hit->'gross_damage'),
   'spell',case when event_type='combat.spell_resolved' then payload->>'spell_name' end)
 from totals order by id
$$;

-- Bane grants are mutable lifetime rows. Keep only the highest threshold actually
-- crossed in this battle, tied to the visible defeating fact and the original grant.
-- Later stars must never rewrite an earlier report. Corrections can remove a step.
create function private.battle_stars(e private.group_endings)
returns table(grant_id uuid,level integer) language sql stable set search_path='' as $$
 with candidates as (
   select g.id,g.character_id,r.race_key,r.bronze,r.silver,r.gold
   from public.chronicle_bane_bindings b join public.chronicle_bane_rules r using(rule_key)
   join public.honor_grants g on g.honor_id=b.honor_id and g.source_event_id='chronicle.bane:'||r.rule_key
   where b.campaign_id=e.campaign_id and g.revoked_at is null and exists(
     select from public.chronicle_effective_events f where f.combat_id=e.combat_id and f.source_event_id=any(e.facts)
       and f.event_type='combat.defeat' and f.actor_source_id=g.character_id and lower(btrim(f.target_race))=r.race_key)
 ), firsts as (
   select distinct on (c.id,f.combat_id,f.target_combatant_id) c.*,f.id as fact,f.combat_id,f.source_event_id
   from candidates c join public.chronicle_effective_events f on f.actor_source_id=c.character_id
    and f.actor_source_type='character' and f.campaign_id=e.campaign_id and f.event_type='combat.defeat'
    and lower(btrim(f.target_race))=c.race_key and f.target_combatant_id is not null and f.combat_id is not null
   order by c.id,f.combat_id,f.target_combatant_id,f.id
 ), ranked as (select *,row_number() over(partition by id order by fact) n from firsts)
 select id,max(case n when gold then 3 when silver then 2 when bronze then 1 end)
 from ranked where combat_id=e.combat_id and source_event_id=any(e.facts) and n in (bronze,silver,gold) group by id
$$;
create function private.freeze_battle_stars() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update private.group_endings set report=report||jsonb_build_object('starGrants',
   coalesce((select jsonb_object_agg(s.grant_id,jsonb_build_object('level',s.level,'recipient',ch.name,'title',d.name))
     from private.battle_stars(new) s join public.honor_grants g on g.id=s.grant_id
     join public.characters ch on ch.id=g.character_id join public.honor_definitions d on d.id=g.honor_id),'{}'))
 where sequence=new.sequence;
 return null;
end $$;
create trigger freeze_battle_stars after insert on private.group_endings for each row
 when(new.combat_id is not null) execute function private.freeze_battle_stars();

create function private.report_awards(e private.group_endings) returns jsonb
language sql stable set search_path='' as $$
 with grants as (
   select distinct on (g.id) g.id,g.character_id,g.honor_id,g.award_tier as tier,g.earned_gold_stars as stars,
      item->>'recipient' as recipient,item->>'title' as title,
      case when g.devastating_blow_combat_id is not null then
        jsonb_build_object('gross',f.payload#>'{result,damage,gross_damage}','round',f.round_number) end as merit
   from jsonb_array_elements(e.awards) item join public.honor_grants g on g.id=(item->>'id')::uuid and g.revoked_at is null
     and g.source_event_id is not distinct from (item->>'source') and g.award_tier is not distinct from (item->>'tier')
     and g.character_id=(item->>'character')::uuid and g.honor_id=(item->>'definition')::uuid
   left join public.chronicle_effective_events f on g.source_event_id='chronicle.event:'||f.id
     and f.campaign_id=e.campaign_id and f.session_id=e.session_id
   where g.source_event_id is null or g.source_event_id not like 'chronicle.event:%' or f.id is not null
 ), stars as (
   select distinct on (g.id) g.id,g.character_id,g.honor_id,
     (array['bronze','silver','gold'])[s.level],s.level,original.item->>'recipient',original.item->>'title',null::jsonb
   from private.group_endings b cross join lateral private.battle_stars(b) s
   join public.honor_grants g on g.id=s.grant_id
   cross join lateral (select b.report->'starGrants'->(g.id::text) as item) original
   where b.campaign_id=e.campaign_id and b.session_id=e.session_id and b.combat_id is not null
     and (e.combat_id is null or b.combat_id=e.combat_id) and s.level<=(original.item->>'level')::integer
   order by g.id,s.level desc
 )
 select coalesce(jsonb_agg(jsonb_build_object('title',a.title,'recipient',a.recipient,'tier',a.tier,
    'definition',d.id,'category',d.category,'stars',a.stars,'merit',a.merit)
    order by (d.category='badge') desc,a.title,a.tier,a.recipient,a.id),'[]')
 from (select * from grants union all select * from stars) a
 join public.honor_definitions d on d.id=a.honor_id and d.status='active' and d.visibility='public'
   and (d.campaign_id is null or d.campaign_id=e.campaign_id)
 join public.characters ch on ch.id=a.character_id and ch.campaign_id=e.campaign_id
$$;

create function private.ending_json(e private.group_endings) returns jsonb language sql stable set search_path='' as $$
 with events as materialized (select * from private.report_events(e)),
 ranked as (select *,greatest(damage,healing,private.report_amount(entry->'gross')) as score from events),
 per_action as (select distinct on (action_fact) * from ranked
   order by action_fact,(kind='combat.defeat') desc,score desc,seq),
 selected as (select * from per_action order by (kind='combat.defeat') desc,score desc,seq desc limit 3)
 select jsonb_build_object('id',e.sequence::text,'session',e.session_id,'kind',case when e.combat_id is null then 'meeting' else 'battle' end,
   'closed',e.published_at,'reason',e.reason,'rounds',e.rounds,'message',e.message,
   'report',e.report-'starGrants',
   'highlights',coalesce((select jsonb_agg(entry order by seq) from selected),'[]'),
   'events',(select jsonb_build_object('attacks',count(*) filter(where kind='combat.attack_resolved'),
      'parries',count(*) filter(where kind='combat.parry_resolved'),'spells',count(*) filter(where kind='combat.spell_resolved'),
      'damage',coalesce(sum(damage),0),'healing',coalesce(sum(healing),0)) from events),
   'awards',private.report_awards(e))
$$;
create or replace function private.read_group_endings(p_campaign uuid,p_before bigint,p_limit integer,p_meetings uuid[]) returns setof jsonb
language sql stable security definer set search_path='' as $$
 select private.ending_json(e) from private.group_endings e where e.campaign_id=p_campaign
   and (p_meetings is null or (e.combat_id is null and e.session_id=any(p_meetings)))
   and (p_before is null or e.sequence<p_before) and private.can_read_ending(e)
 order by e.sequence desc limit greatest(1,least(coalesce(p_limit,12),30))
$$;

-- One small request on reconnect or completion. Select the oldest still open
-- regardless of how many newer endings have accumulated. Never use a shared cursor.
create function private.report_action(p_campaign uuid,p_action text,p_id bigint,p_offset integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e private.group_endings; result jsonb;
begin
 if p_action='next' then
   select * into e from private.group_endings x where x.campaign_id=p_campaign
     and not exists(select from private.ending_dismissals d where d.reader=auth.uid() and d.ending=x.sequence)
     and private.can_read_ending(x) order by x.sequence limit 1;
   if not found then return null; end if;
   return private.ending_json(e);
 end if;
 select * into e from private.group_endings x where x.campaign_id=p_campaign and x.sequence=p_id and private.can_read_ending(x);
 if not found then return null; end if;
 if p_action='dismiss' then
   insert into private.ending_dismissals(ending,reader) values(e.sequence,auth.uid()) on conflict do nothing;
   return 'true';
 elsif p_action='read' then return private.ending_json(e);
 elsif p_action='access' then return 'true';
 elsif p_action='log' and e.combat_id is not null then
   select coalesce(jsonb_agg(t.entry order by t.seq),'[]') into result from
     (select * from private.report_events(e) order by seq limit 51 offset greatest(0,p_offset)) t;
   return result;
 elsif p_action='details' and (private.is_campaign_gm(p_campaign) or private.is_admin()) then
   select jsonb_build_object('summary',i.settings->'end_summary','name',i.name,
     'log',(select coalesce(jsonb_agg(t.item order by t.id),'[]') from
       (select l.id,jsonb_build_object('round',l.round_number,'message',l.message) item
       from public.combat_log l where l.combat_id=i.id and l.campaign_id=p_campaign
       order by l.id limit 51 offset greatest(0,p_offset)) t))
   into result from public.combat_instances i where i.id=e.combat_id and i.campaign_id=p_campaign;
   return result;
 end if;
 return null;
end $$;
create function public.battle_report(p_campaign uuid,p_action text,p_id bigint default null,p_offset integer default 0)
returns jsonb language sql security invoker set search_path='' as $$
 select private.report_action(p_campaign,p_action,p_id,p_offset)
$$;
revoke all on function private.can_read_ending(private.group_endings),private.report_amount(jsonb),
 private.report_events(private.group_endings),private.battle_stars(private.group_endings),private.freeze_battle_stars(),
 private.report_awards(private.group_endings),private.ending_json(private.group_endings),
 private.report_action(uuid,text,bigint,integer),public.battle_report(uuid,text,bigint,integer)
 from public,anon,authenticated,service_role;
grant execute on function private.report_action(uuid,text,bigint,integer),public.battle_report(uuid,text,bigint,integer) to authenticated;

-- LIVE section: battle_report_character_cards
-- Compact character cards for shared battle reports. No historical records are rewritten.
create or replace function private.capture_group_combat_ending() returns trigger
language plpgsql security definer set search_path='' as $$
declare visible uuid[]; recipients uuid[]; facts bigint[]; snapshot jsonb;
begin
  perform 1 from public.game_sessions where id=old.session_id and campaign_id=old.campaign_id
    and status in ('active','paused') for share;
  if not found then return new; end if;
  select array(select a.id from public.combatants a where a.combat_id=old.id and a.campaign_id=old.campaign_id
    and a.visible_to_players and a.status<>'removed' and coalesce(a.state->>'in_reserve','false')<>'true'
    and (old.settings->>'origin' is distinct from 'adventure'
      or private.adventure_motion_visible(old.id,a.id,'[]')
      -- Motion requires an active fight. Closing from pause must use the same
      -- map discovery check without authorizing any motion while paused.
      or (old.status='paused' and exists(
        select from public.campaign_maps m where m.id=old.map_id and m.campaign_id=old.campaign_id and m.player_visible
        and case when old.settings->>'position_scope'='battle' then m.fully_revealed
          else (a.source_instance_key like 'summon:%' and private.adventure_figure_discovered(m.id,m.campaign_id,a.q,a.r))
            or exists(select from public.adventure_map_figures f where f.id::text=a.source_instance_key
              and f.map_id=m.id and f.session_id=old.session_id and f.campaign_id=m.campaign_id and f.player_visible
              and private.adventure_figure_discovered(m.id,m.campaign_id,f.q,f.r))
        end)))) into visible;
  select array(select source_id from public.combatants where id=any(visible) and source_type='character') into recipients;
  select array(select e.id from public.chronicle_effective_events e join public.combat_actions a on a.id=e.source_action_id
    and a.combat_id=old.id and a.campaign_id=old.campaign_id and a.player_visible
    where e.session_id=old.session_id and e.campaign_id=old.campaign_id and e.combat_id=old.id
      and e.event_type in ('combat.attack_resolved','combat.parry_resolved','combat.spell_resolved')
      and e.actor_combatant_id=any(visible)
      and (e.target_combatant_id=any(visible) or (e.target_combatant_id is null and e.event_type='combat.spell_resolved'))
      and not exists(select from public.chronicle_effective_events t where t.source_event_id=e.id
        and t.event_type in ('combat.spell_target','combat.defeat') and (t.target_combatant_id=any(visible)) is not true)
    order by e.id) into facts;
  select jsonb_build_object(
    'title',(select m.name from public.campaign_maps m where m.id=old.map_id and m.campaign_id=old.campaign_id and m.player_visible),
    'participants',count(*),
    'defeated',count(*) filter(where side='enemies' and (status in ('dead','defeated','unconscious') or current_kp<=0)),
    'heroes',coalesce(jsonb_agg(jsonb_build_object('name',name_snapshot,'status',status,
      'kp',current_kp,'max',max_kp) order by name_snapshot,id) filter(where side='heroes'),'[]'),
    'characterCards',coalesce((select jsonb_agg(jsonb_build_object('id',ch.id,'name',p.name_snapshot,'status',p.status,
      'kp',p.current_kp,'max',p.max_kp,'hero',case
        when ch.data->>'heroClassProfile' in ('astrid','lyra','evalin') then ch.data->>'heroClassProfile'
        when ch.data->>'id' in ('astrid','lyra','evalin') then ch.data->>'id' end)
        order by p.name_snapshot,p.id)
      from public.combatants p join public.characters ch on p.source_type='character' and p.source_id=ch.id
        and ch.campaign_id=p.campaign_id and not ch.is_npc
      where p.id=any(visible) and p.side='heroes'),'[]'),
    'enemyVictory',coalesce(bool_and(status in ('dead','defeated','unconscious') or current_kp<=0)
       filter(where side='heroes'),false) and count(*) filter(where side='enemies' and status='active' and current_kp>0)>0
  ) into snapshot from public.combatants where id=any(visible);
  insert into private.group_endings(campaign_id,session_id,combat_id,audience,rounds,facts,report,awards)
    values(old.campaign_id,old.session_id,old.id,private.ending_audience(old.campaign_id,old.session_id),
      greatest(1,old.round_number),facts,snapshot,private.ending_awards(old.campaign_id,old.session_id,old.id,recipients,facts))
    on conflict do nothing;
  return new;
end $$;

-- Only ending-admitted facts contribute to public character cards. Never read
-- unrestricted Chronicle results or the SL log through this route.
create or replace function private.report_awards(e private.group_endings) returns jsonb
language sql stable set search_path='' as $$
 with grants as (
   select distinct on (g.id) g.id,g.character_id,g.honor_id,g.award_tier as tier,g.earned_gold_stars as stars,
      item->>'recipient' as recipient,item->>'title' as title,
      case when g.devastating_blow_combat_id is not null then
        jsonb_build_object('gross',f.payload#>'{result,damage,gross_damage}','round',f.round_number) end as merit
   from jsonb_array_elements(e.awards) item join public.honor_grants g on g.id=(item->>'id')::uuid and g.revoked_at is null
     and g.source_event_id is not distinct from (item->>'source') and g.award_tier is not distinct from (item->>'tier')
     and g.character_id=(item->>'character')::uuid and g.honor_id=(item->>'definition')::uuid
   left join public.chronicle_effective_events f on g.source_event_id='chronicle.event:'||f.id
     and f.campaign_id=e.campaign_id and f.session_id=e.session_id
   where g.source_event_id is null or g.source_event_id not like 'chronicle.event:%' or f.id is not null
 ), stars as (
   select distinct on (g.id) g.id,g.character_id,g.honor_id,
     (array['bronze','silver','gold'])[s.level],s.level,original.item->>'recipient',original.item->>'title',null::jsonb
   from private.group_endings b cross join lateral private.battle_stars(b) s
   join public.honor_grants g on g.id=s.grant_id
   cross join lateral (select b.report->'starGrants'->(g.id::text) as item) original
   where b.campaign_id=e.campaign_id and b.session_id=e.session_id and b.combat_id is not null
     and (e.combat_id is null or b.combat_id=e.combat_id) and s.level<=(original.item->>'level')::integer
   order by g.id,s.level desc
 )
 select coalesce(jsonb_agg(jsonb_build_object('character',a.character_id,'title',a.title,'recipient',a.recipient,'tier',a.tier,
    'definition',d.id,'category',d.category,'stars',a.stars,'merit',a.merit)
    order by (d.category='badge') desc,a.title,a.tier,a.recipient,a.id),'[]')
 from (select * from grants union all select * from stars) a
 join public.honor_definitions d on d.id=a.honor_id and d.status='active' and d.visibility='public'
   and (d.campaign_id is null or d.campaign_id=e.campaign_id)
 join public.characters ch on ch.id=a.character_id and ch.campaign_id=e.campaign_id
$$;

create function private.report_character_cards(anchor private.group_endings, scope_index integer)
returns jsonb language sql stable set search_path='' as $$
 with captured as materialized (
   select item, (item->>'id')::uuid as id, ord
   from jsonb_array_elements(coalesce(anchor.report->'characterCards','[]')) with ordinality h(item,ord)
 ), legacy_names as (
   select h.item,h.ord,count(*) over(partition by h.item->>'name') as copies
   from jsonb_array_elements(coalesce(anchor.report->'heroes','[]')) with ordinality h(item,ord)
   where not (anchor.report?'characterCards')
 ), legacy_facts as materialized (
   select f.actor_source_id,f.actor_source_type,f.actor_name,f.target_source_id,f.target_source_type,f.target_name
   from private.report_events(anchor) r join public.chronicle_effective_events f on f.id=r.seq
     and f.campaign_id=anchor.campaign_id and f.combat_id=anchor.combat_id
   where exists(select from legacy_names)
 ), legacy_ids as (
   select h.ord, (array_agg(distinct ch.id))[1] as id from legacy_names h
   join lateral (
     select f.actor_source_id as id from legacy_facts f where f.actor_source_type='character' and f.actor_name=h.item->>'name'
     union
     select f.target_source_id from legacy_facts f where f.target_source_type='character' and f.target_name=h.item->>'name'
   ) ids on h.copies=1
   join public.characters ch on ch.id=ids.id and ch.campaign_id=anchor.campaign_id and not ch.is_npc
   group by h.ord having count(distinct ch.id)=1
 ), heroes as materialized (
   select * from captured
   union all select h.item,i.id,h.ord from legacy_names h left join legacy_ids i using(ord)
 ), endings as materialized (
   select e.* from private.group_endings e
   where e.campaign_id=anchor.campaign_id and e.combat_id is not null
     and case scope_index when 0 then e.sequence=anchor.sequence
       when 1 then e.session_id=anchor.session_id when 2 then true else false end
     and private.can_read_ending(e)
     and (e.sequence=anchor.sequence or exists (
       select from heroes h join public.combatants a on a.source_id=h.id
       where a.source_type='character' and a.campaign_id=e.campaign_id and a.combat_id=e.combat_id))
 ), facts as materialized (
   select e.sequence as battle, t.*, f.actor_source_id as actor, f.target_source_id as target,
     f.actor_source_type, f.target_source_type, f.target_combatant_id, f.payload
   from endings e cross join lateral private.report_events(e) t
   join public.chronicle_effective_events f on f.id=t.seq and f.campaign_id=e.campaign_id and f.combat_id=e.combat_id
   where (f.actor_source_type='character' and f.actor_source_id in (select id from heroes))
      or (f.target_source_type='character' and f.target_source_id in (select id from heroes))
 ), per_battle as (
   select h.id, f.battle,
     sum(f.damage) filter(where f.actor_source_type='character' and f.actor=h.id) as given,
     count(distinct f.target_combatant_id) filter(where f.kind='combat.defeat' and f.actor_source_type='character' and f.actor=h.id) as defeats
   from heroes h join facts f on (f.actor_source_type='character' and f.actor=h.id) or (f.target_source_type='character' and f.target=h.id)
   group by h.id,f.battle
 ), meeting_awards as materialized (
   select item,e.sequence from private.group_endings e
   cross join lateral jsonb_array_elements(private.report_awards(e)) a(item)
   where scope_index=1 and e.campaign_id=anchor.campaign_id and e.session_id=anchor.session_id
     and private.can_read_ending(e) and (e.combat_id is null or not exists (
       select from private.group_endings m where m.session_id=e.session_id and m.campaign_id=e.campaign_id
         and m.combat_id is null and private.can_read_ending(m)))
 ), practice as (
   select f.actor, f.kind,
     case f.kind when 'combat.attack_resolved' then f.payload->>'weapon_key' else f.payload->>'spell_key' end as key,
     case f.kind when 'combat.attack_resolved' then f.payload#>>'{result,weapon_name}' else f.payload->>'spell_name' end as label,
     f.seq
   from facts f where f.actor_source_type='character' and f.kind in ('combat.attack_resolved','combat.spell_resolved')
 ), ranked as (
   select actor,kind,key,(array_agg(label order by seq desc) filter(where nullif(label,'') is not null))[1] as label,count(*) as uses
   from practice where nullif(key,'') is not null and key not in ('unarmed','natural')
   group by actor,kind,key
 ), lists as (
   select actor,kind,jsonb_agg(jsonb_build_object('name',label,'uses',uses) order by uses desc,label,key) as items
   from (select *,row_number() over(partition by actor,kind order by uses desc,label,key) as n from ranked where label is not null) a
   where n<=3 group by actor,kind
 )
 select coalesce(jsonb_agg((h.item-'id')||jsonb_build_object('stats',(
   select jsonb_build_object(
     'evidence',count(*),
     'attacks',count(*) filter(where kind='combat.attack_resolved' and actor_source_type='character' and actor=h.id),
     'hits',count(*) filter(where kind='combat.attack_resolved' and actor_source_type='character' and actor=h.id and jsonb_typeof(payload#>'{result,damage}')='object'),
     'parries',count(*) filter(where kind='combat.parry_resolved' and actor_source_type='character' and actor=h.id),
     'spells',count(*) filter(where kind='combat.spell_resolved' and actor_source_type='character' and actor=h.id),
     'damageGiven',coalesce(sum(damage) filter(where actor_source_type='character' and actor=h.id),0),
     'damageTaken',coalesce(sum(damage) filter(where target_source_type='character' and target=h.id),0),
     'defeats',coalesce((select sum(defeats) from per_battle where id=h.id),0),
     'maxHit',max(damage) filter(where actor_source_type='character' and actor=h.id and kind in ('combat.attack_resolved','combat.spell_resolved','combat.spell_target') and damage>0),
     'maxBattleDamage',(select max(given) from per_battle where id=h.id and given>0),
     'maxBattleDefeats',(select max(defeats) from per_battle where id=h.id and defeats>0),
     'awards',coalesce((select jsonb_agg(a.item-'character' order by a.sequence,a.item->>'title')
       from meeting_awards a where a.item->>'character'=h.id::text),'[]'),
     'weapons',coalesce((select items from lists where actor=h.id and kind='combat.attack_resolved'),'[]'),
     'spellsUsed',coalesce((select items from lists where actor=h.id and kind='combat.spell_resolved'),'[]')
   ) from facts where (actor_source_type='character' and actor=h.id) or (target_source_type='character' and target=h.id)
 )) order by h.ord),'[]') from heroes h
$$;
revoke all on function private.report_character_cards(private.group_endings,integer) from public,anon,authenticated,service_role;

create or replace function private.ending_json(e private.group_endings) returns jsonb language sql stable set search_path='' as $$
 with events as materialized (select * from private.report_events(e)),
 ranked as (
   select t.*,greatest(t.damage,t.healing,private.report_amount(t.entry->'gross')) as score,
     case when t.kind='combat.defeat' then 4 when t.healing>0 then 3
       when t.kind='combat.parry_resolved' and f.payload#>>'{result,outcome}' in ('success','perfect','special') then 3
       when t.damage>0 or t.kind='combat.spell_resolved' then 2 else 1 end as priority,
     case when t.kind='combat.defeat' then 'defeat' when t.healing>0 then 'healing'
       when t.kind in ('combat.spell_resolved','combat.spell_target') then 'spell'
       when t.kind='combat.parry_resolved' then 'parry' else 'attack' end as category
   from events t join public.chronicle_effective_events f on f.id=t.seq
 ),
 per_action as (select distinct on (action_fact) * from ranked
   order by action_fact,priority desc,score desc,seq),
 varied as (select *,row_number() over(partition by category order by priority desc,score desc,seq desc) as category_rank
   from per_action),
 selected as (select * from varied order by (priority>1) desc,category_rank,priority desc,score desc,seq desc limit 3)
 select jsonb_build_object('id',e.sequence::text,'session',e.session_id,'kind',case when e.combat_id is null then 'meeting' else 'battle' end,
   'closed',e.published_at,'reason',e.reason,'rounds',e.rounds,'message',e.message,
   'report',e.report-'starGrants'-'characterCards',
   'highlights',coalesce((select jsonb_agg(entry order by seq) from selected),'[]'),
   'events',(select jsonb_build_object('attacks',count(*) filter(where kind='combat.attack_resolved'),
      'parries',count(*) filter(where kind='combat.parry_resolved'),'spells',count(*) filter(where kind='combat.spell_resolved'),
      'damage',coalesce(sum(damage),0),'healing',coalesce(sum(healing),0)) from events),
   'awards',(select coalesce(jsonb_agg(item-'character' order by ord),'[]')
     from jsonb_array_elements(private.report_awards(e)) with ordinality a(item,ord)))
$$;
create or replace function private.report_action(p_campaign uuid,p_action text,p_id bigint,p_offset integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e private.group_endings; result jsonb;
begin
 if p_action='next' then
   select * into e from private.group_endings x where x.campaign_id=p_campaign
     and not exists(select from private.ending_dismissals d where d.reader=auth.uid() and d.ending=x.sequence)
     and private.can_read_ending(x) order by x.sequence limit 1;
   if not found then return null; end if;
   return private.ending_json(e);
 end if;
 select * into e from private.group_endings x where x.campaign_id=p_campaign and x.sequence=p_id and private.can_read_ending(x);
 if not found then return null; end if;
 if p_action='dismiss' then
   insert into private.ending_dismissals(ending,reader) values(e.sequence,auth.uid()) on conflict do nothing;
   return 'true';
 elsif p_action='read' then return private.ending_json(e);
 elsif p_action='access' then return 'true';
 elsif p_action='character_cards' and e.combat_id is not null and p_offset between 0 and 2 then
   return private.report_character_cards(e,p_offset);
 elsif p_action='log' and e.combat_id is not null then
   select coalesce(jsonb_agg(t.entry order by t.seq),'[]') into result from
     (select * from private.report_events(e) order by seq limit 51 offset greatest(0,p_offset)) t;
   return result;
 elsif p_action='details' and (private.is_campaign_gm(p_campaign) or private.is_admin()) then
   select jsonb_build_object('summary',i.settings->'end_summary','name',i.name,
     'log',(select coalesce(jsonb_agg(t.item order by t.id),'[]') from
       (select l.id,jsonb_build_object('round',l.round_number,'message',l.message) item
       from public.combat_log l where l.combat_id=i.id and l.campaign_id=p_campaign
       order by l.id limit 51 offset greatest(0,p_offset)) t))
   into result from public.combat_instances i where i.id=e.combat_id and i.campaign_id=p_campaign;
   return result;
 end if;
 return null;
end $$;

-- LIVE section: chronicle_walked_steps
-- Record committed walking alongside the other Chronicle facts, without
-- backfilling, publishing positions, or adding a request to the move path.
create index chronicle_walk_combat_turn_idx
 on public.chronicle_events (combat_id, round_number, actor_combatant_id)
 where event_type='play.walked' and combat_id is not null;
create unique index chronicle_walk_request_idx
 on public.chronicle_events (campaign_id, actor_source_id, (payload->>'request'))
 where event_type='play.walked' and combat_id is null and payload ? 'request';

create function private.chronicle_walk(campaign uuid, meeting uuid, battle uuid, board uuid,
  round_no integer, actor uuid, walker uuid, steps integer, request_id text default null)
returns void language sql set search_path='' as $$
 insert into public.chronicle_events(campaign_id,session_id,combat_id,map_id,round_number,phase,
   actor_combatant_id,actor_source_type,actor_source_id,actor_name,event_type,occurred_at,payload)
 select campaign,meeting,battle,board,round_no,case when battle is not null then 'movement' end,
   actor,'character',ch.id,ch.name,'play.walked',clock_timestamp(),
   jsonb_strip_nulls(jsonb_build_object('steps',steps,'request',request_id))
 from public.characters ch
 where ch.id=walker and ch.campaign_id=campaign and not ch.is_npc and steps>0
$$;
revoke all on function private.chronicle_walk(uuid,uuid,uuid,uuid,integer,uuid,uuid,integer,text)
 from public,anon,authenticated,service_role;

-- The existing undo writes this marker only after restoring the previous turn.
-- Do not observe position writes: e.g. knockback, respawn and undo are not walks.
create function private.chronicle_undo_walk() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.actor_id is null or not exists(
   select from public.combat_instances i where i.id=new.combat_id and i.campaign_id=new.campaign_id
     and i.round_number=new.round_number and i.active_actor_id=new.actor_id and i.status='active') then
   return new;
 end if;
 insert into public.chronicle_events(campaign_id,session_id,combat_id,map_id,corrects_event_id,
   event_type,occurred_at,round_number,phase,payload)
 select f.campaign_id,f.session_id,f.combat_id,f.map_id,f.id,'play.walk_correction',
   clock_timestamp(),f.round_number,f.phase,'{"reason":"turn_undo"}'
 from public.chronicle_events f
 where f.event_type='play.walked' and f.combat_id=new.combat_id and f.campaign_id=new.campaign_id
   and f.round_number=new.round_number and f.actor_combatant_id=new.actor_id
 on conflict (corrects_event_id) do nothing;
 return new;
end $$;
revoke all on function private.chronicle_undo_walk() from public,anon,authenticated,service_role;
create trigger chronicle_undo_walk after insert on public.combat_log
 for each row when (new.event_type='turn_undo') execute function private.chronicle_undo_walk();

-- Respect both the report roster and access to each ending. For exploration
-- only count meetings the viewer may see (the current meeting or a published,
-- readable meeting ending). Nothing about a walked route is shown to players.
create function private.report_walked(anchor private.group_endings, scope_index integer, hero uuid)
returns bigint language sql stable set search_path='' as $$
 select sum((f.payload->>'steps')::int)
 from public.chronicle_effective_events f
 where f.campaign_id=anchor.campaign_id and f.actor_source_id=hero
   and f.actor_source_type='character' and f.event_type='play.walked'
   and case scope_index
    when 0 then anchor.combat_id is not null and f.combat_id=anchor.combat_id
    when 1 then f.session_id=anchor.session_id
    when 2 then true else false end
   and case when f.combat_id is not null then exists(
    select from private.group_endings e where e.campaign_id=f.campaign_id and e.combat_id=f.combat_id
      and e.session_id is not distinct from f.session_id and private.can_read_ending(e)
      and (e.sequence=anchor.sequence or e.report->'characterCards' @> jsonb_build_array(jsonb_build_object('id',hero))))
   else f.session_id=anchor.session_id or exists(
    select from private.group_endings e where e.campaign_id=f.campaign_id and e.session_id=f.session_id
      and e.combat_id is null and private.can_read_ending(e))
   end
$$;
revoke all on function private.report_walked(private.group_endings,integer,uuid)
 from public,anon,authenticated,service_role;

-- Patch the installed definitions while preserving canonical movement logic
-- and all intervening terrain changes. Fail closed if a landmark drifted.
do $integration$
declare change record;src text;
begin
 for change in select * from (values
 ('public.haj_move_combatant(uuid,integer,integer,numeric,jsonb)',
  $old$ RETURN jsonb_build_object('id',p_combatant_id,$old$,
  $new$ IF v_actor.source_type='character' AND NOT v_flight THEN
  PERFORM private.chronicle_walk(i.campaign_id,i.session_id,i.id,i.map_id,v_actor.current_round,
    p_combatant_id,v_actor.source_id,v_index)
    FROM public.combat_instances i WHERE i.id=v_actor.combat_id;
 END IF;
 RETURN jsonb_build_object('id',p_combatant_id,$new$),
 ('public.command_adventure_hex(uuid,uuid,integer,text,jsonb)',
  $old$   return jsonb_build_array(jsonb_build_object('id',f.id));$old$,
  $new$   if f.character_id is not null then
     perform private.chronicle_walk(m.campaign_id,p_session,null,p_map,null,null,f.character_id,cost,
       case when p_values->>'request_id' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
         then p_values->>'request_id' end);
   end if;
   return jsonb_build_array(jsonb_build_object('id',f.id));$new$),
 ('private.report_character_cards(private.group_endings,integer)',
  $old$     'evidence',count(*),$old$,
  $new$     'evidence',count(*),
     'steps',private.report_walked(anchor,scope_index,h.id),$new$)
 ) changes(signature,needle,replacement)
 loop
  select pg_get_functiondef(change.signature::regprocedure) into strict src;
  if array_length(string_to_array(src,change.needle),1)<>2 then
   raise exception 'Unexpected movement statistics integration: %',change.signature;
  end if;
  execute replace(src,change.needle,change.replacement);
 end loop;
end $integration$;

notify pgrst,'reload schema';
