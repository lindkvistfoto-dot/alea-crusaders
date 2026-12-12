-- Optional operator extension. Only in DEV, after routes.sql, in one transaction.
select kandra.assert_dev(kandra.campaign());
do $guard$
begin
  if to_regprocedure('private.kandra_route(uuid,uuid,uuid,text,int,int,int,int,int,int,int)') is null
     or exists(select from private.kandra_step_trials where expires>clock_timestamp()) then
    raise exception 'Fel version eller aktivt tidsprov.';
  end if;
end $guard$;

-- One locked handoff or round on the training floor. No client supplies a
-- snapshot, log contents or a dice result. A declined handoff writes nothing.
create or replace function private.kandra_end_turn(f uuid, actor uuid, request_id uuid, version text)
returns jsonb language plpgsql security definer set search_path=''
  set plan_cache_mode='force_generic_plan' as $handoff$
declare
  -- DEV timing stays on the initiating HTTP reply. Never include it in
  -- broadcasts, stored game data, duplicate receipts or declined requests.
  started timestamptz:=clock_timestamp(); locked timestamptz; checked timestamptz;
  written timestamptz; sent timestamptz;
  viewer uuid:=auth.uid(); trial private.kandra_step_trials; i public.combat_instances;
  c public.combatants; nxt public.combatants; prev jsonb; current_turn jsonb;
  player_uid uuid:=kandra.id('user-magiker'); gm_uid uuid:=kandra.id('user-sl');
  advance boolean:=viewer=gm_uid; solo boolean:=false; fallen uuid;
  previous_topic text:=current_setting('realtime.topic',true);
  turn_state jsonb; change jsonb; recipient uuid; hero public.combatants;
  next_round int; results jsonb; next_order jsonb;
  fingerprint jsonb; ordered uuid[]; idx integer; checkpoint jsonb; history jsonb;
  fallback jsonb:=jsonb_build_object('id',request_id,'fallback',true);
begin
  if viewer is null or viewer not in (player_uid,gm_uid) or request_id is null
     or actor is null or version is null or length(version)<>32 or f is null then raise exception 'Behörighet';end if;
  perform pg_advisory_xact_lock(hashtextextended(f::text,418));
  select * into strict trial from private.kandra_step_trials where fight=f and expires>clock_timestamp() for update;
  if trial.campaign=kandra.campaign() or not exists(select from public.campaigns p
     where p.id=trial.campaign and p.created_by=kandra.id('user-sl') and p.name like 'Kandra · isolerat tidsprov %')
     or private.adventure_live_access(f) is not true then raise exception 'Prov';end if;
  perform 1 from public.combatants where combat_id=f order by id for update;
  select * into strict c from public.combatants where id=actor and campaign_id=trial.campaign
    and combat_id=f and source_type=case when advance then 'monster' else 'character' end;
  select * into strict i from public.combat_instances where id=f and campaign_id=trial.campaign
    and status='active' and settings->>'origin'='adventure' for update;
  if advance then
    perform 1 from public.campaign_members where user_id=viewer and campaign_id=trial.campaign and role='gm' for share;
    if not found then raise exception 'SL';end if;
    select * into strict hero from public.combatants where combat_id=f and campaign_id=trial.campaign
      and source_type='character' and visible_to_players and status='active' and current_kp>0;
  else hero:=c;
  end if;
  perform 1 from public.characters pc join public.campaign_members cm
    on cm.campaign_id=pc.campaign_id and cm.user_id=pc.owner_id and cm.role='player'
    where pc.id=hero.source_id and pc.campaign_id=trial.campaign and pc.owner_id=player_uid
      and pc.is_npc is not true for share of pc,cm;
  if not found then raise exception 'Ägare';end if;
  perform 1 from public.game_sessions where id=i.session_id and campaign_id=i.campaign_id and status='active' for share;
  if not found then raise exception 'Möte';end if;
  perform 1 from public.campaign_maps where id=i.map_id and campaign_id=i.campaign_id and player_visible and fully_revealed for share;
  if not found then raise exception 'Karta';end if;
  perform 1 from public.combat_actions where combat_id=f order by id for update;
  locked:=clock_timestamp();
  current_turn:=private.adventure_player_turn(f,'state','{}');
  if advance then
    if (select bool_or(r.id=hero.id and r.owned) and bool_or(r.id=actor)
        from private.turn_roster(f,player_uid) r) is not true then raise exception 'Figur';end if;
  elsif (current_turn->'owned' ? actor::text) is not true then raise exception 'Figur';end if;
  fingerprint:=jsonb_build_array('end',viewer,actor,version);
  if trial.receipts ? request_id::text then
    if trial.receipts->request_id::text is distinct from fingerprint then raise exception 'Begäran';end if;
    return jsonb_build_object('id',request_id,'repeated',true);
  end if;
  if (current_turn->>'version'=version and current_turn->'busy'='false'::jsonb
      and i.active_actor_id=actor and i.phase='movement' and i.active_responder_id is null
      and c.status='active' and c.current_kp>0 and c.visible_to_players) is not true then raise exception 'Tur';end if;
  -- Limit to the existing uncomplicated ground trial. Never skip a tick,
  -- pending reaction, target choice, spell or reinforcement.
  prev:=i.settings->'turn_undo_current';
  if i.settings->>'position_scope' is distinct from 'battle' or i.settings ? 'place_revision'
      or i.initiative->>'status' is distinct from 'resolved'
      or (prev @> jsonb_build_object('turn_start',true,'actor_id',actor,'combat_id',f,'round_number',i.round_number)) is not true
      or exists(select from public.combatant_effects where combat_id=f)
      or exists(select from public.combat_area_effects where combat_id=f)
      or exists(select from public.combatants where combat_id=f and (campaign_id<>trial.campaign or state ? 'summoning_action_id'))
      or exists(select from public.combat_actions a where a.combat_id=f and
        (a.status not in ('resolved','cancelled') or a.action_type not in ('attack','parry')
         or (a.status='resolved' and a.action_type='attack' and (a.result->>'hit_resolved') is distinct from 'true'))) then
    return fallback;
  end if;
  select array_agg(v.id order by v.n) into ordered from (
    select x.id::uuid id,x.n from jsonb_array_elements_text(i.initiative->'order') with ordinality x(id,n)
  ) v join public.combatants a on a.id=v.id and a.combat_id=f and a.campaign_id=trial.campaign
    where a.visible_to_players is not false and a.q is not null and a.r is not null
      and a.status not in ('dead','removed') and a.state->>'initiative_rank' is not null
      and a.state->>'in_reserve' is distinct from 'true';
  idx:=array_position(ordered,actor);
  if idx is null or cardinality(ordered)<>(select count(distinct value) from unnest(ordered) value) then
    return fallback;
  end if;
  next_round:=i.round_number;
  if not advance and ordered=array[hero.id] then
    -- Exact three-figure fixture only. If every enemy is down, preserve
    -- the normal GM decision to end combat or continue. Never signal why
    -- a scenario was declined, or include an unseen unit in the receipt.
    select a.id into fallen from public.combatants a where a.combat_id=f
      and a.visible_to_players and a.source_type='monster' and a.side='enemies'
      and a.status='dead' and a.current_kp=0 and a.state->>'in_reserve' is distinct from 'true';
    if fallen is null or (select count(*) from public.combatants where combat_id=f)<>3
       or not exists(select from public.combatants a where a.combat_id=f and not a.visible_to_players
         and a.source_type='monster' and a.side='enemies' and a.status='active' and a.current_kp>0
         and a.state->>'in_reserve' is distinct from 'true' and a.q is not null and a.r is not null)
       or not exists(select from public.campaign_members where campaign_id=i.campaign_id and user_id=gm_uid and role='gm')
       or (i.initiative->'order' in (to_jsonb(ordered),to_jsonb(array[hero.id,fallen]))) is not true
       or exists(select from public.combat_actions a where a.combat_id=f
         and (a.result->>'trial_fumble_pending'='true' or a.result->>'awaiting_parry'='true')) then
      return fallback;
    end if;
    solo:=true;
    advance:=true;
  end if;
  if advance then
    -- Fixed, empty training floor. Only the two participants in the
    -- authorised turn order roll. A hidden spectator remains untouched.
    if (not solo and (ordered is distinct from array[hero.id,c.id] or i.initiative->'order'<>to_jsonb(ordered)
           or (c.side='enemies' and c.state->>'smi'='5') is not true))
       or exists(select from public.combatants a where a.combat_id=f and a.visible_to_players
         and a.id is distinct from fallen and
         (not a.id=any(ordered) or a.status is distinct from 'active' or a.current_kp is null or a.current_kp<=0 or a.flying or
          a.movement_max is null or a.movement_max<1 or a.state->>'smi' is null or
          a.state-array['smi','initiative_rank','initiative_roll','initiative_total','attack_profile','race_name','gender']<>'{}'::jsonb))
       or (hero.side='heroes' and hero.state->>'smi'='18') is not true
       or exists(select from public.combat_hexes where combat_id=f)
       or exists(select from public.combat_battlefield_objects where combat_id=f)
       or exists(select from public.campaign_map_objects where map_id=i.map_id)
       or exists(select from public.combat_log where combat_id=f and event_type='gm_hex_trigger')
       or exists(select from public.campaign_map_academy where map_id=i.map_id and configuration is distinct from '{}'::jsonb)
       then return fallback;end if;
    next_round:=i.round_number+1;
    nxt:=hero;
  else
    if idx>=cardinality(ordered) then return fallback;end if;
    select * into strict nxt from public.combatants where combat_id=f and id=ordered[idx+1];
    if nxt.status<>'active' or not exists(select from private.turn_roster(f,viewer) r where r.id=nxt.id) then return fallback;end if;
  end if;
  checked:=clock_timestamp();
  insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,target_id,event_type,message,details,player_visible)
    values(f,trial.campaign,i.round_number,'movement',actor,null,'turn_end',c.name_snapshot||' avslutar draget'||
      case when advance then ' · SR '||i.round_number||' avslutad' else '' end,
      jsonb_build_object('next_actor_id',case when not advance then nxt.id end,'new_round',advance,'round_number',next_round),true);
  if advance then
    -- Same ordering and structured log as opening initiative. Materialise
    -- the dice once for both the event and the persisted undo checkpoint.
    with dice as materialized (
      select id,name_snapshot as name,(state->>'smi')::int as smi,1+floor(random()*10)::int as die,sort_order
        from public.combatants where combat_id=f and id=any(ordered) and visible_to_players
    ), ranked as (
      select id as combatant_id,name,smi,die,smi+die as total,
        row_number() over(order by smi+die desc,smi desc,sort_order,name,id) as rank from dice
    )
    select jsonb_agg(to_jsonb(ranked) order by rank),jsonb_agg(combatant_id order by rank)
      into results,next_order from ranked;
    if next_order is distinct from to_jsonb(ordered) then raise exception 'Initiativ';end if;
    i.initiative:=jsonb_build_object('formula','SMI+1T10','status','resolved','rolled_at',clock_timestamp(),
      'order',next_order,'results',results);
    update public.combatants a set sort_order=(roll_row.value->>'rank')::int-1,
      movement_remaining=a.movement_max,updated_at=clock_timestamp(),
      state=a.state||jsonb_build_object('initiative_rank',roll_row.value->'rank','initiative_roll',roll_row.value->'die','initiative_total',roll_row.value->'total')
      from jsonb_array_elements(results) roll_row where a.combat_id=f and a.id=(roll_row.value->>'combatant_id')::uuid;
    if solo then
      update public.combatants set state=state-array['initiative_rank','initiative_roll','initiative_total'],
        sort_order=1000+coalesce(sort_order,0),updated_at=clock_timestamp()
        where combat_id=f and id=fallen and state ?| array['initiative_rank','initiative_roll','initiative_total'];
    end if;
    insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,event_type,message,details,player_visible)
      select f,trial.campaign,next_round,'initiative',(roll_row.value->>'combatant_id')::uuid,'initiative',
        '#'||(roll_row.value->>'rank')||' '||(roll_row.value->>'name')||' · SMI '||(roll_row.value->>'smi')||' + T10 '||(roll_row.value->>'die')||' = '||(roll_row.value->>'total'),
        (roll_row.value-'name'-'combatant_id')||'{"formula":"SMI+1T10"}'::jsonb,true from jsonb_array_elements(results) roll_row;
  end if;

  -- Mirror the version 2 undo projection. Never return private state in an RPC.
  select coalesce(jsonb_agg(to_jsonb(a)-'created_at'-'updated_at' order by a.round_number desc,a.sequence,a.id),'[]'::jsonb)
    into history from public.combat_actions a where a.combat_id=f
    and (a.round_number>=greatest(1,next_round-1) or
      (a.action_type='parry' and a.status='resolved' and a.result#>>'{shield_durability,destroyed}'='true'));
  checkpoint:=jsonb_build_object('version',2,'turn_start',true,'captured_at',clock_timestamp(),'combat_id',f,
    'actor_id',nxt.id,'actor_name',nxt.name_snapshot,'round_number',next_round,'phase','movement',
    'active_actor_id',nxt.id,'active_responder_id',null,'initiative',i.initiative,'area_effects','[]'::jsonb,
    'combatants',(select jsonb_agg(jsonb_build_object('id',a.id,'q',a.q,'r',a.r,'flying',a.flying,
       'visible_to_players',a.visible_to_players,'current_kp',a.current_kp,'current_psy',a.current_psy,
       'movement_remaining',a.movement_remaining,'status',a.status,'action_plan',coalesce(a.action_plan,'[]'::jsonb),
       'state',a.state) order by a.sort_order,a.id) from public.combatants a where a.combat_id=f),
    'actions',history,'log_max_id',(select coalesce(max(id),0) from public.combat_log where combat_id=f),
    'area_event_max_id',(select coalesce(max(id),0) from public.combat_area_events where combat_id=f));
  update public.combat_instances set active_actor_id=nxt.id,round_number=next_round,initiative=i.initiative,updated_at=clock_timestamp(),
    settings=i.settings||jsonb_build_object('turn_undo_last',prev,'turn_undo_current',checkpoint) where id=f;
  update private.kandra_step_trials set receipts=receipts||jsonb_build_object(request_id::text,fingerprint)
    where fight=f and expires>clock_timestamp();
  if not found then raise exception 'Tid';end if;
  turn_state:=private.adventure_player_turn(f,'state','{}');
  written:=clock_timestamp();
  -- Never send a GM snapshot, actor names, positions, action history or
  -- ownership. The receiving client must already have the exact prior turn.
  change:=jsonb_build_object('fight',f,'previous',actor,'active',nxt.id,'round',next_round,
    'before',version,'version',turn_state->'version','board',turn_state->'board',
    'dice',(select jsonb_agg(roll_row.value-'name' order by (roll_row.value->>'rank')::int) from jsonb_array_elements(results) roll_row));
  recipient:=case when viewer=gm_uid then player_uid else gm_uid end;
  if viewer=gm_uid or exists(select from public.campaign_members where campaign_id=i.campaign_id and user_id=recipient and role='gm') then
    begin
      perform realtime.send(change,'kandra-round','alea-cues:'||f||':'||recipient,true);
      perform set_config('realtime.topic',coalesce(previous_topic,''),true);
    exception when others then
      raise warning 'Kandra round receipt unavailable (%)',sqlstate;
    end;
  end if;
  -- The private change can beat the initiator's HTTP response. Bind this
  -- copy to its exact request. Never send the request ID to another user.
  if advance then
    begin
      perform realtime.send(change||jsonb_build_object('request',request_id),'kandra-round','alea-cues:'||f||':'||viewer,true);
      perform set_config('realtime.topic',coalesce(previous_topic,''),true);
    exception when others then
      raise warning 'Kandra initiator receipt unavailable (%)',sqlstate;
    end;
  end if;
  sent:=clock_timestamp();
  return jsonb_build_object('timingMs',jsonb_build_object(
    'accessAndLocks',round(extract(epoch from locked-started)*1000,2),
    'checks',round(extract(epoch from checked-locked)*1000,2),
    'action',round(extract(epoch from written-checked)*1000,2),
    'delivery',round(extract(epoch from sent-written)*1000,2)),
    'id',request_id,'repeated',false,'turn',turn_state)||
    case when advance then jsonb_build_object('change',change) else '{}'::jsonb end;
exception when others then
  raise exception 'Turbytet kunde inte bekräftas. Kontrollera striden.' using errcode='42501';
end $handoff$;
create function public.kandra_end_turn(f uuid,actor uuid,request_id uuid,version text)
returns jsonb language sql security invoker set search_path='' as $$
 select private.kandra_end_turn(f,actor,request_id,version)
$$;
revoke all on function private.kandra_end_turn(uuid,uuid,uuid,text), public.kandra_end_turn(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function private.kandra_end_turn(uuid,uuid,uuid,text), public.kandra_end_turn(uuid,uuid,uuid,text) to authenticated;
notify pgrst,'reload schema';
