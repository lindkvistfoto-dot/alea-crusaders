-- Default draft badges for the rule catalog. This is not a campaign binding
-- or permission to grant. Keep existing honor row shapes stable for Kandra.
create table private.chronicle_bane_badge_defaults (
  rule_key text primary key references public.chronicle_bane_rules(rule_key),
  honor_id uuid not null unique references public.honor_definitions(id) on delete cascade
);
alter table private.chronicle_bane_badge_defaults enable row level security;
revoke all on private.chronicle_bane_badge_defaults from public, anon, authenticated;

-- Link the two existing DEV drafts by stable identity, not display name.
-- No matching ID in another environment means no link is seeded there.
insert into private.chronicle_bane_badge_defaults(rule_key,honor_id)
select seed.rule_key,d.id
from (values
 ('a57b39bb-7b0d-404d-8b45-814e03f1c76a'::uuid, 'skelettbane', 'Skelettbane'),
 ('8362b23b-d6aa-447f-94bf-d64a86d1cafe'::uuid, 'orcherbane', 'Orcherbane')
) as seed(id, rule_key, expected_name)
join public.honor_definitions d on d.id = seed.id and d.name = seed.expected_name
where d.category = 'badge' and d.status = 'draft' and d.campaign_id is null;

comment on table private.chronicle_bane_badge_defaults is
  'Prepared default badges, independent of campaign opt-in. Does not publish the badge, count old fights, or authorize a grant.';
