begin;

-- Catalog art metadata only. An unset weapon keeps its existing behavior.
alter table public.rule_weapons
  add column if not exists animation_motion text
  constraint rule_weapons_animation_motion_check
    check (animation_motion in ('sweep', 'thrust', 'projectile'));

comment on column public.rule_weapons.animation_motion is
  'Optional default visual attack movement: sweep, thrust, or projectile. Does not grant combat actions or change ammunition, attack type, or other rules.';

notify pgrst, 'reload schema';

commit;
