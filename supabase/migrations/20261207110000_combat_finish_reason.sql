-- Close and record the reason in the same transaction. The old RPC remains
-- available for existing clients and is the only projectile recovery writer.
create function public.combat_finish_and_recover_with_reason(
 p_combat_id uuid, p_allow_recovery boolean, p_percent integer, p_reason text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 battle public.combat_instances%rowtype;
 result jsonb;
begin
 select * into battle from public.combat_instances where id=p_combat_id for update;
 if not found or not coalesce(private.is_admin() or private.is_campaign_gm(battle.campaign_id),false) then
  raise exception 'Bara SL kan avsluta striden.';
 end if;
 if p_reason is null or p_reason not in ('enemies_defeated','party_fled','interrupted') then
  raise exception 'Välj hur striden slutade.';
 end if;
 if battle.status='completed' then
  if battle.settings->>'finish_reason'=p_reason then
   return jsonb_build_object('allowed',battle.settings->'finish_recovery_allowed');
  end if;
  raise exception 'Striden är redan avslutad.';
 end if;
 result := public.combat_finish_and_recover(p_combat_id,p_allow_recovery,p_percent);
 update public.combat_instances set
  completed_at=coalesce(completed_at,now()),
  settings=coalesce(settings,'{}'::jsonb)||jsonb_build_object(
   'finish_reason',p_reason,'finish_recovery_allowed',result->'allowed')
 where id=p_combat_id;
 return result;
end $$;
revoke all on function public.combat_finish_and_recover_with_reason(uuid,boolean,integer,text) from public, anon;
grant execute on function public.combat_finish_and_recover_with_reason(uuid,boolean,integer,text) to authenticated;
