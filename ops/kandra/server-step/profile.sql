-- Install after install.sql or upgrade the initial disabled DEV trial.
-- The operator must run the whole file in one transaction.
select kandra.assert_dev(kandra.campaign());
do $guard$
begin
  if (select md5(prosrc) from pg_proc where oid=
      'private.kandra_step(uuid,uuid,uuid,text,int,int,int,int,int)'::regprocedure)
      is distinct from 'bded6166a24a23b173d6d797b2a1545e'
    or exists(select from private.kandra_step_trials where expires>clock_timestamp()) then
    raise exception 'Oväntad version eller pågående prov.';
  end if;
end $guard$;
alter table private.kandra_step_trials add column ground_key jsonb, add column ground private.air_ground,
  add column samples jsonb not null default '[]';

create or replace function private.kandra_step(f uuid, actor uuid, request_id uuid, version text,
  origin_q integer, origin_r integer, destination_q integer, destination_r integer, expected_cost integer)
returns jsonb language plpgsql security definer set search_path='' set plan_cache_mode='force_generic_plan' as $step$
declare
  reused boolean:=false; timings jsonb;
  started timestamptz:=clock_timestamp(); locked timestamptz; checked timestamptz; allowed timestamptz;
  mapped timestamptz; priced timestamptz; saved timestamptz; emitted timestamptz;
  viewer uuid:=auth.uid(); trial private.kandra_step_trials; i public.combat_instances;
  c public.combatants; m public.campaign_maps; fig public.adventure_map_figures;
  path jsonb; price integer; fingerprint jsonb; receipt jsonb; turn_state jsonb;
begin
  if viewer is distinct from kandra.id('user-magiker') or request_id is null or
     version is null or length(version)<>32 or f is null or actor is null then
    raise exception 'Steget är inte tillgängligt.' using errcode='42501';
  end if;
  -- Serialise with send, claim and finish, including requests from old tabs.
  perform pg_advisory_xact_lock(hashtextextended(f::text,418));
  select * into trial from private.kandra_step_trials where fight=f and expires>clock_timestamp() for update;
  if not found or trial.campaign=kandra.campaign() or not exists(
    select from public.campaigns p where p.id=trial.campaign and p.created_by=kandra.id('user-sl')
      and p.name like 'Kandra · isolerat tidsprov %'
  ) then raise exception 'Provstriden är inte aktiv.' using errcode='42501';end if;

  -- Match the combatant -> encounter lock order of the normal movement RPC.
  select * into strict c from public.combatants where id=actor and combat_id=f and campaign_id=trial.campaign for update;
  select * into strict i from public.combat_instances where id=f and campaign_id=trial.campaign
    and status='active' and settings->>'origin'='adventure' for update;
  select * into strict m from public.campaign_maps where id=i.map_id and campaign_id=i.campaign_id
    and player_visible and fully_revealed for share;
  perform 1 from public.game_sessions where id=i.session_id and campaign_id=i.campaign_id and status='active' for share;
  if not found then raise exception 'Inaktivt spelmöte.';end if;
  perform 1 from public.characters pc join public.campaign_members cm
    on cm.campaign_id=pc.campaign_id and cm.user_id=pc.owner_id and cm.role='player'
    where pc.id=c.source_id and pc.campaign_id=i.campaign_id and pc.owner_id=viewer
    and pc.is_npc is not true and c.source_type='character' for share of pc,cm;
  if not found then raise exception 'Inte din rollperson.' using errcode='42501';end if;
  locked:=clock_timestamp();
  turn_state:=private.adventure_player_turn(f,'state','{}');
  if (turn_state->'owned' ? actor::text) is not true then
    raise exception 'Steget är inte tillgängligt.' using errcode='42501';
  end if;
  checked:=clock_timestamp();
  fingerprint:=jsonb_build_array(viewer,actor,version,origin_q,origin_r,destination_q,destination_r,expected_cost);
  receipt:=trial.receipts->request_id::text;
  if receipt is not null then
    if receipt is distinct from fingerprint then raise exception 'Ändrat anrop.';end if;
    return jsonb_build_object('id',request_id,'repeated',true);
  end if;
  if (turn_state->>'version'=version and turn_state->'busy'='false'::jsonb
      and i.phase='movement' and i.active_actor_id=actor and i.active_responder_id is null
      and c.status='active' and c.current_kp>0 and (c.q,c.r)=(origin_q,origin_r)
      and c.movement_remaining>0 and c.movement_remaining<=c.movement_max
      and expected_cost in (1,2) and not coalesce(c.flying,false)
      and public.alea_footprint_shape(c.state,c.name_snapshot)='single'
      and greatest(abs(destination_q-origin_q),abs(destination_r-origin_r),
                   abs(destination_q-origin_q+destination_r-origin_r))=1
      and destination_q is not null and destination_r is not null) is not true then
    raise exception 'Kontrollera turen och välj ett nytt steg.';
  end if;

  -- The pilot never resolves a reaction, starts a turn without its undo
  -- snapshot, enters an effect, triggers a secret event or consumes an action.
  if (c.movement_remaining=c.movement_max and not coalesce(
      (i.settings->'turn_undo_current') @> jsonb_build_object('actor_id',actor,'combat_id',f,
        'round_number',i.round_number,'turn_start',true),false))
    or exists(select from public.combat_actions where combat_id=f and status<>'cancelled'
      and (round_number=i.round_number or status in ('planned','pending')))
    or exists(select from public.combatant_effects where combat_id=f and combatant_id=actor and status='active')
    or exists(select from public.combat_area_effects where combat_id=f and status='active')
    or exists(select from public.combat_log where combat_id=f and event_type='gm_hex_trigger'
      and details->>'trigger_status'='armed')
    then raise exception 'Använd ordinarie spelväg.';end if;

  if i.settings->>'position_scope' is distinct from 'battle' then
    select * into strict fig from public.adventure_map_figures where id::text=c.source_instance_key
      and campaign_id=i.campaign_id and map_id=i.map_id and session_id=i.session_id
      and player_visible and (q,r)=(c.q,c.r) for update;
  end if;
  path:=jsonb_build_array(jsonb_build_array(origin_q,origin_r),jsonb_build_array(destination_q,destination_r));
  if private.adventure_motion_visible(f,actor,path) is not true then raise exception 'Ogiltigt steg.';end if;
  allowed:=clock_timestamp();
  -- A single grounded hex has no offsets. On a battle-only board there
  -- is no shared figure or published-place overlay for icarus_path to test.
  -- Reuse only the static mask. Never trust a client or cache occupancy.
  if i.settings->>'position_scope'='battle' and trial.ground_key is not null
     and trial.ground_key=jsonb_build_array(m.id,m.width,m.height,m.pixels_per_meter,
       (select configuration from public.campaign_map_academy where map_id=m.id))
     and not exists(select from public.campaign_map_objects where map_id=m.id and movement_blocking) then
    reused:=true;
    if private.air_edge(trial.ground,origin_q,origin_r,destination_q,destination_r) is not true then
      raise exception 'Ogiltigt steg.';
    end if;
  else
    perform private.icarus_path(m,fig,c,path-0);
  end if;
  mapped:=clock_timestamp();
  price:=private.icarus_step(c,i.round_number,destination_q,destination_r,false);
  if price is distinct from expected_cost or c.movement_remaining<price
    or c.movement_max-c.movement_remaining+price>floor(c.movement_max/2.0) then
    raise exception 'Steget ryms inte i halv förflyttning.';
  end if;

  priced:=clock_timestamp();
  -- Normal follow trigger updates the figure. The existing private event
  -- stream owns visibility, push delivery and ordered recovery.
  perform set_config('alea.adventure_path_actor',actor::text,true);
  update public.combatants set q=destination_q,r=destination_r,
    movement_remaining=movement_remaining-price,updated_at=now() where id=actor;
  perform set_config('alea.adventure_path_actor','',true);
  update public.combat_instances set updated_at=clock_timestamp() where id=f;
  if private.adventure_motion_visible(f,actor,path) is not true then raise exception 'Ogiltigt steg.';end if;
  saved:=clock_timestamp();
  perform private.adventure_emit(f,actor,null,'move',path);
  emitted:=clock_timestamp();
  -- Private operator measurements only. No timing data goes to a player.
  -- Keep one session of phase durations, never the map or any hidden actors.
  timings:=jsonb_build_object('at',started,'cached',reused,
    'connection',left(md5(f::text||':'||pg_backend_pid()::text),10),'ms',jsonb_build_array(
    round(extract(epoch from locked-started)*1000,2),
    round(extract(epoch from checked-locked)*1000,2),
    round(extract(epoch from allowed-checked)*1000,2),
    round(extract(epoch from mapped-allowed)*1000,2),
    round(extract(epoch from priced-mapped)*1000,2),
    round(extract(epoch from saved-priced)*1000,2),
    round(extract(epoch from emitted-saved)*1000,2),
    round(extract(epoch from emitted-started)*1000,2)
  ));
  update private.kandra_step_trials set
    samples=(case when jsonb_array_length(samples)>=64 then samples-0 else samples end)||jsonb_build_array(timings),
    receipts=receipts||jsonb_build_object(request_id::text,fingerprint)
    where fight=f and expires>clock_timestamp();
  if not found then raise exception 'Provstriden har löpt ut.';end if;
  return jsonb_build_object('id',request_id,'repeated',false);
exception when others then
  -- No terrain, hidden actors, trigger details or database diagnostics.
  raise exception 'Steget kunde inte bekräftas. Kontrollera kartan och turen.' using errcode='42501';
end $step$;
