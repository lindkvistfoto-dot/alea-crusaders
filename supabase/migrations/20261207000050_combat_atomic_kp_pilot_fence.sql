-- Isolated compatibility pilot. Empty by design: ordinary combat is unchanged.
-- Only the owner of a disposable DB can enrol a fresh synthetic fight. Other
-- legacy KP-changing features are intentionally unavailable in such a fight.
create table public.combat_atomic_kp_pilot (
  combat_id uuid primary key references public.combat_instances(id) on delete cascade
);
alter table public.combat_atomic_kp_pilot enable row level security;
revoke all on public.combat_atomic_kp_pilot from public, anon, authenticated, service_role;

create function private.guard_combat_atomic_kp_pilot() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if old.current_kp is not distinct from new.current_kp then return new; end if;
  if exists (select from public.combat_atomic_kp_pilot where combat_id=old.combat_id)
     and current_setting('alea.atomic_pending_kp_actor',true) is distinct from old.id::text then
    raise exception 'KP i denna teststrid kräver det atomiska stridsflödet.'
      using errcode='0A000';
  end if;
  return new;
end $$;
revoke all on function private.guard_combat_atomic_kp_pilot() from public, anon, authenticated;
create trigger combat_atomic_kp_pilot_guard before update of current_kp on public.combatants
for each row execute function private.guard_combat_atomic_kp_pilot();

-- Protect the pending/finalized actions too; allowing a legacy action update
-- after rejecting its KP update would reintroduce a ledger inconsistency.
create function private.guard_combat_atomic_action_pilot() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if (old.result?'kp_resolution_id' or old.result->>'awaiting_parry'='true'
      or old.result->>'healing_pending'='true')
     and exists (select from public.combat_atomic_kp_pilot where combat_id=old.combat_id)
     and current_setting('alea.atomic_pending_kp_action',true) is distinct from old.id::text then
    raise exception 'Handlingen i denna teststrid kräver det atomiska stridsflödet.'
      using errcode='0A000';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function private.guard_combat_atomic_action_pilot() from public, anon, authenticated;
create trigger combat_atomic_action_pilot_guard before update or delete on public.combat_actions
for each row execute function private.guard_combat_atomic_action_pilot();
