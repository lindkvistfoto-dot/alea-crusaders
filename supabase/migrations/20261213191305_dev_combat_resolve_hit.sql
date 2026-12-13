-- Return expected rest-period locks as outcomes. Keep validation,
-- authorization, the unique award and all other exceptions in the rule engine.
create function public.dev_combat_erf(p_character_id uuid,p_item_group text,p_item_key text,p_amount integer,p_reason text)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  return public.award_character_erf(p_character_id,p_item_group,p_item_key,p_amount,p_reason);
exception when raise_exception then
  if sqlerrm !~* 'redan.*ERF|ny dag med vila|kan inte tjänas denna dag' then raise; end if;
  return jsonb_build_object('awarded',0,'locked',true,'reason',p_reason,'message',sqlerrm);
end $$;
revoke all on function public.dev_combat_erf(uuid,text,text,integer,text) from public,anon;
grant execute on function public.dev_combat_erf(uuid,text,text,integer,text) to authenticated;

-- Ordinary GM writes, same RLS and triggers. One transaction per decision.
create function public.dev_melee_decision(p_fight uuid,p_round integer,p_action uuid,p_actor uuid,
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
  if f.status<>'active' or f.phase<>'movement' or f.round_number is distinct from p_round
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
      award=public.dev_combat_erf(hero.source_id,p_erf->>'item_group',p_erf->>'item_key',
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
revoke all on function public.dev_melee_decision(uuid,integer,uuid,uuid,uuid,jsonb,text,text,jsonb) from public,anon;
grant execute on function public.dev_melee_decision(uuid,integer,uuid,uuid,uuid,jsonb,text,text,jsonb) to authenticated;
