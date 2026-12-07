-- A scene already belongs to one campaign. Its optional originating event
-- must belong to that same campaign, just like its map and location.
alter table public.campaign_combat_scenes
  drop constraint campaign_combat_scenes_source_event_fkey,
  add constraint campaign_combat_scenes_source_event_campaign_fkey
    foreign key (source_event_id,campaign_id)
    references public.campaign_events(id,campaign_id)
    on delete set null (source_event_id);
