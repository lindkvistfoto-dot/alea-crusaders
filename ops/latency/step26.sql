-- Run on the idle, disposable DEV fixture only. No HTTP, no final commit.
-- Same authenticated role, command and starting state. AB/BA reduces order bias.
-- Reproduce the JSON envelope observed in pg_stat_statements for PostgREST.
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
 ) or (select count(*) in (4,7) and bool_and(user_id in (gm,kandra.id('user-magiker'),
         kandra.id('user-tjuv'),kandra.id('user-anka'),kandra.id('user-probe4'),kandra.id('user-probe5'),kandra.id('user-probe6'))) from public.campaign_members
         where campaign_id=campaign) is not true then raise exception 'Wrong fixture'; end if;
 perform set_config('probe.actor',actor::text,true);
 perform set_config('probe.fight',fight::text,true);
 perform set_config('request.jwt.claim.sub',gm::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',gm,'role','authenticated')::text,true);
end $$;
set local role authenticated;
do $test$
declare
 a public.combatants;
 path jsonb := '[{"q":5,"r":4}]';
 payload json;
 result jsonb;
 expected jsonb;
 wrapped boolean;
 t timestamptz;
 ms numeric;
 samples jsonb := '[]';
begin
 select * into strict a from public.combatants where id=current_setting('probe.actor')::uuid
   and combat_id=current_setting('probe.fight')::uuid and (q,r)=(4,4) and movement_remaining>=1;
 payload=json_build_object('p_combatant_id',a.id,'p_from_q',4,'p_from_r',4,
   'p_expected_remaining',a.movement_remaining,'p_path',path);
 for pair in 1..34 loop
  for arm in 0..1 loop
   wrapped=(pair%2=arm);
   begin
    t=clock_timestamp();
    if wrapped then
     with pgrst_source as (
      select call.pgrst_scalar from (select payload as json_data) input,
       lateral (select * from json_to_record(input.json_data) as body(
          p_combatant_id uuid,p_from_q int,p_from_r int,p_expected_remaining numeric,p_path jsonb)
          limit 1) args,
       lateral (select public.move_adventure_combatant(args.p_combatant_id,args.p_from_q,
          args.p_from_r,args.p_expected_remaining,args.p_path) pgrst_scalar) call
     )
     select (json_agg(t.pgrst_scalar)->0)::jsonb into strict result
       from (select * from pgrst_source limit 1000 offset 0) t;
    else
     result=public.move_adventure_combatant(a.id,4,4,a.movement_remaining,path);
    end if;
    ms=round(1000*extract(epoch from clock_timestamp()-t),3);
    if expected is null then expected=result; end if;
    if result is distinct from expected or (result @> jsonb_build_object('id',a.id,'q',5,'r',4,
      'movement_remaining',a.movement_remaining-1,'spent',1,'interrupted',false,'steps_taken',1)) is not true
      or not exists(select from public.combatants where id=a.id and (q,r)=(5,4)
        and movement_remaining=a.movement_remaining-1 and updated_at=transaction_timestamp()) then
     raise exception 'Unexpected result or timestamp at pair %',pair;
    end if;
    if pair>4 then samples=samples||jsonb_build_object('pair',pair,'wrapped',wrapped,'ms',ms); end if;
    raise sqlstate 'PZ001' using message='Undo one move';
   exception when sqlstate 'PZ001' then null;
   end;
  end loop;
 end loop;
 if not exists(select from public.combatants where id=a.id and (q,r)=(4,4)
    and movement_remaining=a.movement_remaining) then raise exception 'State changed'; end if;
 perform set_config('probe.pairs',samples::text,true);
end $test$;
reset role;
with pairs as (
 select pair, max(ms) filter(where not wrapped) as direct_ms, max(ms) filter(where wrapped) as envelope_ms
 from jsonb_to_recordset(current_setting('probe.pairs')::jsonb) as s(pair int,wrapped boolean,ms numeric) group by pair
)
select json_build_object('pairs',count(*),
 'direct_ms',percentile_disc(array[0.5,0.95,1]) within group(order by direct_ms),
 'envelope_ms',percentile_disc(array[0.5,0.95,1]) within group(order by envelope_ms),
 'paired_delta_ms',percentile_disc(array[0.5,0.95,1]) within group(order by envelope_ms-direct_ms)
) as timings from pairs;
rollback;
