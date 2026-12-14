-- LIVE #1276 + #1279. All three invoker functions share one installation transaction.
do $install$
begin
-- Return expected rest-period locks as outcomes. Keep validation,
-- authorization, the unique award and all other exceptions in the rule engine.
create function public.combat_erf(p_character_id uuid,p_item_group text,p_item_key text,p_amount integer,p_reason text)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  return public.award_character_erf(p_character_id,p_item_group,p_item_key,p_amount,p_reason);
exception when raise_exception then
  if sqlerrm <> 'Färdigheten har redan tjänat ERF under den aktuella viloperioden.' then raise; end if;
  return jsonb_build_object('awarded',0,'locked',true,'reason',p_reason,'message',sqlerrm);
end $$;
revoke all on function public.combat_erf(uuid,text,text,integer,text) from public,anon;
grant execute on function public.combat_erf(uuid,text,text,integer,text) to authenticated;

-- Ordinary GM writes, same RLS and triggers. One transaction per decision.
create function public.melee_decision(p_fight uuid,p_round integer,p_action uuid,p_actor uuid,
  p_target uuid,p_result jsonb,p_message text,p_damage_message text default null,p_erf jsonb default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  f public.combat_instances; a public.combat_actions; defender public.combatants;
  hero public.combatants; reaction public.combat_actions;
  opening boolean; d jsonb; before_kp integer; after_kp integer; net integer;
  award jsonb; parry jsonb;
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  select * into strict f from public.combat_instances where id=p_fight for update;
  if (private.is_campaign_gm(f.campaign_id) or private.is_admin()) is not true then
    raise insufficient_privilege;
  end if;
  if f.status is distinct from 'active' or f.phase is distinct from 'movement' or f.round_number is distinct from p_round
     or f.active_actor_id is distinct from p_actor or p_actor=p_target
     or f.settings->>'origin' is distinct from 'adventure' then
    raise exception 'Striden har ändrats. Läs om turen.';
  end if;
  select * into strict a from public.combat_actions where id=p_action and combat_id=f.id
    and campaign_id=f.campaign_id and combatant_id=p_actor and round_number=p_round
    and action_type='attack' for update;
  select * into strict hero from public.combatants where id=p_actor and combat_id=f.id
    and campaign_id=f.campaign_id and status='active' and current_kp>0;
  select * into strict defender from public.combatants where id=p_target and combat_id=f.id
    and campaign_id=f.campaign_id and status='active' and current_kp>0 for update;
  if nullif(p_result->>'resolution_id','') is null or p_result->>'attack_mode' is distinct from 'melee'
     or p_result->'success' is distinct from 'true'::jsonb then raise exception 'Ogiltigt anfall.'; end if;
  opening=a.status='planned';
  if opening then
    if p_result->'awaiting_parry' is distinct from 'true'::jsonb or
       p_result->'hit_resolved' is distinct from 'false'::jsonb or p_result ?| array['damage','parry','erf']
       then raise exception 'Förväntade ett anfall före parering.'; end if;
    if p_erf is not null then
      if hero.source_type is distinct from 'character' or coalesce(p_result->>'outcome','') not in ('success','special','perfect') or
        coalesce(p_erf->>'item_group','') not in ('weapons','skills','baseChanceSkills') then raise exception 'Ogiltig ERF.'; end if;
      award=public.combat_erf(hero.source_id,p_erf->>'item_group',p_erf->>'item_key',
        (p_erf->>'amount')::integer,p_result->>'outcome');
      award=award||jsonb_build_object('erf_roll',p_erf->'erf_roll');
      p_result=p_result||jsonb_build_object('erf',award);
    end if;
  else
    if a.status<>'resolved' or a.target_combatant_id is distinct from p_target
       or a.result->'awaiting_parry' is distinct from 'true'::jsonb
       or a.result->'hit_resolved' is distinct from 'false'::jsonb
       or a.result->>'resolution_id' is distinct from p_result->>'resolution_id'
       or p_result->>'parry_decision' is null or p_result->>'parry_decision' not in ('failed','declined','parried')
       or p_erf is not null then raise exception 'Anfallet har redan avgjorts eller ändrats.'; end if;
    if p_result->>'parry_decision'='declined' and exists(
      select from public.combat_actions where combat_id=f.id and combatant_id=p_target
        and round_number=p_round and action_type='parry' and status in ('resolving','resolved')
        and result->>'reaction_to_action_id'=p_action::text
    ) then raise exception 'Pareringen är redan påbörjad.'; end if;
    if p_result->>'parry_decision'<>'declined' then
      select * into strict reaction from public.combat_actions where id=(p_result->>'parry_action_id')::uuid
        and combat_id=f.id and campaign_id=f.campaign_id and combatant_id=p_target and target_combatant_id=p_actor
        and round_number=p_round and action_type='parry' and status='resolved'
        and result->>'reaction_to_action_id'=p_action::text for update;
      parry=reaction.result-'reaction_to_action_id';
      if parry is distinct from p_result->'parry' or
          (parry->>'success')::boolean is distinct from (p_result->>'parry_decision'='parried')
         then raise exception 'Pareringen stämmer inte.'; end if;
    end if;
    -- Keep the original dice and ERF. Only append the defence and damage.
    p_result=a.result||jsonb_build_object('hit_resolved',true,'awaiting_parry',false,
      'parry_decision',p_result->'parry_decision')||
      case when parry is null then '{}'::jsonb else jsonb_build_object('parry',parry,'parry_action_id',reaction.id) end||
      case when p_result->>'parry_decision'='parried' then '{}'::jsonb
        else jsonb_build_object('hit_location',p_result->'hit_location','damage',p_result->'damage') end;
    if p_result->>'parry_decision'<>'parried' then
      d=p_result->'damage';
      before_kp=(d->>'kp_before')::integer; after_kp=(d->>'kp_after')::integer; net=(d->>'net_damage')::integer;
      if defender.current_kp is distinct from before_kp or net is null or net<0 or
          after_kp is distinct from greatest(0,before_kp-net) or
          (d->>'defeated')::boolean is distinct from (after_kp=0) or p_damage_message is null then
        raise exception 'Målets KP har ändrats eller skadan stämmer inte. Läs om striden.';
      end if;
      update public.combatants set current_kp=after_kp,status=case when after_kp=0 then 'dead' else status end,
        updated_at=clock_timestamp() where id=p_target and current_kp=before_kp returning * into strict defender;
      insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,target_id,event_type,message,details,player_visible)
        values(f.id,f.campaign_id,p_round,'damage',p_actor,p_target,case when after_kp=0 then 'defeated' else 'damage' end,p_damage_message,d,true);
    end if;
  end if;
  update public.combat_actions set status='resolved',target_combatant_id=p_target,result=p_result,
    updated_at=clock_timestamp() where id=p_action returning * into strict a;
  if opening or parry is not null then
    insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,target_id,event_type,message,details,player_visible)
      values(f.id,f.campaign_id,p_round,case when opening then 'attack' else 'reaction' end,
        case when opening then p_actor else p_target end,case when opening then p_target else p_actor end,
        case when opening then 'attack' else 'parry' end,p_message,coalesce(parry,p_result),true);
  end if;
  return jsonb_build_object('id',defender.id,'current_kp',defender.current_kp,'status',defender.status,'result',a.result);
end $$;
revoke all on function public.melee_decision(uuid,integer,uuid,uuid,uuid,jsonb,text,text,jsonb) from public,anon;
grant execute on function public.melee_decision(uuid,integer,uuid,uuid,uuid,jsonb,text,text,jsonb) to authenticated;

-- Ordinary LIVE adventure rounds. Keep the existing phase boundary so the
-- expiry trigger and the GM's effect refresh precede all new initiative dice.
create function public.round_transition(p_fight uuid,p_round integer,p_actor uuid,
  p_initiative jsonb default null,p_roster jsonb default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  f public.combat_instances; a public.combatants;
  eligible uuid[]; actual uuid[]; ranked uuid[]; r jsonb;
  i integer:=0; last_total numeric; last_smi numeric;
  smi numeric; die integer; total numeric; first_id uuid;
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  select * into strict f from public.combat_instances where id=p_fight for update;
  if (private.is_campaign_gm(f.campaign_id) or private.is_admin()) is not true then
    raise insufficient_privilege;
  end if;
  if f.status is distinct from 'active' or f.settings->>'origin' is distinct from 'adventure'
    or f.round_number is distinct from p_round or f.active_responder_id is not null then
    raise exception 'Striden har ändrats. Läs om ronden.';
  end if;
  if p_initiative is null then
    if f.phase is distinct from 'movement' or p_actor is null or f.active_actor_id is distinct from p_actor
       or p_roster is not null then raise exception 'Turen har ändrats.'; end if;
    update public.combatants set movement_remaining=greatest(0,movement_max),updated_at=clock_timestamp()
      where combat_id=f.id and campaign_id=f.campaign_id and visible_to_players and combatants.q is not null and combatants.r is not null
        and status not in ('dead','removed') and state->'in_reserve' is distinct from 'true'::jsonb
        and movement_remaining is distinct from greatest(0,movement_max);
    update public.combat_instances set active_actor_id=null,active_responder_id=null,round_number=p_round+1,
      phase='initiative',initiative='{"formula":"SMI+1T10","status":"pending","rolled_at":null,"order":[],"results":[]}',
      updated_at=clock_timestamp() where id=f.id returning * into strict f;
  else
    if f.phase is distinct from 'initiative' or f.active_actor_id is not null or p_actor is not null
      or f.initiative->>'status' is distinct from 'pending'
      or p_initiative->>'status' is distinct from 'resolved'
      or p_initiative->>'formula' is distinct from 'SMI+1T10'
      or jsonb_typeof(p_initiative->'results') is distinct from 'array'
      or jsonb_typeof(p_initiative->'order') is distinct from 'array'
      or jsonb_typeof(p_roster) is distinct from 'object' then
      raise exception 'Initiativet är redan avgjort eller underlaget saknas.';
    end if;
    eligible='{}'; ranked='{}'; actual='{}';
    for a in select * from public.combatants where combat_id=f.id and campaign_id=f.campaign_id
             order by id for update loop
      if (p_roster->>a.id::text)::timestamptz is distinct from a.updated_at or a.updated_at is null then
        raise exception 'Deltagarna har ändrats. Läs om striden.';
      end if;
      actual=array_append(actual,a.id);
      if a.visible_to_players and a.q is not null and a.r is not null and a.status not in ('dead','removed') and
         a.state->'in_reserve' is distinct from 'true'::jsonb then
        eligible=array_append(eligible,a.id);
      end if;
    end loop;
    if (select count(*) from jsonb_object_keys(p_roster))<>cardinality(actual)
      or jsonb_array_length(p_initiative->'results')<>cardinality(eligible)
      or jsonb_array_length(p_initiative->'order')<>cardinality(eligible) then
      raise exception 'Fel antal deltagare.';
    end if;
    for r in select value from jsonb_array_elements(p_initiative->'results') loop
      i=i+1;
      smi=(r->>'smi')::numeric; die=(r->>'die')::integer; total=(r->>'total')::numeric;
      if (r->>'combatant_id')::uuid is null or not ((r->>'combatant_id')::uuid=any(eligible))
        or (r->>'combatant_id')::uuid=any(ranked)
        or p_initiative->'order'->>(i-1) is distinct from r->>'combatant_id'
        or (r->>'rank')::integer is distinct from i or smi is null or smi<0
        or die is null or die not between 1 and 10 or total is distinct from smi+die
        or total>last_total or (total=last_total and smi>last_smi) then
        raise exception 'Ogiltig initiativordning.';
      end if;
      ranked=array_append(ranked,(r->>'combatant_id')::uuid);
      last_total=total; last_smi=smi;
      update public.combatants set sort_order=i-1,state=coalesce(state,'{}'::jsonb)||jsonb_build_object(
        'initiative_roll',die,'initiative_total',total,'initiative_rank',i),updated_at=clock_timestamp()
        where combat_id=f.id and id=ranked[i] returning * into strict a;
      insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,event_type,message,details,player_visible)
        values(f.id,f.campaign_id,p_round,'initiative',a.id,'initiative',
          format('#%s %s · SMI %s + T10 %s = %s',i,a.name_snapshot,smi,die,total),
          jsonb_build_object('rank',i,'smi',smi,'die',die,'total',total,'color',r->>'color','formula','SMI+1T10'),true);
    end loop;
    update public.combatants set state=state-'initiative_rank'-'initiative_roll'-'initiative_total',
      sort_order=1000+sort_order,updated_at=clock_timestamp()
      where combat_id=f.id and id=any(actual) and not(id=any(ranked))
        and state ?| array['initiative_rank','initiative_roll','initiative_total'];
    first_id=ranked[1];
    update public.combat_instances set initiative=p_initiative,active_actor_id=first_id,phase='movement',
      updated_at=clock_timestamp() where id=f.id returning * into strict f;
  end if;
  return jsonb_build_object('id',f.id,'round',f.round_number,'phase',f.phase,'actor',f.active_actor_id,
     'order',f.initiative->'order');
end $$;
revoke all on function public.round_transition(uuid,integer,uuid,jsonb,jsonb) from public,anon;
grant execute on function public.round_transition(uuid,integer,uuid,jsonb,jsonb) to authenticated;

notify pgrst, 'reload schema';
end $install$;
