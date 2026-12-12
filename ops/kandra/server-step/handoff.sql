-- Optional operator extension. Only in DEV, after routes.sql, in one transaction.
select kandra.assert_dev(kandra.campaign());
do $guard$
begin
  if to_regprocedure('private.kandra_route(uuid,uuid,uuid,text,int,int,int,int,int,int,int)') is null
     or exists(select from private.kandra_step_trials where expires>clock_timestamp()) then
    raise exception 'Fel version eller aktivt tidsprov.';
  end if;
end $guard$;

-- Same-round handoff only. The client cannot supply the next actor, a
-- snapshot, log contents or a dice result. A declined handoff writes nothing.
create function private.kandra_end_turn(f uuid, actor uuid, request_id uuid, version text)
returns jsonb language plpgsql security definer set search_path='' as $handoff$
declare
  viewer uuid:=auth.uid(); trial private.kandra_step_trials; i public.combat_instances;
  c public.combatants; nxt public.combatants; prev jsonb; current_turn jsonb;
  fingerprint jsonb; ordered uuid[]; idx integer; checkpoint jsonb; history jsonb;
  fallback jsonb:=jsonb_build_object('id',request_id,'fallback',true);
begin
  if viewer is null or viewer is distinct from kandra.id('user-magiker') or request_id is null
     or actor is null or version is null or length(version)<>32 or f is null then raise exception 'Behörighet';end if;
  perform pg_advisory_xact_lock(hashtextextended(f::text,418));
  select * into strict trial from private.kandra_step_trials where fight=f and expires>clock_timestamp() for update;
  if trial.campaign=kandra.campaign() or not exists(select from public.campaigns p
     where p.id=trial.campaign and p.created_by=kandra.id('user-sl') and p.name like 'Kandra · isolerat tidsprov %')
     or private.adventure_live_access(f) is not true then raise exception 'Prov';end if;
  perform 1 from public.combatants where combat_id=f order by id for update;
  select * into strict c from public.combatants where id=actor and campaign_id=trial.campaign
    and combat_id=f and source_type='character';
  select * into strict i from public.combat_instances where id=f and campaign_id=trial.campaign
    and status='active' and settings->>'origin'='adventure' for update;
  perform 1 from public.characters pc join public.campaign_members cm
    on cm.campaign_id=pc.campaign_id and cm.user_id=pc.owner_id and cm.role='player'
    where pc.id=c.source_id and pc.campaign_id=trial.campaign and pc.owner_id=viewer
      and pc.is_npc is not true for share of pc,cm;
  if not found then raise exception 'Ägare';end if;
  perform 1 from public.game_sessions where id=i.session_id and campaign_id=i.campaign_id and status='active' for share;
  if not found then raise exception 'Möte';end if;
  perform 1 from public.campaign_maps where id=i.map_id and campaign_id=i.campaign_id and player_visible and fully_revealed for share;
  if not found then raise exception 'Karta';end if;
  perform 1 from public.combat_actions where combat_id=f order by id for update;
  current_turn:=private.adventure_player_turn(f,'state','{}');
  if (current_turn->'owned' ? actor::text) is not true then raise exception 'Figur';end if;
  fingerprint:=jsonb_build_array('end',viewer,actor,version);
  if trial.receipts ? request_id::text then
    if trial.receipts->request_id::text is distinct from fingerprint then raise exception 'Begäran';end if;
    return jsonb_build_object('id',request_id,'repeated',true);
  end if;
  if (current_turn->>'version'=version and current_turn->'busy'='false'::jsonb
      and i.active_actor_id=actor and i.phase='movement' and i.active_responder_id is null
      and c.status='active' and c.current_kp>0 and c.visible_to_players) is not true then raise exception 'Tur';end if;
  -- Limit to the existing uncomplicated ground trial. Never skip a tick,
  -- pending reaction, target choice, spell, reinforcement or round boundary.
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
  if idx is null or idx>=cardinality(ordered) or cardinality(ordered)<>(select count(distinct value) from unnest(ordered) value) then
    return fallback;
  end if;
  select * into strict nxt from public.combatants where combat_id=f and id=ordered[idx+1];
  if nxt.status<>'active' or not exists(select from private.turn_roster(f,viewer) r where r.id=nxt.id) then return fallback;end if;

  -- Mirror the version 2 undo projection. Never return private state in an RPC.
  select coalesce(jsonb_agg(to_jsonb(a)-'created_at'-'updated_at' order by a.round_number desc,a.sequence,a.id),'[]'::jsonb)
    into history from public.combat_actions a where a.combat_id=f
    and (a.round_number>=greatest(1,i.round_number-1) or
      (a.action_type='parry' and a.status='resolved' and a.result#>>'{shield_durability,destroyed}'='true'));
  insert into public.combat_log(combat_id,campaign_id,round_number,phase,actor_id,target_id,event_type,message,details,player_visible)
    values(f,trial.campaign,i.round_number,'movement',actor,null,'turn_end',c.name_snapshot||' avslutar draget',
      jsonb_build_object('next_actor_id',nxt.id,'new_round',false,'round_number',i.round_number),true);
  checkpoint:=jsonb_build_object('version',2,'turn_start',true,'captured_at',clock_timestamp(),'combat_id',f,
    'actor_id',nxt.id,'actor_name',nxt.name_snapshot,'round_number',i.round_number,'phase','movement',
    'active_actor_id',nxt.id,'active_responder_id',null,'initiative',i.initiative,'area_effects','[]'::jsonb,
    'combatants',(select jsonb_agg(jsonb_build_object('id',a.id,'q',a.q,'r',a.r,'flying',a.flying,
       'visible_to_players',a.visible_to_players,'current_kp',a.current_kp,'current_psy',a.current_psy,
       'movement_remaining',a.movement_remaining,'status',a.status,'action_plan',coalesce(a.action_plan,'[]'::jsonb),
       'state',a.state) order by a.sort_order,a.id) from public.combatants a where a.combat_id=f),
    'actions',history,'log_max_id',(select coalesce(max(id),0) from public.combat_log where combat_id=f),
    'area_event_max_id',(select coalesce(max(id),0) from public.combat_area_events where combat_id=f));
  update public.combat_instances set active_actor_id=nxt.id,updated_at=clock_timestamp(),
    settings=i.settings||jsonb_build_object('turn_undo_last',prev,'turn_undo_current',checkpoint) where id=f;
  update private.kandra_step_trials set receipts=receipts||jsonb_build_object(request_id::text,fingerprint)
    where fight=f and expires>clock_timestamp();
  if not found then raise exception 'Tid';end if;
  return jsonb_build_object('id',request_id,'repeated',false,'turn',private.adventure_player_turn(f,'state','{}'));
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
