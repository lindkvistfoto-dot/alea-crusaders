-- Reuse plans on the same connection, never combat data or recipients.
-- Keep the existing function identities, visibility checks and grants.
do $guard$
begin
 perform 'private.adventure_notify(uuid,boolean)'::regprocedure;
 perform 'private.icarus_objects(uuid)'::regprocedure;
end $guard$;

CREATE OR REPLACE FUNCTION private.adventure_notify(fight uuid, board boolean)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO ''
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
declare next_revision bigint;
begin
 insert into public.adventure_live_signals as s values(fight,1,board::int)
 on conflict(encounter_id) do update set revision=s.revision+1,
   state_revision=s.state_revision+board::int returning revision into next_revision;
 return next_revision;
end $function$;

CREATE OR REPLACE FUNCTION private.icarus_objects(f uuid)
 RETURNS TABLE(q integer, r integer, mode text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
begin
 return query
 with recursive cells(x,y,u,v,n,kind) as (
  select o.q,o.r,(p->>'q')::int,(p->>'r')::int,o.rotation::int,coalesce(o.properties->>'movement_mode','blocked')
  from public.combat_battlefield_objects o cross join lateral jsonb_array_elements(o.footprint) p
  where o.combat_id=f
  union all select x,y,-v,u+v,n-1,kind from cells where n>0
 )
 select x+u,y+v,kind from cells where n=0;
end $function$;

alter function private.adventure_push_cue() set plan_cache_mode='force_generic_plan';
alter function private.adventure_emit(uuid,uuid,uuid,text,jsonb) set plan_cache_mode='force_generic_plan';
