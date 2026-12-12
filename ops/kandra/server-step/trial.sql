-- psql -X -v ON_ERROR_STOP=1 -v fight=... -v campaign=... -v enable=true ...
-- Operator action on a disposable campaign only. Never reset a budget here.
begin;
select kandra.assert_dev(kandra.campaign());
select set_config('trial.fight',:'fight',true),set_config('trial.campaign',:'campaign',true),
       set_config('trial.enable',:'enable',true);
do $trial$
declare
  f uuid:=current_setting('trial.fight')::uuid;
  c uuid:=current_setting('trial.campaign')::uuid;
begin
  if current_setting('trial.enable')::boolean then
    if c=kandra.campaign() or not exists(
      select from public.combat_instances i join public.campaigns p on p.id=i.campaign_id
      where i.id=f and i.campaign_id=c and p.created_by=kandra.id('user-sl')
        and p.name like 'Kandra · isolerat tidsprov %' and i.status='active'
    ) then raise exception 'Endast en aktiv isolerad provkopia.';end if;
    insert into private.kandra_step_trials(fight,campaign,expires)
      values(f,c,clock_timestamp()+interval '30 minutes')
      on conflict(fight) do update set expires=excluded.expires,
        ground_key=null,ground=null,samples='[]'::jsonb
        where private.kandra_step_trials.campaign=excluded.campaign;
    if not found then raise exception 'Ingen matchande provstrid.';end if;
    -- One snapshot for the source, object check and ICARUS geometry.
    -- No dynamic blockers are ever included in the reusable mask.
    update private.kandra_step_trials t set
      ground_key=jsonb_build_array(m.id,m.width,m.height,m.pixels_per_meter,
        (select configuration from public.campaign_map_academy where map_id=m.id)),
      ground=private.air_ground_for(m)
    from public.combat_instances i join public.campaign_maps m on m.id=i.map_id and m.campaign_id=i.campaign_id
    where t.fight=f and t.campaign=c and i.id=f and i.campaign_id=c and i.settings->>'position_scope'='battle'
      and not exists(select from public.campaign_map_objects where map_id=m.id and movement_blocking);
  else
    update private.kandra_step_trials set expires=clock_timestamp(),ground_key=null,ground=null where fight=f and campaign=c;
    if not found then raise exception 'Ingen matchande provstrid.';end if;
  end if;
end $trial$;
commit;
