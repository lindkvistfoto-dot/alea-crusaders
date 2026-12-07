-- Reintroduce the Chronicle ledger on the current session/combat schema.
-- Only finalized, recorded outcomes become facts; do not infer missing history.
create table public.chronicle_events (
  id bigint generated always as identity primary key,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  session_id uuid,
  combat_id uuid,
  map_id uuid,
  source_action_id uuid,
  source_event_id bigint references public.chronicle_events(id) on delete cascade,
  corrects_event_id bigint unique references public.chronicle_events(id) on delete cascade,
  event_type text not null,
  occurred_at timestamptz not null,
  recorded_at timestamptz not null default clock_timestamp(),
  round_number integer,
  phase text,
  actor_combatant_id uuid,
  actor_source_type text,
  actor_source_id uuid,
  actor_name text,
  target_combatant_id uuid,
  target_source_type text,
  target_source_id uuid,
  target_name text,
  target_race text,
  target_monster_key text,
  target_monster_type text,
  schema_version smallint not null default 1,
  payload jsonb not null
);
create index chronicle_events_action_idx on public.chronicle_events (source_action_id, id desc)
  where source_action_id is not null;
create index chronicle_events_campaign_idx on public.chronicle_events (campaign_id, id desc);
create index chronicle_events_session_idx on public.chronicle_events (session_id, id) where session_id is not null;
create index chronicle_events_combat_idx on public.chronicle_events (combat_id, id) where combat_id is not null;
create index chronicle_events_character_idx on public.chronicle_events (actor_source_id, event_type, id)
  where actor_source_type = 'character';
create index chronicle_events_parent_idx on public.chronicle_events (source_event_id) where source_event_id is not null;
create unique index chronicle_events_defeat_per_action_target_idx
  on public.chronicle_events (source_event_id, target_combatant_id) where event_type = 'combat.defeat';

alter table public.chronicle_events enable row level security;
revoke all on public.chronicle_events from public, anon, authenticated;
grant select on public.chronicle_events to authenticated;
-- The raw snapshots can include unseen targets and GM-only facts. Do not copy
-- combat_actions.player_visible: it is not sufficient for nested spell targets.
create policy chronicle_events_gm_read on public.chronicle_events for select to authenticated
  using ((select private.is_admin()) or (select private.is_campaign_gm(campaign_id)));

create view public.chronicle_effective_events with (security_invoker = true) as
select fact.*
from public.chronicle_events fact
where fact.corrects_event_id is null
  and not exists (
    select 1 from public.chronicle_events correction
    where correction.corrects_event_id = coalesce(fact.source_event_id, fact.id)
  );
revoke all on public.chronicle_effective_events from public, anon, authenticated;
grant select on public.chronicle_effective_events to authenticated;

create function private.chronicle_capture_combat_action() returns trigger
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  previous public.chronicle_events%rowtype;
  battle public.combat_instances%rowtype;
  actor public.combatants%rowtype;
  target public.combatants%rowtype;
  monster public.campaign_monsters%rowtype;
  action_id uuid;
  fact_id bigint;
  kind text;
  fact_time timestamptz;
  target_result jsonb;
  target_results jsonb := '[]'::jsonb;
  target_snapshot jsonb;
  damage jsonb;
begin
  if tg_op = 'DELETE' then
    action_id := old.id;
    -- Administrative removal of a combat or participant is not an undo.
    if not exists (select 1 from public.combat_instances where id = old.combat_id)
       or not exists (select 1 from public.combatants where id = old.combatant_id) then return old; end if;
  else
    action_id := new.id;
    if new.status = 'resolved' and jsonb_typeof(new.result) = 'object'
        and new.result ? 'outcome' then
      kind := case
        when new.action_type = 'attack' and new.result -> 'hit_resolved' = 'true'::jsonb then 'combat.attack_resolved'
        when new.action_type = 'parry' then 'combat.parry_resolved'
        when new.action_type = 'spell'
          and new.result -> 'hit_resolved' is distinct from 'false'::jsonb
          and new.result -> 'awaiting_antimagic' is distinct from 'true'::jsonb then 'combat.spell_resolved'
      end;
    end if;
  end if;

  if tg_op = 'UPDATE' then
    if row(new.status,new.action_type,new.campaign_id,new.combat_id,new.combatant_id,new.target_combatant_id,
           new.round_number,new.phase,new.result)
       is not distinct from
       row(old.status,old.action_type,old.campaign_id,old.combat_id,old.combatant_id,old.target_combatant_id,
           old.round_number,old.phase,old.result) then return new; end if;
  end if;

  if tg_op <> 'INSERT' then
    select f.* into previous from public.chronicle_events f
    where f.source_action_id = action_id and f.source_event_id is null and f.corrects_event_id is null
      and not exists (select 1 from public.chronicle_events c where c.corrects_event_id = f.id)
    order by f.id desc limit 1;
    if found then
      insert into public.chronicle_events
        (campaign_id,session_id,combat_id,map_id,corrects_event_id,event_type,occurred_at,round_number,phase,payload)
      values (previous.campaign_id,previous.session_id,previous.combat_id,previous.map_id,previous.id,
        'combat.event_correction',clock_timestamp(),previous.round_number,previous.phase,
        jsonb_build_object('reason',case when tg_op='DELETE' then 'action_deleted'
                                         when kind is null then 'action_reset' else 'action_revised' end))
      on conflict (corrects_event_id) do nothing;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if kind is null then return new; end if;

  select * into battle from public.combat_instances where id=new.combat_id and campaign_id=new.campaign_id;
  if not found then return new; end if;
  select * into actor from public.combatants where id=new.combatant_id and combat_id=battle.id and campaign_id=battle.campaign_id;
  if not found then return new; end if;
  fact_time := coalesce(new.updated_at,clock_timestamp());

  -- Hydrate the target and race at the time of the fact. Also cover secondary
  -- targets for multi-target spells; never match a monster by its display name.
  select * into target from public.combatants where id=new.target_combatant_id
     and combat_id=battle.id and campaign_id=battle.campaign_id;
  select * into monster from public.campaign_monsters where target.source_type='monster'
     and id=target.source_id and campaign_id=battle.campaign_id;

  insert into public.chronicle_events
    (campaign_id,session_id,combat_id,map_id,source_action_id,event_type,occurred_at,round_number,phase,
     actor_combatant_id,actor_source_type,actor_source_id,actor_name,
     target_combatant_id,target_source_type,target_source_id,target_name,target_race,target_monster_key,target_monster_type,payload)
  values
    (battle.campaign_id,battle.session_id,battle.id,battle.map_id,new.id,kind,fact_time,new.round_number,new.phase,
     actor.id,actor.source_type,actor.source_id,actor.name_snapshot,target.id,target.source_type,target.source_id,target.name_snapshot,
     coalesce(nullif(monster.race,''),nullif(target.state->>'race_name',''),nullif(target.state->>'race','')),monster.monster_key,monster.monster_type,
     jsonb_build_object('result',new.result,
       'weapon_key',coalesce(new.result->>'weapon_key',new.source_data->>'weapon_key'),
       'spell_key',new.source_data->>'spell_key',
       'spell_name',coalesce(new.result->>'spell_name',new.source_data->>'spell_name'),
       'related_action_id',coalesce(new.result->>'reaction_to_action_id',new.source_data->>'reaction_to_action_id'),
       'actor_hex',jsonb_build_array(actor.q,actor.r),'target_hex',jsonb_build_array(target.q,target.r)))
  returning id into fact_id;

  if (case when jsonb_typeof(new.result->'target_results') = 'array'
       then jsonb_array_length(new.result->'target_results') > 0 else false end) then
    target_results := new.result->'target_results';
  elsif target.id is not null then
    target_results := jsonb_build_array(jsonb_build_object('target_id',target.id,'damage',new.result->'damage'));
  end if;

  for target_result in select value from jsonb_array_elements(target_results) loop
    -- Do not let a malformed optional JSON identifier break gameplay.
    if coalesce(target_result->>'target_id','') !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then continue; end if;
    select * into target from public.combatants where id=(target_result->>'target_id')::uuid
      and combat_id=battle.id and campaign_id=battle.campaign_id;
    if not found then continue; end if;
    select * into monster from public.campaign_monsters where target.source_type='monster'
      and id=target.source_id and campaign_id=battle.campaign_id;
    target_snapshot := jsonb_build_object('target_id',target.id,'name',target.name_snapshot,
      'source_type',target.source_type,'source_id',target.source_id,'monster_key',monster.monster_key,'monster_type',monster.monster_type,
      'race',coalesce(nullif(monster.race,''),nullif(target.state->>'race_name',''),nullif(target.state->>'race','')),
      'hex',jsonb_build_array(target.q,target.r));
    if kind = 'combat.spell_resolved' and new.result ? 'target_results' then
      insert into public.chronicle_events
        (campaign_id,session_id,combat_id,map_id,source_event_id,event_type,occurred_at,round_number,phase,
         actor_combatant_id,actor_source_type,actor_source_id,actor_name,
         target_combatant_id,target_source_type,target_source_id,target_name,target_race,target_monster_key,target_monster_type,payload)
      values
        (battle.campaign_id,battle.session_id,battle.id,battle.map_id,fact_id,'combat.spell_target',fact_time,new.round_number,new.phase,
         actor.id,actor.source_type,actor.source_id,actor.name_snapshot,target.id,target.source_type,target.source_id,target.name_snapshot,
         target_snapshot->>'race',monster.monster_key,monster.monster_type,jsonb_build_object('target_result',target_result,'target',target_snapshot));
    end if;
    damage := target_result->'damage';
    if kind in ('combat.attack_resolved','combat.spell_resolved')
      and damage->'defeated' = 'true'::jsonb
      and jsonb_typeof(damage->'kp_before')='number' and (damage->'kp_before') > '0'::jsonb
      and damage->'kp_after' = '0'::jsonb then
      insert into public.chronicle_events
        (campaign_id,session_id,combat_id,map_id,source_event_id,event_type,occurred_at,round_number,phase,
         actor_combatant_id,actor_source_type,actor_source_id,actor_name,
         target_combatant_id,target_source_type,target_source_id,target_name,target_race,target_monster_key,target_monster_type,payload)
      values
        (battle.campaign_id,battle.session_id,battle.id,battle.map_id,fact_id,'combat.defeat',fact_time,new.round_number,new.phase,
         actor.id,actor.source_type,actor.source_id,actor.name_snapshot,target.id,target.source_type,target.source_id,target.name_snapshot,
         target_snapshot->>'race',monster.monster_key,monster.monster_type,jsonb_build_object('damage',damage,'target',target_snapshot))
      on conflict do nothing;
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function private.chronicle_capture_combat_action() from public, anon, authenticated;
create trigger chronicle_capture_combat_action after insert or update or delete on public.combat_actions
for each row execute function private.chronicle_capture_combat_action();

create function private.chronicle_capture_session_status() returns trigger
language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'UPDATE' then
    if old.status is not distinct from new.status then return new; end if;
  end if;
  insert into public.chronicle_events (campaign_id,session_id,event_type,occurred_at,payload)
  values (new.campaign_id,new.id,'session.status_changed',clock_timestamp(),jsonb_build_object(
    'previous_status',case when tg_op='UPDATE' then old.status else null end,
    'status',new.status,'session_date',new.session_date
  ));
  return new;
end;
$$;
revoke all on function private.chronicle_capture_session_status() from public, anon, authenticated;
create trigger chronicle_capture_session_status after insert or update of status on public.game_sessions
for each row execute function private.chronicle_capture_session_status();

comment on table public.chronicle_events is 'Versioned, append-only facts for recorded gameplay outcomes and explicit corrections. No legacy backfill.';
comment on view public.chronicle_effective_events is 'Effective Chronicle facts, excluding retracted outcomes and their dependent facts; preserves caller RLS.';
