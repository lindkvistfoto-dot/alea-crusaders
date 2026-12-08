-- Install after the reviewed combat migrations. Empty by design.
-- An operator explicitly enables each rehearsed campaign only after Edge verification.
create table private.prepared_adventure_campaigns (
  campaign_id uuid primary key references public.campaigns(id) on delete cascade,
  enabled_at timestamptz not null default now()
);
alter table private.prepared_adventure_campaigns enable row level security;
revoke all on private.prepared_adventure_campaigns from public, anon, authenticated, service_role;

create function public.read_prepared_adventure_capability(p_campaign uuid)
returns jsonb language sql stable security definer set search_path='' as $fn$
 select case when auth.uid() is not null
   and (private.is_campaign_member(p_campaign) or private.is_campaign_gm(p_campaign) or private.is_admin())
   and exists (select 1 from private.prepared_adventure_campaigns where campaign_id=p_campaign)
   and has_table_privilege('authenticated',to_regclass('public.adventure_player_encounters'),'SELECT')
   and not exists (
     select from unnest(array[
       'public.read_adventure_hex(uuid,uuid,boolean)',
       'public.command_adventure_hex(uuid,uuid,integer,text,jsonb)',
       'public.read_adventure_battle_preparation_for_map(uuid,uuid,uuid)',
       'public.save_adventure_battle_preparation_for_map(uuid,uuid,uuid,integer,jsonb)',
       'public.play_prepared_adventure_encounter(uuid,uuid,uuid,integer,uuid,jsonb,jsonb)',
       'public.set_adventure_encounter_paused(uuid,boolean)',
       'public.move_adventure_combatant(uuid,integer,integer,numeric,jsonb)',
       'public.combat_finish_and_recover(uuid,boolean,integer)'
     ]) as required(signature)
     where has_function_privilege('authenticated',to_regprocedure(signature),'EXECUTE') is not true
   )
   and has_function_privilege('service_role',to_regprocedure('public.prepared_adventure_raster_plan(uuid,uuid)'),'EXECUTE')
   and not has_function_privilege('authenticated',to_regprocedure('public.prepared_adventure_raster_plan(uuid,uuid)'),'EXECUTE')
  then jsonb_build_object('version',1,'campaign_id',p_campaign,'prepared_raster',true)
  else null end
$fn$;
revoke all on function public.read_prepared_adventure_capability(uuid) from public, anon, authenticated, service_role;
grant execute on function public.read_prepared_adventure_capability(uuid) to authenticated;
notify pgrst,'reload schema';
