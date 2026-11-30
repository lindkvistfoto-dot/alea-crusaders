-- psql -v area=objects -v observed=<previously reviewed digest> -f ops/kandra/manual-reset.sql
\set ON_ERROR_STOP on
begin isolation level serializable;
set local lock_timeout='3s';
\ir reset-preflight.sql
do $manual$
begin
 if exists(select from public.game_sessions where campaign_id=kandra.campaign() and status='active') then
   raise exception 'An active Kandra session is protected; permanent reset cancelled';
 end if;
end $manual$;
select kandra.reset(kandra.campaign(), :'area', :'observed','ÅTERSTÄLL KANDRA');
commit;
