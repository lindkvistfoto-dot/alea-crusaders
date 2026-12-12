-- Read-only Perfektionisten rehearsal. A client journal outcome is not
-- authoritative enough to grant an honor. Never insert into honor_grants here.
create function public.chronicle_preview_perfektionisten(p_character_id uuid, p_campaign_id uuid)
returns table (honor_id uuid, best_tier text, qualifying_meetings bigint, best_meeting_count bigint)
language sql stable security invoker set search_path = pg_catalog, public
as $$
with eligible as materialized (
  select c.id, c.campaign_id
  from public.characters c
  where c.id=p_character_id and c.campaign_id=p_campaign_id and not c.is_npc
    and ((select private.is_admin()) or private.is_campaign_gm(p_campaign_id))
), meetings as (
  select s.id, count(distinct raw.journal_entry_id) as tally
  from eligible c
  join public.chronicle_effective_events e
    on e.actor_source_id=c.id and e.campaign_id=c.campaign_id
  join public.chronicle_events raw on raw.id=e.id
  join public.game_sessions s on s.id=e.session_id and s.campaign_id=c.campaign_id
  where e.actor_source_type='character'
    and e.event_type='play.skill_resolved'
    and raw.journal_entry_id is not null
    and e.payload#>>'{result,outcome}'='perfect'
  group by s.id
  having count(distinct raw.journal_entry_id)>=2
)
select h.id,
  case when max(m.tally)>=5 then 'gold'
       when max(m.tally)>=3 then 'silver'
       else 'bronze' end,
  count(*), max(m.tally)
from meetings m
join public.honor_definitions h
  on h.id='6a67121d-67ee-4943-82a3-83a15334d815'::uuid
  and h.name='Perfektionisten' and h.category='award'
  and h.status='active' and h.campaign_id is null
group by h.id
$$;
revoke all on function public.chronicle_preview_perfektionisten(uuid, uuid) from public, anon, authenticated;
grant execute on function public.chronicle_preview_perfektionisten(uuid, uuid) to authenticated;
comment on function public.chronicle_preview_perfektionisten(uuid, uuid) is
  'GM/admin read-only rehearsal, not a grant. Provisional 2/3/5 tiers on distinct effective perfect skill rolls per recorded meeting.';
