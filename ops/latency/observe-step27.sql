-- DEV observer for a short window during the step26 six-player run.
-- Run independently of the test clients. Persist nothing. No raw statements,
-- credentials, account names, process IDs, or lock targets in the output.
begin read only;
set local statement_timeout='15s';
set local lock_timeout='300ms';
set local stats_fetch_consistency='none';
do $observe$
declare
 started timestamptz;
 tick timestamptz;
 prev timestamptz;
 stop_at timestamptz;
 sample record;
 samples int:=0;
 busy int:=0;
 max_busy int:=0;
 max_gap numeric:=0;
 active_ticks int:=0;
 move_id bigint;
 last_check timestamptz;
 tally record;
 prev_calls bigint;
 totals jsonb:='[]';
 rows text:='';
begin
 perform kandra.assert_dev(kandra.campaign());
 if not pg_has_role(current_user,'pg_read_all_stats','MEMBER') then
   raise exception 'Observer requires visibility into activity';
 end if;
 select queryid into strict move_id from extensions.pg_stat_statements
 where dbid=(select oid from pg_database where datname=current_database())
 and query ilike 'WITH pgrst_source%move_adventure_combatant%'
 order by calls desc limit 1;
 started=clock_timestamp();prev=started;
 stop_at=started+interval '10 seconds';
 loop
   perform pg_stat_clear_snapshot();
   tick=clock_timestamp();
   exit when tick>=stop_at;
   max_gap=greatest(max_gap,extract(epoch from tick-prev)*1000);
   prev=tick;
   samples=samples+1;
   if last_check is null or tick-last_check>=interval '200 ms' then
     select sum(calls) as n, round(sum(total_exec_time)::numeric,3) as ms,
       sum(shared_blks_read) as reads,sum(temp_blks_written) as temp
       into tally from extensions.pg_stat_statements(false)
       where queryid=move_id and dbid=(select oid from pg_database where datname=current_database());
     if tally.n is distinct from prev_calls then
       totals=totals||jsonb_build_array(jsonb_build_array(round(extract(epoch from tick)*1000),
         tally.n,tally.ms,tally.reads,tally.temp));
       prev_calls=tally.n;
     end if;
     last_check=tick;
   end if;
   busy=0;
   for sample in
     with active as materialized (
       select pid,backend_start,xact_start,wait_event_type,wait_event,
         (query_id=move_id or (application_name ilike '%postgrest%'
             and query ilike '%move_adventure_combatant%')) as moving
       from pg_stat_activity
       where pid<>pg_backend_pid() and datname=current_database()
         and backend_type='client backend' and state='active'
     )
     select count(*) over() as active_count,moving,
       extract(epoch from xact_start)*1000 as tx,
       left(md5(backend_start::text||':'||pid::text),12) as session_tag,
       round(extract(epoch from tick-backend_start)) as session_age_s,
       wait_event_type as wait_type,wait_event as event,
       case when moving and wait_event_type='Lock' then cardinality(pg_blocking_pids(pid)) else 0 end as blockers
     from active
   loop
     busy=sample.active_count;
     if sample.moving then
       rows=rows||case when rows='' then '' else ',' end||json_build_array(
         round(extract(epoch from tick)*1000),round(sample.tx),sample.session_tag,
         sample.session_age_s,sample.wait_type,sample.event,sample.blockers,busy)::text;
     end if;
   end loop;
   max_busy=greatest(max_busy,busy);
   if busy>0 then active_ticks=active_ticks+1;end if;
   perform pg_sleep(0.010);
 end loop;
 perform set_config('probe.observed',json_build_object(
   'start',round(extract(epoch from started)*1000),'end',round(extract(epoch from tick)*1000),
   'samples',samples,'busy',active_ticks,'peak',max_busy,
   'gap',round(max_gap,2),'counters',totals,'moves',('['||rows||']')::json)::text,true);
end $observe$;
select current_setting('probe.observed')::json as observations;
rollback;
