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
      on conflict(fight) do update set expires=excluded.expires
        where private.kandra_step_trials.campaign=excluded.campaign;
  else
    update private.kandra_step_trials set expires=clock_timestamp() where fight=f and campaign=c;
  end if;
  if not found then raise exception 'Ingen matchande provstrid.';end if;
end $trial$;
commit;
