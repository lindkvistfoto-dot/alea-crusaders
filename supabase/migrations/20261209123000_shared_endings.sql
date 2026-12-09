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
  if private.is_replaced_kandra_combat(new.id) then
    delete from private.group_endings where combat_id=new.id;
  else
    update private.group_endings e set reason=i.settings->>'finish_reason'
      from public.combat_instances i where i.id=new.id and e.combat_id=i.id
      and i.settings->>'finish_reason' in ('enemies_defeated','party_fled','interrupted');
  end if;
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
    where e.session_id=new.id and e.campaign_id=new.campaign_id and e.combat_id is not null
      and not private.is_replaced_kandra_combat(e.combat_id);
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
    and (e.combat_id is null or not private.is_replaced_kandra_combat(e.combat_id))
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
notify pgrst,'reload schema';
