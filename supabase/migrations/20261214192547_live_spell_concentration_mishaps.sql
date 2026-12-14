-- LIVE. Magi pp. 4–5 and 8. Only new hits and resolved casts are affected.
set local lock_timeout='3s';
set local statement_timeout='15s';
do $guard$
begin
 if exists(select from public.combat_instances where status in ('active','paused')) then
  raise exception 'Install between encounters only';
 end if;
end $guard$;
-- Expert, Magi s. 4–5. Resolve only an unclaimed preparation in the same
-- transaction as combat damage. The existing vitals writer then sees both costs.
create function private.break_spell_concentration() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  spell public.combat_actions%rowtype;
  sr integer;
  cost integer := 0;
  outcome jsonb;
begin
  -- Character sheet projections aren't new combat hits.
  if pg_trigger_depth()>1 then return new; end if;
  select i.round_number into sr from public.combat_instances i
    where i.id=new.combat_id and i.campaign_id=new.campaign_id and i.status='active';
  if not found then return new; end if;
  select a.* into spell from public.combat_actions a
    where a.combat_id=new.combat_id and a.campaign_id=new.campaign_id and a.combatant_id=new.id
      and a.round_number<=sr and a.slot_key='primary' and a.action_type='spell' and a.status='planned'
      and a.source_data @> '{"action_key":"spell_cast","casting_spell":true}'::jsonb
      and a.source_data#>>'{magic_casting,quick}' is distinct from 'true'
    order by a.round_number desc,a.created_at desc limit 1 for update;
  if not found then return new; end if;
  if new.status<>'dead' and new.current_kp>0 and new.current_psy>0 and
    (spell.source_data->>'item_magic' is null or spell.source_data#>>'{item_magic,psy_source}'='wearer') then
    cost:=1;
  end if;
  outcome:=jsonb_build_object('interrupted',true,'outcome','fail','success',false,
    'cast_round',sr,'effect_applied',false,'effect_grade',spell.source_data->'effect_grade',
    'spell_name',spell.source_data->>'spell_name','psy_cost',cost);
  update public.combat_actions set status='resolved',result=outcome,updated_at=clock_timestamp()
    where id=spell.id and status='planned';
  if not found then return new; end if;
  if cost=1 then new.current_psy:=new.current_psy-1; end if;
  insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,event_type,message,details,player_visible)
    values(new.combat_id,new.campaign_id,sr,'magic',new.id,'spell_interrupted',
      coalesce(spell.source_data->>'spell_name','Besvärjelsen')||' avbröts vid skada · '||cost||' PSY',
      outcome,spell.player_visible and new.visible_to_players is true);
  return new;
end $$;
revoke all on function private.break_spell_concentration() from public,anon,authenticated;
create trigger break_spell_concentration before update of current_kp,status on public.combatants
  for each row when (new.combat_id=old.combat_id and new.campaign_id=old.campaign_id and
    old.status not in ('dead','removed') and new.status<>'removed' and
    (new.current_kp<old.current_kp or new.status='dead'))
  execute function private.break_spell_concentration();

-- Clients with no stored roll keep the manual reminder.
create function private.note_spell_fumble() returns trigger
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
create trigger note_spell_fumble after update of status,result on public.combat_actions
  for each row when (new.action_type='spell' and new.status='resolved' and new.result->>'outcome'='fumble'
    and (old.status<>'resolved' or old.result->>'outcome' is distinct from 'fumble'))
  execute function private.note_spell_fumble();
