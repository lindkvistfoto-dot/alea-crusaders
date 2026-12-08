-- Release candidate fixture, not an executable migration.
-- Register this function as the final switch only after LIVE Edge has verified
-- the prepared-battle response and the earlier scoped migrations are present.
create or replace function public.read_prepared_adventure_capability(p_campaign uuid)
returns jsonb language sql stable security definer set search_path='' as $fn$
 select case when p_campaign is not null and auth.uid() is not null and
   (private.is_campaign_member(p_campaign) or private.is_campaign_gm(p_campaign) or private.is_admin()) and
   to_regprocedure('public.read_adventure_hex(uuid,uuid,boolean)') is not null and
   to_regprocedure('public.read_adventure_battle_preparation_for_map(uuid,uuid,uuid)') is not null and
   to_regprocedure('public.play_prepared_adventure_encounter(uuid,uuid,uuid,integer,uuid,jsonb,jsonb)') is not null and
   to_regprocedure('public.prepared_adventure_raster_plan(uuid,uuid)') is not null and
   to_regprocedure('public.move_adventure_combatant(uuid,integer,integer,numeric,jsonb)') is not null
  then jsonb_build_object('version',1,'campaign_id',p_campaign,'prepared_raster',true)
  else null end
$fn$;
revoke all on function public.read_prepared_adventure_capability(uuid) from public,anon,authenticated;
grant execute on function public.read_prepared_adventure_capability(uuid) to authenticated;
