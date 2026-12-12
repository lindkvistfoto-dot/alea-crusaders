-- Operator-only, idle four-account DEV fixture. Nothing is committed.
-- Run after the client test has signed out and before fixture cleanup.
-- Comparing the first call with the next five isolates reuse in one session.
-- This does not model connection pooling, network delays or visible frames.
begin;
set local statement_timeout='12s';
set local lock_timeout='500ms';
set local track_functions='all';
set local plan_cache_mode=auto;
select kandra.assert_dev(kandra.campaign());
do $$ begin
  if not exists(
    select 1 from public.combat_instances i join public.campaigns c on c.id=i.campaign_id
    where i.id=kandra.id('latency-fight-v54') and i.campaign_id=kandra.id('latency-campaign') and c.created_by=kandra.id('user-sl')
    and c.name='Kandra · tillfälligt synkprov' and i.active_actor_id=kandra.id('latency-1')
    and i.status='active' and not exists (
      select 1 from public.campaign_members m where m.campaign_id=c.id
      and m.user_id not in (kandra.id('user-sl'),kandra.id('user-anka'),kandra.id('user-tjuv'),kandra.id('user-magiker'))
    )
  ) then raise exception 'Wrong fixture';end if;
  perform set_config('request.jwt.claim.sub',kandra.id('user-sl')::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',kandra.id('user-sl'),'role','authenticated')::text,true);
end $$;
set local role authenticated;
do $$
declare a public.combatants; t timestamptz; durations numeric[]:='{}';
begin
 for i in 1..6 loop
  select * into strict a from public.combatants where id='990d295d-a7d2-f19e-d391-6c48a46048f8' and combat_id='c6204268-7835-4775-b539-1037a198482d' and q in (4,5) and r=4;
  t=clock_timestamp();
  perform public.move_adventure_combatant(a.id,a.q,a.r,a.movement_remaining,jsonb_build_array(jsonb_build_object('q',9-a.q,'r',a.r)));
  durations=array_append(durations,round(1000*extract(epoch from clock_timestamp()-t),2));
 end loop;
 perform set_config('alea.probe_durations',array_to_json(durations)::text,true);
end $$;
reset role;
select current_setting('alea.probe_durations')::json as durations,
  (select json_agg(l) from (select funcname,calls,round(total_time::numeric,2) as totals,round(self_time::numeric,2) as own
     from pg_stat_xact_user_functions where calls>0 order by self_time desc limit 9) l) as functions;
rollback;
