-- Finalize one *already rolled* pending reaction/HELA without splitting KP,
-- action and event writes across requests. Keep existing GM-controlled dice.
-- The action result holds an exact retry receipt. This isolated pilot does not enable legacy undo.
create function public.combat_finalize_pending_kp(
  p_action_id uuid, p_action_at timestamptz, p_request_id uuid,
  p_kind text, p_expected_kp integer, p_payload jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a public.combat_actions; f public.combat_instances; actor public.combatants;
  victim public.combatants; reaction public.combat_actions; primary_choice public.combat_actions;
  next_result jsonb; damage jsonb; parry jsonb; hit jsonb;
  heal_target uuid; before_kp integer; after_kp integer; amount integer;
  base_damage integer; bonus integer; raw_damage integer; armor integer; ward integer;
  armor_original integer; outcome text; reaction_id uuid; reaction_found boolean; reaction_slot text;
  durability jsonb; shield_abs integer; shield_gross integer; shield_threshold integer;
  write_kp boolean := false; was_defeated boolean := false; log_visible boolean;
  note text; ts timestamptz; request_fingerprint text;
begin
  if auth.uid() is null or p_action_id is null or p_action_at is null or p_request_id is null
     or p_kind is null or p_kind not in ('heal','take-hit','parry')
     or p_payload is null or jsonb_typeof(p_payload) <> 'object' or octet_length(p_payload::text)>16000 then
    raise exception 'Ogiltig slutregistrering.' using errcode='22023';
  end if;
  -- Authorize before acquiring locks. Do not reveal cross-campaign rows.
  select i.* into f from public.combat_instances i join public.combat_actions x on x.combat_id=i.id
    where x.id=p_action_id and x.campaign_id=i.campaign_id
      and (private.is_admin() is true or private.is_campaign_gm(i.campaign_id) is true)
    for update of i;
  if not found then raise exception 'Endast stridens SL får slutregistrera handlingen.' using errcode='42501';end if;
  if not exists (select from public.combat_atomic_kp_pilot where combat_id=f.id) then
    raise exception 'Striden är inte en atomisk teststrid.' using errcode='0A000';
  end if;
  select * into a from public.combat_actions where id=p_action_id and combat_id=f.id and campaign_id=f.campaign_id for update;
  if not found then raise exception 'Handlingen ändrades. Läs om striden.' using errcode='40001';end if;
  request_fingerprint := encode(sha256(convert_to(jsonb_build_array(
    extract(epoch from p_action_at), p_kind, p_expected_kp, p_payload)::text, 'UTF8')), 'hex');
  -- Replaying the same lost response returns what was actually saved.
  if a.result->>'kp_resolution_id'=p_request_id::text then
    if a.result->>'kp_resolution_fingerprint' is distinct from request_fingerprint then
      raise exception 'Slutregistreringen är redan använd.' using errcode='22023';
    end if;
    return a.result;
  end if;
  if f.status<>'active' or a.status<>'resolved' or a.updated_at is distinct from p_action_at
     or a.result->>'success' is distinct from 'true'
     or a.round_number>f.round_number then
    raise exception 'Handlingen väntar inte längre på detta val. Läs om striden.' using errcode='40001';
  end if;
  if p_kind='heal' then
    if a.action_type<>'spell' or a.result->>'healing_pending' is distinct from 'true'
       or a.result->>'healing_applied'='true' or a.result->>'blocked_by_beskyddare'='true'
       or a.source_data#>>'{magic_binding,kind}' is distinct from 'heal' then
      raise exception 'Ingen väntande HELA.' using errcode='22023';
    end if;
    heal_target := (a.result->>'healing_target_id')::uuid;
    if heal_target is distinct from a.target_combatant_id then
      raise exception 'Läkningens mål ändrades. Läs om striden.' using errcode='40001';
    end if;
  else
    if a.action_type<>'attack' or coalesce(a.result->>'attack_mode',a.source_data->>'mode') is distinct from 'melee'
       or a.round_number<>f.round_number or a.result->>'awaiting_parry' is distinct from 'true'
       or a.result->>'hit_resolved'='true' or nullif(a.result->>'parry_decision','') is not null then
      raise exception 'Inget anfall väntar på detta försvar.' using errcode='22023';
    end if;
  end if;
  select * into strict actor from public.combatants where id=a.combatant_id and combat_id=f.id and campaign_id=f.campaign_id;
  select * into strict victim from public.combatants where id=a.target_combatant_id and combat_id=f.id and campaign_id=f.campaign_id for update;
  before_kp := victim.current_kp;
  if before_kp is null or before_kp<0 or before_kp is distinct from p_expected_kp or victim.status='removed' then
    raise exception 'Målets KP har ändrats. Läs om striden.' using errcode='40001';
  end if;
  after_kp := before_kp;
  ts := clock_timestamp();
  next_result := a.result || jsonb_build_object('kp_resolution_id',p_request_id,'kp_resolution_kind',p_kind,
    'kp_resolution_fingerprint',request_fingerprint);
  log_visible := a.player_visible and actor.visible_to_players and victim.visible_to_players;
  if p_kind='heal' then
    if (p_payload->>'amount') is null or (p_payload->>'amount') !~ '^[0-9]{1,4}$' or coalesce(victim.max_kp,0)<1 then
      raise exception 'Ange 0–9999 KP för läkningen.' using errcode='22023';
    end if;
    amount := (p_payload->>'amount')::integer;
    after_kp := before_kp + greatest(0,least(amount,victim.max_kp-before_kp));
    write_kp := after_kp<>before_kp;
    next_result := next_result || jsonb_build_object('healing_pending',false,'healing_applied',true,
      'effect_applied',true,'manual_effect',false,'gm_resolution_required',false,
      'healing_amount',amount,'healing_restored',after_kp-before_kp,'kp_before',before_kp,
      'kp_after',after_kp,'kp_max',victim.max_kp);
    insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,target_id,event_type,message,details,player_visible)
    values(f.id,f.campaign_id,f.round_number,'magic',actor.id,victim.id,'spell_healing_applied',
      format('HELA · %s återfår %s KP (%s → %s / %s)',victim.name_snapshot,after_kp-before_kp,before_kp,after_kp,victim.max_kp),
      jsonb_build_object('action_id',a.id,'resolution_id',p_request_id,'healing_amount',amount,'healing_restored',after_kp-before_kp,
        'kp_before',before_kp,'kp_after',after_kp,'kp_max',victim.max_kp),log_visible);
  else
    if victim.status='dead' or before_kp=0 then
      raise exception 'Försvararen är inte längre aktiv.' using errcode='40001';
    end if;
    next_result := next_result || jsonb_build_object('awaiting_parry',false,'hit_resolved',true,'parry_decision','declined');
    if p_kind='parry' then
      parry := p_payload->'parry';
      outcome := parry->>'outcome';
      if jsonb_typeof(parry) is distinct from 'object' or outcome is null
         or outcome not in ('success','special','perfect','fail','fumble')
         or (parry->>'item_kind') is null or (parry->>'item_kind') not in ('weapon','shield')
         or coalesce(parry->>'roll','') !~ '^([1-9]|1[0-9]|20)$'
         or (parry->>'success') is distinct from (outcome in ('success','special','perfect'))::text then
        raise exception 'Ingen giltig parering.' using errcode='22023';
      end if;
      reaction_slot := coalesce(parry->>'slot','primary');
      if reaction_slot not in ('primary','shield_parry')
         or (reaction_slot='shield_parry' and parry->>'item_kind'<>'shield') then
        raise exception 'Ogiltig plats för pareringen.' using errcode='22023';
      end if;
      if exists (select from public.combat_actions
        where combat_id=f.id and campaign_id=f.campaign_id and combatant_id=victim.id
          and round_number=f.round_number and slot_key='shield_parry' and status<>'cancelled') then
        raise exception 'Försvararens sköldparering är redan använd.' using errcode='40001';
      end if;
      if parry->>'item_kind'='shield' and exists (select from public.combat_actions
        where combat_id=f.id and campaign_id=f.campaign_id and combatant_id=victim.id
          and action_type='parry' and status='resolved' and result->>'item_key'=parry->>'item_key'
          and result#>>'{shield_durability,destroyed}'='true') then
        raise exception 'Skölden är redan förstörd.' using errcode='40001';
      end if;
      if exists (select from public.combat_actions
        where combat_id=f.id and campaign_id=f.campaign_id and combatant_id=victim.id
          and slot_key='primary' and action_type='spell' and status in ('pending','resolving','resolved')
          and result->>'cast_round'=f.round_number::text) then
        raise exception 'Försvararen har redan kastat en besvärjelse denna runda.' using errcode='40001';
      end if;
      select * into primary_choice from public.combat_actions
        where combat_id=f.id and campaign_id=f.campaign_id and combatant_id=victim.id and slot_key='primary'
          and (round_number=f.round_number and status<>'cancelled'
           or round_number<f.round_number and status='planned' and source_data->>'casting_spell'='true')
        order by (status='planned' and coalesce(source_data->>'casting_spell','false')='true') desc,
          round_number desc,created_at limit 1 for update;
      reaction_found := found and reaction_slot='primary';
      if reaction_slot='shield_parry' and primary_choice.id is not null
        and (primary_choice.action_type<>'attack'
           or coalesce(primary_choice.source_data->>'weapon_key',primary_choice.result->>'weapon_key','') in ('unarmed','natural')) then
        raise exception 'Sköldpareringen kan bara kombineras med ett vapenanfall.' using errcode='40001';
      end if;
      if reaction_found then
        reaction := primary_choice;
        if reaction.status<>'planned' or (reaction.source_data->>'casting_spell'='true'
          and reaction.source_data->>'spell_prepared' is distinct from 'true') then
          raise exception 'Försvararens handling är redan använd.' using errcode='40001';
        end if;
      end if;
      if (parry->>'replaced_preparation_id') is distinct from
        (case when reaction_found and reaction.source_data->>'spell_prepared'='true' then reaction.id::text end) then
        raise exception 'En förberedd besvärjelse måste uttryckligen avbrytas.' using errcode='40001';
      end if;
      durability := parry->'shield_durability';
      if durability is not null and jsonb_typeof(durability)<>'null' then
        if outcome not in ('success','special','perfect') or parry->>'item_kind'<>'shield'
          or jsonb_typeof(durability) is distinct from 'object' then
          raise exception 'Ogiltigt tålighetsslag.' using errcode='22023';
        end if;
        if durability->>'unavailable' is distinct from 'true' then
          if coalesce(durability->>'gross','') !~ '^[0-9]{1,5}$'
            or coalesce(durability->>'abs','') !~ '^[0-9]{1,5}$' then
            raise exception 'Ogiltigt tålighetsslag.' using errcode='22023';
          end if;
          shield_abs := (durability->>'abs')::integer;
          shield_gross := (durability->>'gross')::integer;
          shield_threshold := least(20,greatest(0,shield_gross-shield_abs));
          if (shield_threshold>0 and coalesce(durability->>'roll','') !~ '^([1-9]|1[0-9]|20)$')
            or (shield_threshold=0 and durability->>'roll' is not null) then
            raise exception 'Sköldens tålighet kräver ett giltigt T20-resultat.' using errcode='22023';
          end if;
          durability := durability || jsonb_build_object('excess',greatest(0,shield_gross-shield_abs),
            'threshold',shield_threshold,'destroyed',coalesce((durability->>'roll')::integer<=shield_threshold,false));
        else
          durability := jsonb_build_object('unavailable',true);
        end if;
        parry := parry || jsonb_build_object('shield_durability',durability);
      end if;
      if coalesce(victim.movement_max,0)>0 and
         victim.movement_max-coalesce(victim.movement_remaining,victim.movement_max)>floor(victim.movement_max/2) then
        raise exception 'Försvararen har redan använt mer än halv förflyttning.' using errcode='40001';
      end if;
      reaction_id := case when reaction_found then reaction.id else gen_random_uuid() end;
      parry := parry || jsonb_build_object('reaction_to_action_id',a.id);
      if reaction_found then
        update public.combat_actions set round_number=f.round_number,phase='reaction',action_type='parry',target_combatant_id=actor.id,status='resolved',
          source_data=jsonb_build_object('action_key','parry','label','Parera','mode','reaction','reaction_to_action_id',a.id,
            'attacker_id',actor.id,'parry_key',parry->'item_key','parry_name',parry->'item_name','parry_kind',parry->'item_kind'),
          result=parry || jsonb_build_object('kp_resolution_id',p_request_id),player_visible=log_visible,updated_at=ts where id=reaction_id;
      else
        insert into public.combat_actions(id,combat_id,campaign_id,combatant_id,round_number,phase,action_type,
          slot_key,source_data,target_combatant_id,status,sequence,result,player_visible,created_by,updated_at)
        values(reaction_id,f.id,f.campaign_id,victim.id,f.round_number,'reaction','parry',reaction_slot,
          jsonb_build_object('action_key','parry','label','Parera','mode','reaction','reaction_to_action_id',a.id,
            'attacker_id',actor.id,'parry_key',parry->'item_key','parry_name',parry->'item_name','parry_kind',parry->'item_kind'),actor.id,
          'resolved',greatest(0,coalesce(case when victim.state->>'initiative_rank' ~ '^[0-9]{1,5}$' then (victim.state->>'initiative_rank')::integer end,1)-1),parry || jsonb_build_object('kp_resolution_id',p_request_id),log_visible,auth.uid(),ts);
      end if;
      next_result := next_result || jsonb_build_object('parry',parry-'reaction_to_action_id','parry_action_id',reaction_id,
        'parry_decision',case when (parry->>'success')::boolean then 'parried' else 'failed' end);
    end if;
    if next_result->>'parry_decision'<>'parried' then
      damage := p_payload->'damage';
      hit := p_payload->'hit_location';
      if jsonb_typeof(damage) is distinct from 'object' or (damage->>'spell_damage') is distinct from 'false'
         or coalesce(damage->>'weapon_damage_value','') !~ '^[0-9]{1,5}$'
         or coalesce(damage->>'damage_bonus_value','') !~ '^-?[0-9]{1,5}$'
         or coalesce(damage->>'armor_original_absorption','') !~ '^[0-9]{1,5}$'
         or coalesce(damage->>'effect_protection','') !~ '^[0-9]{1,5}$' then
        raise exception 'Ingen giltig fysiskt beräknad skada.' using errcode='22023';
      end if;
      base_damage := (damage->>'weapon_damage_value')::integer;
      bonus := (damage->>'damage_bonus_value')::integer;
      armor_original := (damage->>'armor_original_absorption')::integer;
      armor := case when a.result->>'outcome'='perfect' then 0 else armor_original end;
      ward := (damage->>'effect_protection')::integer;
      raw_damage := greatest(0,base_damage+bonus);
      amount := greatest(0,raw_damage-armor-ward);
      after_kp := greatest(0,before_kp-amount);
      was_defeated := after_kp=0;
      write_kp := true; -- retain normal absorbed-hit state and log semantics
      damage := damage || jsonb_build_object('gross_damage',raw_damage,'armor_absorption',armor,
        'armor_ignored',a.result->>'outcome'='perfect','effect_protection',ward,'net_damage',amount,
        'kp_before',before_kp,'kp_after',after_kp,'hit_location',hit,'defeated',was_defeated);
      next_result := next_result || jsonb_build_object('damage',damage,'hit_location',hit);
      insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,target_id,event_type,message,details,player_visible)
      values(f.id,f.campaign_id,a.round_number,'damage',actor.id,victim.id,case when was_defeated then 'defeated' else 'damage' end,
        format('%s träffar %s och gör %s KP skada på %s (%s + %s − ABS %s − Skydd %s = %s) · KP %s → %s%s',
          actor.name_snapshot,coalesce(hit->>'label','målet'),amount,victim.name_snapshot,
          base_damage,bonus,armor,ward,amount,before_kp,after_kp,case when was_defeated then ' · NEDKÄMPAD' else '' end),
        damage || jsonb_build_object('resolution_id',p_request_id,'action_id',a.id),log_visible);
    end if;
    if p_kind='parry' then
      note := case when next_result->>'parry_decision'='parried' then ' · attacken stoppas' else ' · pareringen misslyckas' end;
      if parry#>>'{shield_durability,destroyed}'='true' then note := note || ' · skölden totalförstörs'; end if;
      insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,target_id,event_type,message,details,player_visible)
      values(f.id,f.campaign_id,a.round_number,'reaction',victim.id,actor.id,'parry',
        format('%s parerar med %s%s',victim.name_snapshot,coalesce(parry->>'item_name','Vapen eller sköld'),note),
        parry || jsonb_build_object('resolution_id',p_request_id,'action_id',reaction_id),log_visible);
    end if;
  end if;
  if write_kp then
    perform set_config('alea.atomic_pending_kp_actor',victim.id::text,true);
    update public.combatants set current_kp=after_kp,
      status=case when p_kind='heal' and status='dead' then 'active' when was_defeated then 'dead' else status end,
      updated_at=ts where id=victim.id;
    perform set_config('alea.atomic_pending_kp_actor','',true);
  end if;
  perform set_config('alea.atomic_pending_kp_action',a.id::text,true);
  update public.combat_actions set result=next_result,updated_at=ts where id=a.id;
  perform set_config('alea.atomic_pending_kp_action','',true);
  return next_result;
end $$;
revoke all on function public.combat_finalize_pending_kp(uuid,timestamptz,uuid,text,integer,jsonb) from public,anon;
grant execute on function public.combat_finalize_pending_kp(uuid,timestamptz,uuid,text,integer,jsonb) to authenticated;
