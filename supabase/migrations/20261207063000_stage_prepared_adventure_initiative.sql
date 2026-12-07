-- Reuse the saved lineup, visibility and campaign checks. No fight is changed
-- until SL presses Play. The seed actor is never observable as a turn.
create function public.open_prepared_adventure_encounter(
  p_campaign uuid,p_session uuid,p_map uuid,p_revision integer,p_scene uuid,p_actors jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare seed uuid; fight uuid;
begin
  if auth.uid() is null or (private.is_campaign_gm(p_campaign) or private.is_admin()) is not true then
    raise exception 'Endast SL kan starta striden.' using errcode='42501';
  end if;
  select (a.value->>'id')::uuid into seed
    from private.adventure_battle_preparations d
    cross join lateral jsonb_array_elements(d.figures) f
    join lateral jsonb_array_elements(p_actors) a on a.value->>'figure_id'=f.value->>'id'
    where d.campaign_id=p_campaign and d.session_id=p_session and d.map_id=p_map
      and d.revision=p_revision and f.value->>'kind'='character' and f.value->'player_visible'='true'
    order by f.value->>'id' limit 1;
  if seed is null then raise exception 'Spara uppställningen med minst en synlig rollperson före start.'; end if;
  fight:=public.start_prepared_adventure_encounter(p_campaign,p_session,p_map,p_revision,p_scene,p_actors,
    jsonb_build_object('order',jsonb_build_array(seed)));
  update public.combat_instances set active_actor_id=null,phase='initiative',
    initiative='{"formula":"SMI+1T10","status":"pending","rolled_at":null,"order":[],"results":[]}'::jsonb,
    settings=settings || '{"opening_initiative":true}'::jsonb where id=fight;
  return fight;
end $$;

-- Keeping the die, ordered actors, turn and visible log in the same commit
-- makes concurrent clicks and retries after a lost response safe.
create function public.roll_prepared_adventure_opening_initiative(p_encounter uuid,p_smi jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare fight public.combat_instances; result jsonb; ordered jsonb; receipt jsonb;
        eligible_count integer; loaded_count integer; effective_smi numeric;
begin
  select * into fight from public.combat_instances where id=p_encounter for update;
  if not found or auth.uid() is null
    or (private.is_campaign_gm(fight.campaign_id) or private.is_admin()) is not true then
    raise exception 'Endast SL kan slå initiativ.' using errcode='42501';
  end if;
  if fight.settings->>'position_scope' is distinct from 'battle'
    or fight.settings->>'origin' is distinct from 'adventure'
    or fight.settings->'opening_initiative' is distinct from 'true'::jsonb
    or fight.status<>'active' or fight.round_number<>1 then
    raise exception 'Striden väntar inte på första initiativslaget.';
  end if;
  if fight.phase='movement' and fight.initiative->>'status'='resolved' then return fight.initiative; end if;
  if fight.phase<>'initiative' or fight.initiative->>'status' is distinct from 'pending'
    or fight.active_actor_id is not null then raise exception 'Striden väntar inte på initiativ.'; end if;
  perform 1 from public.game_sessions where id=fight.session_id and campaign_id=fight.campaign_id and status='active' for share;
  if not found then raise exception 'Spelmötet är inte aktivt.'; end if;
  perform 1 from public.combatants where combat_id=p_encounter and campaign_id=fight.campaign_id order by id for update;
  select count(*) into eligible_count from public.combatants
    where combat_id=p_encounter and campaign_id=fight.campaign_id and visible_to_players
      and coalesce(state->'in_reserve','false'::jsonb)<>'true'::jsonb and status not in ('removed','dead') and q is not null and r is not null;
  if eligible_count=0 or jsonb_typeof(p_smi) is distinct from 'object' then
    raise exception 'Minst en synlig kombattant behövs för initiativ.';
  end if;
  select count(*) into loaded_count from jsonb_each(p_smi);
  if loaded_count<>eligible_count then raise exception 'Läs om striden. Deltagarna har ändrats.'; end if;
  for result in select jsonb_build_object('id',id,'smi',p_smi->id::text)
    from public.combatants where combat_id=p_encounter and campaign_id=fight.campaign_id
      and visible_to_players and coalesce(state->'in_reserve','false'::jsonb)<>'true'::jsonb and status not in ('removed','dead') and q is not null and r is not null
  loop
    if jsonb_typeof(result->'smi') is distinct from 'number' then raise exception 'Läs om striden. Deltagarna har ändrats.'; end if;
    effective_smi:=(result->>'smi')::numeric;
    if effective_smi<0 or effective_smi>10000 then raise exception 'Ogiltigt initiativvärde.'; end if;
  end loop;
  with dice as materialized (
    select id, name_snapshot as name, (p_smi->>id::text)::numeric as smi,
      (floor(random()*10)+1)::integer as die, sort_order
    from public.combatants where combat_id=p_encounter and campaign_id=fight.campaign_id
      and visible_to_players and coalesce(state->'in_reserve','false'::jsonb)<>'true'::jsonb and status not in ('removed','dead') and q is not null and r is not null
  ), ranked as (
    select id as combatant_id,name,smi,die,smi+die as total,
      row_number() over(order by smi+die desc,smi desc,sort_order,name,id) as rank
    from dice
  )
  select jsonb_agg(to_jsonb(ranked) order by rank),jsonb_agg(combatant_id order by rank)
    into result,ordered from ranked;
  receipt:=jsonb_build_object('formula','SMI+1T10','status','resolved','rolled_at',now(),'order',ordered,'results',result);
  update public.combatants a set sort_order=(roll_row.value->>'rank')::integer-1,
    state=coalesce(a.state,'{}'::jsonb)||jsonb_build_object('initiative_rank',roll_row.value->'rank','initiative_roll',roll_row.value->'die','initiative_total',roll_row.value->'total')
    from jsonb_array_elements(result) as roll_row(value)
    where a.id=(roll_row.value->>'combatant_id')::uuid and a.combat_id=p_encounter;
  insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,event_type,message,details,player_visible)
    select p_encounter,fight.campaign_id,1,'initiative',(roll_row.value->>'combatant_id')::uuid,'initiative',
      '#'||(roll_row.value->>'rank')||' '||(roll_row.value->>'name')||' · SMI '||(roll_row.value->>'smi')||' + T10 '||(roll_row.value->>'die')||' = '||(roll_row.value->>'total'),
      (roll_row.value-'name'-'combatant_id')||'{"formula":"SMI+1T10"}'::jsonb,true
    from jsonb_array_elements(result) as roll_row(value);
  update public.combat_instances set active_actor_id=(ordered->>0)::uuid,phase='movement',initiative=receipt where id=p_encounter;
  return receipt;
end $$;
revoke all on function public.open_prepared_adventure_encounter(uuid,uuid,uuid,integer,uuid,jsonb),
  public.roll_prepared_adventure_opening_initiative(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.open_prepared_adventure_encounter(uuid,uuid,uuid,integer,uuid,jsonb),
  public.roll_prepared_adventure_opening_initiative(uuid,jsonb) to authenticated;
