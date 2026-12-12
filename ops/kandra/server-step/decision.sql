-- Operator-only extension of the short-lived DEV trial, after handoff.sql.
-- No change to ordinary combat, player grants on game tables or old fights.
select kandra.assert_dev(kandra.campaign());
do $guard$
begin
  if to_regprocedure('private.kandra_end_turn(uuid,uuid,uuid,text)') is null or
     exists(select from private.kandra_step_trials where expires>clock_timestamp()) then
    raise exception 'Fel version eller aktivt tidsprov.';
  end if;
end $guard$;

-- Same unmodified FV on both rolls. The deterministic kernel is private.
-- Compare every combination with the existing Expert resolver in tests.
create function private.kandra_expert(fv int, die int, extra int) returns jsonb
language plpgsql immutable strict set search_path='' as $rule$
declare outcome text; confirm int;
begin
  if fv not between 1 and 19 or die not between 1 and 20 or extra not between 1 and 20 then
    raise exception 'Ogiltigt slag.';
  end if;
  if die=20 then
    confirm:=extra; outcome:=case when extra>fv then 'fumble' else 'fail' end;
  elsif die=1 or (die between 2 and 5 and die<=fv) then
    confirm:=extra;
    outcome:=case when extra>fv then 'success' when die=1 then 'perfect' else 'special' end;
  else outcome:=case when die<=fv then 'success' else 'fail' end;
  end if;
  return jsonb_build_object('fv',fv,'roll',die,'confirmation_roll',confirm,'outcome',outcome,
    'success',outcome in ('success','special','perfect'));
end $rule$;
revoke all on function private.kandra_expert(int,int,int) from public,anon,authenticated;

-- Only the isolated player may attack or react to the guard. Only the
-- test GM may parry for that guard. No client supplies dice or stats.
create or replace function private.kandra_decide(f uuid,actor uuid,opponent uuid,request_id uuid,
  version text,choice text,item text,reaction uuid) returns jsonb
language plpgsql security definer set search_path=''
  set plan_cache_mode='force_generic_plan' as $decision$
declare
  -- DEV timing stays on the initiating HTTP reply. Never include it in
  -- broadcasts, stored game data, duplicate receipts or declined requests.
  started timestamptz:=clock_timestamp(); locked timestamptz; checked timestamptz;
  written timestamptz; sent timestamptz;
  defending boolean:=choice='guard';
  player_uid uuid:=kandra.id('user-magiker'); gm_uid uuid:=kandra.id('user-sl');
  next_turn jsonb; change jsonb; recipient uuid; loss_id bigint; previous_topic text:=current_setting('realtime.topic',true);
  viewer uuid:=auth.uid(); trial private.kandra_step_trials; i public.combat_instances;
  acting public.combatants; other_actor public.combatants;
  hero public.combatants; foe public.combatants; incoming public.combat_actions; unit public.combatants;
  saved jsonb; fingerprint jsonb; w jsonb; profile jsonb; skill int; label text;
  answer jsonb; outcome text; hit boolean; full_hit boolean; source_info jsonb;
  result_info jsonb; act uuid:=gen_random_uuid(); cue jsonb; message_text text;
  loc jsonb; loc_die int; damage jsonb; amount int; remaining int; late jsonb;
  limb_keys text[]:=array['right_leg','left_leg','abdomen','chest','right_arm','right_arm','left_arm','left_arm','head','head'];
  limb_labels text[]:=array['Höger ben','Vänster ben','Mage','Bröstkorg','Höger arm','Höger arm','Vänster arm','Vänster arm','Huvud','Huvud'];
begin
  if (viewer=case when defending then gm_uid else player_uid end and f is not null and actor<>opponent and
      request_id is not null and length(version)=32 and length(item) between 1 and 100 and
      ((choice='attack' and reaction is null) or (choice in ('parry','guard') and reaction is not null))) is not true then
    raise exception 'Begäran';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(f::text,418));
  select * into strict trial from private.kandra_step_trials where fight=f and expires>clock_timestamp() for update;
  if trial.campaign=kandra.campaign() or private.adventure_live_access(f) is not true or
     not exists(select from public.campaigns p where p.id=trial.campaign and p.created_by=kandra.id('user-sl')
       and p.name like 'Kandra · isolerat tidsprov %') then raise exception 'Prov';end if;
  if defending then
    perform 1 from public.campaign_members where campaign_id=trial.campaign and user_id=viewer and role='gm' for share;
    if not found then raise exception 'SL';end if;
  end if;
  perform 1 from public.combatants where combat_id=f order by id for update;
  select * into strict i from public.combat_instances where id=f and campaign_id=trial.campaign
    and status='active' and settings->>'origin'='adventure' and settings->>'position_scope'='battle'
    and not (settings ? 'place_revision') and phase='movement' and active_responder_id is null for update;
  perform 1 from public.game_sessions where id=i.session_id and campaign_id=i.campaign_id and status='active' for share;
  if not found then raise exception 'Möte';end if;
  perform 1 from public.campaign_maps where id=i.map_id and campaign_id=i.campaign_id and player_visible and fully_revealed for share;
  if not found then raise exception 'Karta';end if;
  select * into strict hero from public.combatants where combat_id=f and campaign_id=i.campaign_id
    and id=case when defending then opponent else actor end and source_type='character' and side='heroes' and visible_to_players;
  select * into strict foe from public.combatants where combat_id=f and campaign_id=i.campaign_id
    and id=case when defending then actor else opponent end and source_type='monster' and side='enemies' and visible_to_players;
  perform 1 from public.characters pc join public.campaign_members cm on cm.campaign_id=pc.campaign_id
    and cm.user_id=pc.owner_id and cm.role='player' where pc.id=hero.source_id and pc.campaign_id=i.campaign_id
    and pc.owner_id=player_uid and pc.is_npc is not true for share of pc,cm;
  if not found then raise exception 'Ägare';end if;
  perform 1 from public.combat_actions where combat_id=f order by id for update;
  locked:=clock_timestamp();
  saved:=private.adventure_player_turn(f,'state','{}');
  if (select bool_or(r.id=hero.id and r.owned) and bool_or(r.id=foe.id)
      from private.turn_roster(f,player_uid) r) is not true then raise exception 'Omfattning';end if;
  fingerprint:=jsonb_build_array('decision',viewer,actor,opponent,version,choice,item,reaction);
  if trial.receipts ? request_id::text then
    if trial.receipts->request_id::text is distinct from fingerprint then raise exception 'Ändrad begäran';end if;
    return jsonb_build_object('id',request_id,'repeated',true);
  end if;
  if (saved->>'version'=version and saved->'busy'='false'::jsonb
      and i.active_actor_id=case when choice='attack' then actor else opponent end
      and i.settings->'turn_undo_current' @> jsonb_build_object('turn_start',true,'combat_id',f,
        'round_number',i.round_number,'actor_id',i.active_actor_id)
      and greatest(abs(hero.q-foe.q),abs(hero.r-foe.r),abs(hero.q-foe.q+hero.r-foe.r))=1) is not true
    then raise exception 'Tur';end if;
  -- Empty training floor only. Fail closed on any special rule, including
  -- unresolved actions from a different round. No queued retry after refusal.
  if exists(select from public.combat_hexes where combat_id=f)
     or exists(select from public.combat_battlefield_objects where combat_id=f)
     or exists(select from public.campaign_map_objects where map_id=i.map_id)
     or exists(select from public.campaign_map_academy where map_id=i.map_id and configuration is distinct from '{}'::jsonb)
     or exists(select from public.combatant_effects where combat_id=f)
     or exists(select from public.combat_area_effects where combat_id=f)
     or exists(select from public.combat_log where combat_id=f and event_type='gm_hex_trigger')
     or exists(select from public.combat_actions a where a.combat_id=f and a.status<>'cancelled' and
       (a.status<>'resolved' or a.action_type not in ('attack','parry') or
        (a.round_number=i.round_number and a.id is distinct from reaction) or
        (a.action_type='attack' and a.id is distinct from reaction and a.result->>'hit_resolved' is distinct from 'true')))
    then raise exception 'Regel';end if;
  foreach unit in array array[hero,foe] loop
    profile:=unit.state->'attack_profile'; w:=profile#>'{weapons,0}';
    if (unit.status='active' and unit.current_kp>0 and unit.q is not null and unit.r is not null and
       unit.movement_max>0 and unit.movement_remaining between unit.movement_max/2.0 and unit.movement_max
       and not coalesce(unit.flying,false) and public.alea_footprint_shape(unit.state,unit.name_snapshot)='single'
       and (unit.state-array['smi','initiative_rank','initiative_roll','initiative_total','attack_profile','race_name','gender'])='{}'::jsonb
       and (unit.state->>'initiative_rank')::int>0 and coalesce(unit.state->>'race_name','Människa')='Människa'
       and coalesce(unit.state->>'gender','Man')='Man'
       and jsonb_array_length(profile->'weapons')=1 and profile-'weapons'='{}'::jsonb
       and w-array['name','fv','damage']='{}'::jsonb and w->>'damage'='1T4'
       and w->>'name' ~ '^[[:alpha:]ÅÄÖåäö ]{1,60}$' and jsonb_typeof(w->'fv')='number'
       and (w->>'fv')::int between 1 and 19) is not true then raise exception 'Profil';end if;
  end loop;
  -- Resolve both sides with one rule implementation. The GM may only
  -- answer the specific outstanding attack made by the trial character.
  if defending then
    acting:=foe; other_actor:=hero;
  else
    acting:=hero; other_actor:=foe;
  end if;
  w:=acting.state#>'{attack_profile,weapons,0}'; skill:=(w->>'fv')::int; label:=w->>'name';
  if item is distinct from (case when defending then 'weapon:npc-weapon-0' when choice='attack' then label else 'weapon:'||label end)
    then raise exception 'Val';end if;
  if defending then
    select * into strict incoming from public.combat_actions a where a.id=reaction and a.combat_id=f and a.campaign_id=i.campaign_id
      and a.combatant_id=opponent and a.target_combatant_id=actor and a.action_type='attack' and a.status='resolved'
      and a.round_number=i.round_number and a.slot_key='primary' and a.player_visible and a.created_by=player_uid
      and a.result @> '{"success":true,"attack_mode":"melee","awaiting_parry":true,"hit_resolved":false,"rule_engine":"expert_skill"}'
      and a.result->>'resolution_id'=reaction::text and a.result->>'parry_decision' is null
      and a.result->>'weapon_key'=hero.state#>>'{attack_profile,weapons,0,name}';
  elsif choice='parry' then
    select * into strict incoming from public.combat_actions a where a.id=reaction and a.combat_id=f and a.campaign_id=i.campaign_id
      and a.combatant_id=opponent and a.target_combatant_id=actor and a.action_type='attack' and a.status='resolved'
      and a.round_number=i.round_number and a.slot_key='primary' and a.player_visible and
      a.result @> '{"success":true,"attack_mode":"melee","awaiting_parry":true,"hit_resolved":false,"weapon_key":"npc-weapon-0"}'
      and a.result->>'parry_decision' is null and a.result->>'weapon_name'=foe.state#>>'{attack_profile,weapons,0,name}';
  end if;

  checked:=clock_timestamp();
  answer:=private.kandra_expert(skill,1+floor(random()*20)::int,1+floor(random()*20)::int);
  outcome:=answer->>'outcome';hit:=(answer->>'success')::boolean;
  cue:=jsonb_build_object('kind',case when choice='attack' then 'melee' else 'parry' end,
    'stage','result','faces',jsonb_build_array(jsonb_build_array(20,answer->'roll')),
    'confirmation',false,'checkFace',answer->'confirmation_roll','outcome',outcome,'trialRoll',act);
  if choice='attack' then
    full_hit:=outcome in ('special','perfect');
    source_info:=jsonb_build_object('mode','auto','label','Attack','action_key','attack','weapon_id',null,'weapon_key',label,'weapon_name',label);
    result_info:=answer||jsonb_build_object('resolution_id',act,'attack_mode','melee','weapon_class','melee',
      'weapon_key',label,'weapon_name',label,'damage_mode',case when full_hit then 'full' else 'roll' end,
      'full_damage',full_hit,'rule_engine','expert_skill','hit_resolved',not hit and outcome<>'fumble',
      'awaiting_parry',hit,'trial_fumble_pending',outcome='fumble');
    message_text:=acting.name_snapshot||' attackerar '||other_actor.name_snapshot||' med '||label||' · närstrid';
  else
    source_info:=jsonb_build_object('mode','reaction','label','Parera','action_key','parry','parry_key',item,'parry_kind','weapon',
      'parry_name',label,'reaction_to_action_id',reaction,'attacker_id',opponent);
    result_info:=answer||jsonb_build_object('item_key',item,'item_name',label,'item_kind','weapon','reaction_to_action_id',reaction);
    late:=incoming.result||jsonb_build_object('awaiting_parry',false,'hit_resolved',true,'parry_action_id',act,
       'parry_decision',case when hit then 'parried' else 'failed' end,'parry',result_info-'reaction_to_action_id');
    if not hit then
      loc_die:=1+floor(random()*10)::int;
      loc:=jsonb_build_object('profile','humanoid','figure_profile','humanoid_male','race','Människa','gender','Man',
        'table','B','table_label','Försvarad närstrid','die','1T10','roll',loc_die,'key',limb_keys[loc_die],
        'label',limb_labels[loc_die],'defense_mode','parry_failed');
      full_hit:=coalesce((incoming.result->>'full_damage')::boolean,false);
      amount:=case when full_hit then 4 else 1+floor(random()*4)::int end;
      remaining:=greatest(0,acting.current_kp-amount);
      damage:=jsonb_build_object('spell_damage',false,'weapon_formula','1T4','weapon_damage_value',amount,
        'damage_rolls',jsonb_build_array(jsonb_build_object('kind','weapon','qty',1,'sides',4,'faces',jsonb_build_array(amount))),
        'damage_bonus','Ingen','damage_bonus_value',0,'gross_damage',amount,'armor_absorption',0,'armor_original_absorption',0,
        'armor_names','[]'::jsonb,'armor_uncovered',false,'armor_ignored',incoming.result->>'outcome'='perfect',
        'protection_names','[]'::jsonb,'effect_protection',0,'net_damage',amount,'kp_before',acting.current_kp,'kp_after',remaining,
        'full_damage',full_hit,'hit_location',loc,'defeated',remaining=0);
      late:=late||jsonb_build_object('damage',damage,'hit_location',loc);
      update public.combatants set current_kp=remaining,status=case when remaining=0 then 'dead' else status end,
        updated_at=clock_timestamp() where id=actor and combat_id=f and current_kp=acting.current_kp;
      if not found then raise exception 'KP';end if;
      insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,target_id,event_type,message,details,player_visible)
        values(f,i.campaign_id,i.round_number,'damage',opponent,actor,case when remaining=0 then 'defeated' else 'damage' end,
         other_actor.name_snapshot||' träffar '||(loc->>'label')||' · '||amount||' KP skada på '||acting.name_snapshot,damage,true) returning id into loss_id;
      cue:=cue||jsonb_build_object('bodyFace',loc_die,'bodyKey',limb_keys[loc_die],'damageFace',amount,'fullDamage',full_hit);
    end if;
    update public.combat_actions set result=late,updated_at=clock_timestamp() where id=reaction and combat_id=f;
    message_text:=acting.name_snapshot||' parerar med '||label;
  end if;
  message_text:=message_text||' · T20 '||(answer->>'roll')||coalesce(' / kontroll '||(answer->>'confirmation_roll'),'')||
    ' mot FV '||skill||' · '||case outcome when 'perfect' then 'PERFEKT' when 'special' then 'SÄRSKILT SLAG'
      when 'success' then 'LYCKAT SLAG' when 'fumble' then 'FUMMELSLAG' else 'MISSLYCKAT SLAG' end||
    case when choice='attack' and hit then ' · inväntar parering' when choice='attack' and outcome='fumble'
      then ' · pausa provet för SL:s fummeltabell' when choice<>'attack' and hit then ' · attacken stoppas' else '' end;
  insert into public.combat_actions(id,combat_id,campaign_id,combatant_id,round_number,phase,action_type,slot_key,
    source_data,target_combatant_id,status,sequence,result,player_visible,created_by)
    values(act,f,i.campaign_id,actor,i.round_number,case when choice='attack' then 'movement' else 'reaction' end,
      case when defending then 'parry' else choice end,'primary',source_info,opponent,'resolved',(acting.state->>'initiative_rank')::int-1,result_info,true,viewer);
  insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,target_id,event_type,message,details,player_visible)
    values(f,i.campaign_id,i.round_number,case when choice='attack' then 'attack' else 'reaction' end,actor,opponent,
      case when defending then 'parry' else choice end,message_text,result_info,true);
  perform private.adventure_emit(f,actor,opponent,'dice',cue);
  update private.kandra_step_trials set receipts=receipts||jsonb_build_object(request_id::text,fingerprint)
    where fight=f and expires>clock_timestamp();
  if not found then raise exception 'Tid';end if;
  next_turn:=private.adventure_player_turn(f,'state','{}');
  written:=clock_timestamp();
  -- Only newly constructed fields for the two verified participants.
  -- No raw rows, roster, remaining HP, campaign notes or GM-only data.
  change:=jsonb_build_object('fight',f,'round',i.round_number,'active',i.active_actor_id,
     'before',version,'version',next_turn->'version','board',next_turn->'board',
     'actor',actor,'target',opponent,'reaction',reaction,'lossId',loss_id,
     'q',acting.q,'r',acting.r,'x',other_actor.q,'y',other_actor.r,
     'sequence',(acting.state->>'initiative_rank')::int-1,'cue',cue,
     'source',source_info,'result',result_info,
     'next',case when defending then 'resume' when choice='parry' then 'end'
                 when hit then 'defend' else 'observe' end);
  recipient:=case when defending then player_uid else gm_uid end;
  if defending or exists(select from public.campaign_members where campaign_id=i.campaign_id and user_id=recipient and role='gm') then
    begin
      perform realtime.send(change,'kandra-decision','alea-cues:'||f||':'||recipient,true);
      perform set_config('realtime.topic',coalesce(previous_topic,''),true);
    exception when others then
      -- A dropped hint must not cancel an otherwise valid roll.
      raise warning 'Kandra receipt unavailable (%)',sqlstate;
    end;
  end if;
  sent:=clock_timestamp();
  return jsonb_build_object('timingMs',jsonb_build_object(
    'accessAndLocks',round(extract(epoch from locked-started)*1000,2),
    'checks',round(extract(epoch from checked-locked)*1000,2),
    'action',round(extract(epoch from written-checked)*1000,2),
    'delivery',round(extract(epoch from sent-written)*1000,2)),
    'id',request_id,'repeated',false,'cue',cue,'actor',actor,'target',opponent,
    'turn',next_turn)||case when defending then jsonb_build_object('change',change) else '{}'::jsonb end;
exception when others then
  raise exception 'Slaget kunde inte bekräftas. Kontrollera provstridens tur, mål och historik.' using errcode='42501';
end $decision$;
create function public.kandra_decide(f uuid,actor uuid,opponent uuid,request_id uuid,
  version text,choice text,item text,reaction uuid) returns jsonb language sql security invoker set search_path='' as $$
 select private.kandra_decide(f,actor,opponent,request_id,version,choice,item,reaction)
$$;
revoke all on function private.kandra_decide(uuid,uuid,uuid,uuid,text,text,text,uuid),
 public.kandra_decide(uuid,uuid,uuid,uuid,text,text,text,uuid) from public,anon,authenticated;
grant execute on function private.kandra_decide(uuid,uuid,uuid,uuid,text,text,text,uuid),
 public.kandra_decide(uuid,uuid,uuid,uuid,text,text,text,uuid) to authenticated;
notify pgrst,'reload schema';
