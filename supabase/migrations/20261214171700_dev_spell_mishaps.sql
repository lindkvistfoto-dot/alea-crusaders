-- Magi s. 8. Reuse the once-per-cast trigger from 20261214153002.
-- Clients with no stored roll keep the manual reminder.
create or replace function private.note_spell_fumble() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  entry jsonb:=new.result->'mishap';
begin
  insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,event_type,message,details,player_visible)
  select new.combat_id,new.campaign_id,i.round_number,'magic',a.id,'spell_fumble',
    coalesce(nullif(left(entry->>'message',1500),''),'Snedtändning. SL slår på snedtändningstabellen.'),
    jsonb_build_object('action_id',new.id,'psy_cost',new.result->'psy_cost','mishap',entry),
    new.player_visible and a.visible_to_players is true
  from public.combatants a join public.combat_instances i on i.id=a.combat_id and i.campaign_id=a.campaign_id
  where a.id=new.combatant_id and a.combat_id=new.combat_id and a.campaign_id=new.campaign_id and i.status='active';
  return null;
end $$;
revoke all on function private.note_spell_fumble() from public,anon,authenticated;
