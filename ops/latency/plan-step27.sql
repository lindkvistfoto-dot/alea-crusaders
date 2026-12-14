-- Isolated statement-plan comparison for the same DEV fixture as step26.sql.
-- Run on an idle fixture with no clients. Only the probe statement is prepared.
-- Its counters describe this session, never another connection in the REST pool.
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
 payload json;
 result jsonb;
 expected jsonb;
 mode text;
 t timestamptz;
 ms numeric;
 samples jsonb:='[]';
 generic_before bigint;
 custom_before bigint;
 statement_text text;
begin
 select * into strict a from public.combatants where id=current_setting('probe.actor')::uuid
   and combat_id=current_setting('probe.fight')::uuid and (q,r)=(4,4) and movement_remaining>=1;
 payload=json_build_object('p_combatant_id',a.id,'p_from_q',4,'p_from_r',4,
   'p_expected_remaining',a.movement_remaining,'p_path','[{"q":5,"r":4}]'::jsonb);
 prepare kandra_step27(json) as
   select public.move_adventure_combatant(b.p_combatant_id,b.p_from_q,b.p_from_r,
     b.p_expected_remaining,b.p_path)
   from json_to_record($1) as b(p_combatant_id uuid,p_from_q integer,p_from_r integer,
     p_expected_remaining numeric,p_path jsonb);
 begin
  statement_text=format('execute kandra_step27(%L)',payload);
  -- First use auto by itself (6 warmup + 30 steps). Then rotate all six permutations of the three modes.
  for i in 1..66 loop
   for slot in 1..3 loop
    if i<=36 and slot>1 then continue; end if;
    mode=case when i<=36 then 'auto' else
     (array['auto','force_generic_plan','force_custom_plan'])[
       1+((i-1)+(slot-1)*case when i%6<3 then 1 else 2 end)%3] end;
    select generic_plans,custom_plans into strict generic_before,custom_before
     from pg_prepared_statements where name='kandra_step27';
    begin
     perform set_config('plan_cache_mode',mode,true);
     t=clock_timestamp();
     execute statement_text into strict result;
     ms=round(1000*extract(epoch from clock_timestamp()-t),3);
     if expected is null then expected=result; end if;
     if result is distinct from expected or (result @> jsonb_build_object('id',a.id,'q',5,'r',4,
       'movement_remaining',a.movement_remaining-1,'spent',1,'interrupted',false,'steps_taken',1)) is not true
       or not exists(select from public.combatants where id=a.id and (q,r)=(5,4)
        and movement_remaining=a.movement_remaining-1) then raise exception 'Different result'; end if;
     raise sqlstate 'PZ001' using message='Undo one move';
    exception when sqlstate 'PZ001' then null;
    end;
    select samples||jsonb_build_object('i',i,'mode',mode,'ms',ms,
       'generic',generic_plans-generic_before,'custom',custom_plans-custom_before)
      into strict samples from pg_prepared_statements where name='kandra_step27';
   end loop;
  end loop;
  if not exists(select from public.combatants where id=a.id and (q,r)=(4,4)
    and movement_remaining=a.movement_remaining) then raise exception 'Did not roll back'; end if;
  perform set_config('probe.plans',samples::text,true);
 exception when others then
  deallocate kandra_step27;
  raise;
 end;
 deallocate kandra_step27;
end $test$;
reset role;
select case when i<=6 then 'warmup' when i<=36 then 'auto_only' else mode end as arm, count(*) as n,
 sum(generic) as generic_plans, sum(custom) as custom_plans,
 percentile_disc(array[0.5,0.95,1]) within group(order by ms) as ms
 from jsonb_to_recordset(current_setting('probe.plans')::jsonb)
   as s(i int,mode text,ms numeric,generic int,custom int)
 group by 1 order by 1;
rollback;
