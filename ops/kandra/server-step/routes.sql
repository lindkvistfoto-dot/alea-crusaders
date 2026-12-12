-- Optional extension to the isolated, time-limited DEV fixture. One transaction.
-- No data rewrite or change to the original one-step and production RPCs.
select kandra.assert_dev(kandra.campaign());
do $guard$
begin
  if (select md5(prosrc) from pg_proc where oid=
      'private.kandra_step(uuid,uuid,uuid,text,int,int,int,int,int)'::regprocedure)
      is distinct from 'ab7809e8d871c25246933f71d86d77ca'
    or exists(select from private.kandra_step_trials where expires>clock_timestamp()) then
    raise exception 'Oväntad version eller pågående prov.';
  end if;
end $guard$;

-- Same edge predicates as adventure_movement_edges on a fully revealed board.
-- Return no occupant information. The second ring never expands a third.
create function private.kandra_nearby(f uuid, actor uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $near$
declare c public.combatants; m public.campaign_maps; g private.air_ground; result jsonb;
begin
  if auth.uid() is distinct from kandra.id('user-magiker') or private.adventure_live_access(f) is not true then
    raise exception 'Inget prov.';
  end if;
  select a.* into strict c
    from private.kandra_step_trials t join public.combat_instances i on i.id=t.fight and i.campaign_id=t.campaign
    join public.campaigns p on p.id=t.campaign
    join public.combatants a on a.combat_id=f and a.campaign_id=t.campaign
    where t.fight=f and t.expires>clock_timestamp() and t.campaign<>kandra.campaign()
      and p.created_by=kandra.id('user-sl') and p.name like 'Kandra · isolerat tidsprov %'
      and i.status='active' and i.phase='movement' and i.settings->>'origin'='adventure'
      and i.active_actor_id=actor and a.id=actor and a.status='active' and not coalesce(a.flying,false)
      and public.alea_footprint_shape(a.state,a.name_snapshot)='single'
      and exists(select from private.turn_roster(f,auth.uid()) r where r.id=a.id and r.owned);
  select m1.* into strict m from public.campaign_maps m1 join public.combat_instances i on i.map_id=m1.id
    where i.id=f and m1.campaign_id=c.campaign_id and m1.player_visible and m1.fully_revealed;
  g=private.air_ground_for(m);
  with candidates as (
    select x,y,x+u nx,y+v ny from generate_series(c.q-2,c.q+2) x
      cross join generate_series(c.r-2,c.r+2) y
      cross join (values(1,0),(0,1),(1,-1)) d(u,v)
    where greatest(abs(x-c.q),abs(y-c.r),abs(x+y-c.q-c.r))<=1
       or greatest(abs(x+u-c.q),abs(y+v-c.r),abs(x+y+u+v-c.q-c.r))<=1
  )
  select coalesce(jsonb_agg(jsonb_build_array(x,y,nx,ny)),'[]') into result from candidates
   where private.air_edge(g,x,y,x,y) and private.air_edge(g,x,y,nx,ny);
  return jsonb_build_object('actor',c.id,'q',c.q,'r',c.r,'edges',result);
exception when others then
  raise exception 'Kunde inte förbereda närliggande steg.' using errcode='42501';
end $near$;

create function private.kandra_route(f uuid, actor uuid, request_id uuid, version text,
  origin_q integer, origin_r integer, destination_q integer, destination_r integer, expected_cost integer,
  via_q integer, via_r integer)
returns jsonb language plpgsql security definer set search_path='' set plan_cache_mode='force_generic_plan' as $step$
declare
  reused boolean:=false; timings jsonb;
  started timestamptz:=clock_timestamp(); locked timestamptz; checked timestamptz; allowed timestamptz;
  mapped timestamptz; priced timestamptz; saved timestamptz; emitted timestamptz;
  second_leg boolean:=via_q is not null;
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
  fingerprint:=jsonb_build_array('route',viewer,actor,version,origin_q,origin_r,via_q,via_r,
                                 destination_q,destination_r,expected_cost);
  receipt:=trial.receipts->request_id::text;
  if receipt is not null then
    if receipt is distinct from fingerprint then raise exception 'Ändrat anrop.';end if;
    return jsonb_build_object('id',request_id,'repeated',true);
  end if;
  if (turn_state->>'version'=version and turn_state->'busy'='false'::jsonb
      and i.phase='movement' and i.active_actor_id=actor and i.active_responder_id is null
      and c.status='active' and c.current_kp>0 and (c.q,c.r)=(origin_q,origin_r)
      and c.movement_remaining>0 and c.movement_remaining<=c.movement_max
      and expected_cost between 1 and 4 and not coalesce(c.flying,false)
      and public.alea_footprint_shape(c.state,c.name_snapshot)='single'
      and origin_q is not null and origin_r is not null
      and destination_q is not null and destination_r is not null
      and (origin_q,origin_r)<>(destination_q,destination_r)
      and second_leg=(via_r is not null)
      and (not second_leg or greatest(abs(via_q-origin_q),abs(via_r-origin_r),
             abs(via_q-origin_q+via_r-origin_r))=1)
      and greatest(abs(destination_q-coalesce(via_q,origin_q)),abs(destination_r-coalesce(via_r,origin_r)),
             abs(destination_q-coalesce(via_q,origin_q)+destination_r-coalesce(via_r,origin_r)))=1) is not true then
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
  path:=jsonb_build_array(jsonb_build_array(origin_q,origin_r));
  if second_leg then path:=path||jsonb_build_array(jsonb_build_array(via_q,via_r));end if;
  path:=path||jsonb_build_array(jsonb_build_array(destination_q,destination_r));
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
    if (second_leg and private.air_edge(trial.ground,origin_q,origin_r,via_q,via_r) is not true)
       or private.air_edge(trial.ground,coalesce(via_q,origin_q),coalesce(via_r,origin_r),
                            destination_q,destination_r) is not true then
      raise exception 'Ogiltigt steg.';
    end if;
  else
    perform private.icarus_path(m,fig,c,path-0);
  end if;
  mapped:=clock_timestamp();
  price:=case when second_leg then private.icarus_step(c,i.round_number,via_q,via_r,false) else 0 end;
  price:=price+private.icarus_step(c,i.round_number,destination_q,destination_r,false);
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
  -- Only fields already available to this owner. Duplicates never return a stale position.
  turn_state:=private.adventure_player_turn(f,'state','{}');
  return jsonb_build_object('id',request_id,'repeated',false,'turn',turn_state,
    'actor',actor,'q',destination_q,'r',destination_r,'remaining',c.movement_remaining-price,
    'revision',(select revision from public.adventure_live_signals where encounter_id=f));
exception when others then
  -- No terrain, hidden actors, trigger details or database diagnostics.
  raise exception 'Steget kunde inte bekräftas. Kontrollera kartan och turen.' using errcode='42501';
end $step$;

create function public.kandra_nearby(f uuid,actor uuid) returns jsonb
language sql security invoker set search_path='' as $$
 select private.kandra_nearby(f,actor)
$$;
create function public.kandra_route(f uuid, actor uuid, request_id uuid, version text,
  origin_q integer, origin_r integer, destination_q integer, destination_r integer, expected_cost integer,
  via_q integer, via_r integer) returns jsonb language sql security invoker set search_path='' as $$
 select private.kandra_route(f,actor,request_id,version,origin_q,origin_r,destination_q,destination_r,
                              expected_cost,via_q,via_r)
$$;
revoke all on function private.kandra_nearby(uuid,uuid),public.kandra_nearby(uuid,uuid),
 private.kandra_route(uuid,uuid,uuid,text,int,int,int,int,int,int,int),
 public.kandra_route(uuid,uuid,uuid,text,int,int,int,int,int,int,int) from public,anon,authenticated;
grant execute on function private.kandra_nearby(uuid,uuid),public.kandra_nearby(uuid,uuid),
 private.kandra_route(uuid,uuid,uuid,text,int,int,int,int,int,int,int),
 public.kandra_route(uuid,uuid,uuid,text,int,int,int,int,int,int,int) to authenticated;
notify pgrst,'reload schema';
