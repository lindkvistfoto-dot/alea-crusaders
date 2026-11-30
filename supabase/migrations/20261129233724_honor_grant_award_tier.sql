-- An unknown historical metal remains NULL. Only an explicit new grant supplies a tier.
alter table public.honor_grants add column if not exists award_tier text
  check (award_tier in ('bronze', 'silver', 'gold'));

-- Keep the previous RPC signature for older clients. Append the two fields to the view.
create or replace function private.arcane_trophy_grant_levels()
returns table (honor_id uuid, character_id uuid, granted_at timestamptz,
               earned_gold_stars smallint, award_tier text, grant_id uuid)
language sql stable security definer set search_path = '' as $$
  select g.honor_id, g.character_id, g.granted_at, g.earned_gold_stars,
         case when d.category = 'award' then g.award_tier end, g.id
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

create or replace view public.arcane_trophy_public_grants
with (security_barrier = true, security_invoker = true)
as select * from private.arcane_trophy_grant_levels();

create or replace function private.arcane_trophy_public_grants_rows()
returns table (honor_id uuid, character_id uuid, granted_at timestamptz, earned_gold_stars smallint)
language sql stable security definer set search_path = '' as $$
  select g.honor_id, g.character_id, g.granted_at, g.earned_gold_stars
  from private.arcane_trophy_grant_levels() g;
$$;
