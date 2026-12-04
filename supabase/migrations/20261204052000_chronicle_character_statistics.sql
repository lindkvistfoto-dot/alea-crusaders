-- Rebuildable totals derived from accepted facts, not mutable counters.
-- SECURITY INVOKER preserves the ledger's campaign GM/admin row policies.
create function public.chronicle_character_statistics(
  p_character_id uuid,
  p_scope text default 'career',
  p_scope_id uuid default null
) returns table (metric text, dimension text, dimension_value text, total bigint)
language sql stable security invoker set search_path = pg_catalog, public
as $$
with facts as materialized (
  select e.id,e.combat_id,e.target_combatant_id,e.event_type,e.target_race,e.target_monster_key,e.payload
  from public.chronicle_effective_events e
  where e.actor_source_type='character' and e.actor_source_id=p_character_id
    and ((p_scope='career' and p_scope_id is null)
      or (p_scope='campaign' and e.campaign_id=p_scope_id)
      or (p_scope='session' and e.session_id=p_scope_id)
      or (p_scope='combat' and e.combat_id=p_scope_id))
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
  union all select 'spells',null,null,1 from facts where event_type='combat.spell_resolved'
  union all select 'spells','spell_key',payload->>'spell_key',1 from facts
      where event_type='combat.spell_resolved' and nullif(payload->>'spell_key','') is not null
  union all select 'perfect_rolls',null,null,1 from facts
      where event_type in ('combat.attack_resolved','combat.parry_resolved','combat.spell_resolved')
        and payload#>>'{result,outcome}'='perfect'
  union all select 'fumbles',null,null,1 from facts
      where event_type in ('combat.attack_resolved','combat.parry_resolved','combat.spell_resolved')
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
