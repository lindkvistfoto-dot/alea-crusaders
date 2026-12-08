-- LIVE only: effective ambient darkness is zero on maps marked outdoor.
-- Alter one JSON value in the exact reviewed player projection. Preserve the owner,
-- grants, filters, discovery geometry, and every row of user data.
do $ambient$
declare
  target regprocedure := to_regprocedure('public.read_campaign_map_academy_player(uuid)');
  current_definition text;
  previous_acl aclitem[];
begin
  if target is null then
    raise exception 'Expected existing Kartakademin player projection.';
  end if;
  select pg_get_functiondef(oid), proacl into current_definition, previous_acl
    from pg_proc where oid=target;
  if md5(btrim(current_definition, chr(10))) is distinct from '3c82ca73e4d73eb105d0d5ac87747cc0'
     or (length(current_definition)-length(replace(current_definition,$old$'darkness',config->'darkness'$old$,'')))<>length($old$'darkness',config->'darkness'$old$) then
    raise exception 'Kartakademin player projection drift: no changes made.';
  end if;
  execute replace(current_definition,$old$'darkness',config->'darkness'$old$,$new$'darkness',case when config->>'environment'='outdoor' then '0'::jsonb else config->'darkness' end$new$);
  if (select proacl from pg_proc where oid=target) is distinct from previous_acl then
    raise exception 'Player projection grants unexpectedly changed.';
  end if;
end
$ambient$;
