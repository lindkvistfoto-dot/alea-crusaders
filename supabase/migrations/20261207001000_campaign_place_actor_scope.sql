-- Add same-campaign validation without rewriting or repairing legacy data.
-- Existing deletion actions are retained: remove a link when either endpoint
-- is removed; clear only the optional position when a place is deleted.
-- NOT VALID keeps deployment independent of historical anomalies. Inspect
-- aggregate mismatches separately before any later VALIDATE CONSTRAINT.
alter table public.campaign_npcs
  add constraint campaign_npcs_current_location_campaign_fkey
  foreign key (current_location_id,campaign_id)
  references public.campaign_locations(id,campaign_id)
  on delete set null (current_location_id) not valid;

alter table public.campaign_monsters
  add constraint campaign_monsters_current_location_campaign_fkey
  foreign key (current_location_id,campaign_id)
  references public.campaign_locations(id,campaign_id)
  on delete set null (current_location_id) not valid;

alter table public.campaign_location_npc_links
  add constraint campaign_location_npc_links_location_campaign_fkey
  foreign key (location_id,campaign_id)
  references public.campaign_locations(id,campaign_id) on delete cascade not valid,
  add constraint campaign_location_npc_links_npc_campaign_fkey
  foreign key (npc_id,campaign_id)
  references public.campaign_npcs(id,campaign_id) on delete cascade not valid;

alter table public.campaign_location_monster_links
  add constraint campaign_location_monster_links_location_campaign_fkey
  foreign key (location_id,campaign_id)
  references public.campaign_locations(id,campaign_id) on delete cascade not valid,
  add constraint campaign_location_monster_links_monster_campaign_fkey
  foreign key (monster_id,campaign_id)
  references public.campaign_monsters(id,campaign_id) on delete cascade not valid;
