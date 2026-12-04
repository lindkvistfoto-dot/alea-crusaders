-- Project newly attributed, final journal rolls into Chronicle without writing
-- a second client event or guessing identities for older journal rows.
alter table public.chronicle_events add column journal_entry_id uuid;
create unique index chronicle_events_journal_entry_once
 on public.chronicle_events(journal_entry_id) where journal_entry_id is not null;

create function private.chronicle_capture_journal_roll() returns trigger
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  meta jsonb := new.details->'chronicle';
  actor uuid;
  actor_name text;
  meeting uuid;
  player_id uuid := auth.uid();
begin
  if player_id is null or new.created_by is distinct from player_id
     or new.event_type not in ('skill','spell','dice')
     or meta->'version' is distinct from '1'::jsonb then return new; end if;
  if coalesce(meta->>'character_id','') <> '' then
    if meta->>'character_id' !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return new; end if;
    select c.id,c.name into actor,actor_name from public.characters c
    where c.id=(meta->>'character_id')::uuid and c.campaign_id=new.campaign_id
      and (c.owner_id=player_id or private.is_admin() or private.is_campaign_gm(c.campaign_id));
    if actor is null then return new; end if;
  elsif new.event_type <> 'dice' then return new;
  end if;
  if new.event_type in ('skill','spell') and new.outcome not in ('success','fail','special','perfect','fumble')
    then return new; end if;

  select s.id into meeting from public.game_sessions s
  where s.campaign_id=new.campaign_id and s.status='active';
  insert into public.chronicle_events(
    campaign_id,session_id,journal_entry_id,event_type,occurred_at,actor_source_type,actor_source_id,actor_name,payload
  ) values (new.campaign_id,meeting,new.id,'play.'||new.event_type||'_resolved',
    statement_timestamp(),case when actor is not null then 'character' else 'user' end,
    coalesce(actor,player_id),actor_name,jsonb_build_object(
      'title',new.title,'skill_key',left(meta->>'skill_key',180),'spell_key',left(meta->>'spell_key',180),
      'result',(new.details - 'chronicle')||jsonb_build_object('outcome',new.outcome)
    ))
  on conflict (journal_entry_id) where journal_entry_id is not null do nothing;
  return new;
end $$;
revoke all on function private.chronicle_capture_journal_roll() from public, anon, authenticated;
create trigger chronicle_capture_journal_roll after insert on public.campaign_journal_entries
for each row execute function private.chronicle_capture_journal_roll();

create or replace function public.chronicle_character_statistics(
  p_character_id uuid,
  p_scope text default 'career',
  p_scope_id uuid default null
) returns table (metric text, dimension text, dimension_value text, total bigint)
language sql stable security invoker set search_path = pg_catalog, public
as $$
with facts as materialized (
  select e.id,e.session_id,e.combat_id,e.target_combatant_id,e.event_type,e.target_race,e.target_monster_key,e.payload
  from public.chronicle_effective_events e
  where e.actor_source_type='character' and e.actor_source_id=p_character_id
    and ((p_scope='career' and p_scope_id is null)
      or (p_scope='campaign' and e.campaign_id=p_scope_id)
      or (p_scope='session' and e.session_id=p_scope_id)
      or (p_scope='combat' and e.combat_id=p_scope_id))
), attendance as (
  select p.session_id
  from public.game_session_participants p
  where p.character_id=p_character_id
    and ((select private.is_admin()) or private.is_campaign_gm(p.campaign_id))
    and ((p_scope='career' and p_scope_id is null)
      or (p_scope='campaign' and p.campaign_id=p_scope_id)
      or (p_scope='session' and p.session_id=p_scope_id))
),
-- The same combatant ID represents one foe in an encounter. Do not inflate
-- cumulative defeats with repeated damage, retries or repeated downings.
defeats as (
  select distinct on (f.combat_id,f.target_combatant_id) f.*
  from facts f where f.event_type='combat.defeat' and f.target_combatant_id is not null
  order by f.combat_id,f.target_combatant_id,f.id
),
damage_facts as (
  select case when event_type='combat.spell_target' then payload#>'{target_result,damage,net_damage}'
              else payload#>'{result,damage,net_damage}' end as amount
  from facts where event_type in ('combat.attack_resolved','combat.spell_target')
     or (event_type='combat.spell_resolved' and
        (case when jsonb_typeof(payload#>'{result,target_results}')='array'
              then jsonb_array_length(payload#>'{result,target_results}')=0 else true end))
),
observations as (
  select 'attacks'::text as m,null::text as d,null::text as v,1::bigint as amount from facts where event_type='combat.attack_resolved'
  union all select 'attacks','weapon_key',payload->>'weapon_key',1 from facts
      where event_type='combat.attack_resolved' and nullif(payload->>'weapon_key','') is not null
  union all select 'hits',null,null,1 from facts where event_type='combat.attack_resolved'
      and jsonb_typeof(payload#>'{result,damage}')='object'
  union all select 'parries',null,null,1 from facts where event_type='combat.parry_resolved'
  union all select 'spells',null,null,1 from facts where event_type in ('combat.spell_resolved','play.spell_resolved')
  union all select 'spells','spell_key',payload->>'spell_key',1 from facts
      where event_type in ('combat.spell_resolved','play.spell_resolved') and nullif(payload->>'spell_key','') is not null
  union all select 'skill_checks',null,null,1 from facts where event_type='play.skill_resolved'
  union all select 'skill_checks','skill_key',payload->>'skill_key',1 from facts
      where event_type='play.skill_resolved' and nullif(payload->>'skill_key','') is not null
  union all select 'skill_checks','outcome',payload#>>'{result,outcome}',1 from facts where event_type='play.skill_resolved'
  union all select 'free_dice_rolls',null,null,1 from facts where event_type='play.dice_resolved'
  union all select 'sessions_attended',null,null,1 from (select distinct session_id from attendance) t
  union all select 'sessions_with_activity',null,null,1 from
     (select distinct session_id from facts where session_id is not null and p_scope<>'combat') t
  union all select 'perfect_rolls',null,null,1 from facts
      where event_type in ('combat.attack_resolved','combat.parry_resolved','combat.spell_resolved','play.skill_resolved','play.spell_resolved')
        and payload#>>'{result,outcome}'='perfect'
  union all select 'fumbles',null,null,1 from facts
      where event_type in ('combat.attack_resolved','combat.parry_resolved','combat.spell_resolved','play.skill_resolved','play.spell_resolved')
        and payload#>>'{result,outcome}'='fumble'
  union all select 'net_damage',null,null,
    case when amount::text ~ '^[0-9]{1,9}$' then amount::text::bigint end
    from damage_facts
  union all select 'defeats',null,null,1 from defeats
  union all select 'defeats','monster_key',target_monster_key,1 from defeats where nullif(target_monster_key,'') is not null
  union all select 'defeats','target_race',target_race,1 from defeats where nullif(target_race,'') is not null
)
select m,d,v,sum(amount)::bigint from observations
where amount is not null group by m,d,v order by m,d,v
$$;
revoke all on function public.chronicle_character_statistics(uuid,text,uuid) from public, anon, authenticated;
grant execute on function public.chronicle_character_statistics(uuid,text,uuid) to authenticated;
comment on function public.chronicle_character_statistics(uuid,text,uuid) is
  'Character stats for visible Chronicle facts in career, campaign, session or combat scope. No row means no recorded evidence, not proof of zero.';

-- Return the recorded meeting even when no new Chronicle events exist.
create function public.chronicle_session_statistics(p_session_id uuid)
returns table (session_id uuid, skill_checks bigint, spells bigint, free_dice_rolls bigint,
               attacks bigint, parries bigint, participants bigint)
language sql stable security invoker set search_path = pg_catalog, public
as $$
  select s.id,
    count(*) filter (where e.event_type='play.skill_resolved'),
    count(*) filter (where e.event_type in ('play.spell_resolved','combat.spell_resolved')),
    count(*) filter (where e.event_type='play.dice_resolved'),
    count(*) filter (where e.event_type='combat.attack_resolved'),
    count(*) filter (where e.event_type='combat.parry_resolved'),
    (select count(*) from public.game_session_participants p where p.session_id=s.id and p.campaign_id=s.campaign_id)
  from public.game_sessions s
  left join public.chronicle_effective_events e on e.session_id=s.id and e.campaign_id=s.campaign_id
  where s.id=p_session_id and ((select private.is_admin()) or private.is_campaign_gm(s.campaign_id))
  group by s.id,s.campaign_id
$$;
revoke all on function public.chronicle_session_statistics(uuid) from public, anon, authenticated;
grant execute on function public.chronicle_session_statistics(uuid) to authenticated;
