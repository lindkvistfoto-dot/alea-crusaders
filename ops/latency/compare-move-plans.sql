-- DEV only. Run on the idle four-account fixture after setup.sql.
-- An exception subtransaction resets every step to the very same origin.
-- No gameplay, private messages or test settings survive the final rollback.
begin;
set local statement_timeout='15s';
set local lock_timeout='500ms';
select kandra.assert_dev(kandra.campaign());
do $$
declare campaign uuid:=kandra.id('latency-campaign'); fight uuid:=kandra.id('latency-fight-v54');
  actor uuid:=kandra.id('latency-1'); gm uuid:=kandra.id('user-sl');
begin
 if not exists(
   select from public.combat_instances i join public.campaigns c on c.id=i.campaign_id
   where i.id=fight and c.id=campaign and c.created_by=gm and c.name='Kandra · tillfälligt synkprov'
     and i.status='active' and i.phase='movement' and i.active_actor_id=actor
     and i.map_id=kandra.id('latency-map-v1') and i.session_id=kandra.id('latency-session')
     and i.settings->>'position_scope'='battle'
 ) or (select count(*)=4 and bool_and(user_id in (gm,kandra.id('user-magiker'),
         kandra.id('user-tjuv'),kandra.id('user-anka'))) from public.campaign_members
         where campaign_id=campaign) is not true then raise exception 'Wrong fixture'; end if;
 perform set_config('probe.actor',actor::text,true);
 perform set_config('probe.fight',fight::text,true);
 perform set_config('probe.player',kandra.id('user-anka')::text,true);
 perform set_config('request.jwt.claim.sub',gm::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',gm,'role','authenticated')::text,true);
end $$;
set local role authenticated;
do $$
declare
 a public.combatants; path jsonb; result jsonb; expected jsonb; opt boolean;
 t timestamptz; elapsed numeric; samples jsonb:='[]'; player text:=current_setting('probe.player');
begin
 select * into strict a from public.combatants where id=current_setting('probe.actor')::uuid
   and combat_id=current_setting('probe.fight')::uuid and q in (4,5) and r=4 and movement_remaining>=1;
 path=jsonb_build_array(jsonb_build_object('q',9-a.q,'r',a.r));
 -- Four warm-up pairs, then twenty measured pairs in AB / BA order.
 for pair in 1..24 loop
  for arm in 0..1 loop
   opt=(pair%2=arm);
   begin
    perform set_config('plan_cache_mode',case when opt then 'force_generic_plan' else 'auto' end,true);
    t=clock_timestamp();
    result=public.move_adventure_combatant(a.id,a.q,a.r,a.movement_remaining,path);
    elapsed=round(1000*extract(epoch from clock_timestamp()-t),3);
    if expected is null then expected=result; end if;
    if result is distinct from expected or (result @> jsonb_build_object('id',a.id,'q',9-a.q,'r',a.r,
       'movement_remaining',a.movement_remaining-1,'spent',1,'interrupted',false,'steps_taken',1)) is not true
       or not exists(select from public.combatants where id=a.id and q=9-a.q and r=a.r
                          and movement_remaining=a.movement_remaining-1) then
      raise exception 'Different move result in pair %',pair;
    end if;
    if pair>4 then samples=samples||jsonb_build_object('pair',pair,'optimized',opt,'ms',elapsed); end if;
    raise sqlstate 'PZ001' using message='Undo this step';
   exception when sqlstate 'PZ001' then null;
   end;
  end loop;
 end loop;
 -- The same cached RPC must re-check identity, origin and budget.
 perform set_config('plan_cache_mode','force_generic_plan',true);
 begin
  perform set_config('request.jwt.claim.sub',player,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',player,'role','authenticated')::text,true);
  perform public.move_adventure_combatant(a.id,a.q,a.r,a.movement_remaining,path);
  raise exception 'Player was able to move as GM';
 exception when insufficient_privilege then
  if sqlerrm<>'Endast SL kan flytta en kombattant.' then raise; end if;
 end;
 begin
  perform public.move_adventure_combatant(a.id,a.q,a.r,a.movement_remaining+1,path);
  raise exception 'Stale budget accepted';
 exception when raise_exception then
  if sqlerrm<>'Outdated movement state or inactive actor' then raise; end if;
 end;
 perform public.move_adventure_combatant(a.id,a.q,a.r,a.movement_remaining,path);
 begin
  perform public.move_adventure_combatant(a.id,a.q,a.r,a.movement_remaining,path);
  raise exception 'Replayed move accepted';
 exception when raise_exception then
  if sqlerrm<>'Figuren har flyttats.' then raise; end if;
 end;
 perform set_config('probe.moves',samples::text,true);
end $$;
reset role;
do $$
declare fight uuid:=kandra.id('latency-fight-v54');
begin
 if (select count(*) from private.adventure_live_events where encounter_id=fight
    and kind='move' and moved_at>=transaction_timestamp())<>1
 or (select count(distinct topic)=4 and count(*)=4 from realtime.messages
    where topic like 'alea-cues:'||fight||':%' and inserted_at>=transaction_timestamp()
    and event='cue') is not true then raise exception 'Unexpected move delivery'; end if;
end $$;
with paired as (
 select pair, max(ms) filter(where not optimized) as auto_ms, max(ms) filter(where optimized) as generic_ms
 from jsonb_to_recordset(current_setting('probe.moves')::jsonb) as s(pair int, optimized boolean, ms numeric) group by pair
)
select count(*) as pairs, count(*) filter(where generic_ms<auto_ms) as faster,
 percentile_disc(array[0.5,0.95,1]) within group(order by auto_ms) as auto_ms,
 percentile_disc(array[0.5,0.95,1]) within group(order by generic_ms) as generic_ms
from paired;
rollback;
