-- 112B. One read-only sample. Use an existing DEV monitoring connection
-- with pg_read_all_stats visibility. In psql 16+ run this file once and
-- then use \watch 2 count=150 during the five-minute two-client test.
-- Never run in a long transaction. No query text, names of users or payloads.
WITH activity AS MATERIALIZED (
  SELECT pid, backend_type,
    CASE WHEN application_name LIKE 'PostgREST%' THEN 'api'
         WHEN application_name='postgres_exporter' THEN 'exporter'
         WHEN usename='supabase_storage_admin' THEN 'storage'
         WHEN usename='supabase_realtime_admin' THEN 'realtime'
         ELSE 'other' END AS service,
    state, wait_event_type, wait_event, query_id,
    round(extract(epoch FROM statement_timestamp()-query_start)*1000) AS ms,
    CASE WHEN wait_event_type='Lock' THEN pg_blocking_pids(pid) END AS blockers
  FROM pg_stat_activity
  WHERE datname=current_database() AND pid<>pg_backend_pid()
)
SELECT statement_timestamp() AS sample_time,
  count(*) FILTER(WHERE backend_type='client backend') AS clients,
  count(*) FILTER(WHERE service='api') AS api_connections,
  count(*) FILTER(WHERE service='api' AND state='active') AS api_active,
  count(*) FILTER(WHERE state IS NULL AND backend_type='client backend') AS hidden,
  coalesce(jsonb_agg(to_jsonb(activity) ORDER BY ms DESC)
    FILTER(WHERE state IS NOT NULL AND state<>'idle'),'[]'::jsonb) AS work
FROM activity;
