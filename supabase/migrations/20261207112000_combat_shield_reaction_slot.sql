-- A spent shield reaction is independent of the primary weapon attack.
-- Claim at most one reaction per defender and round, even from two SL tabs.
create unique index combat_actions_one_shield_parry_per_round
 on public.combat_actions(combat_id, combatant_id, round_number)
 where slot_key='shield_parry' and status <> 'cancelled';
