-- Minimal bridge for maps that predate the object editor. No existing figure or save is rewritten.
alter table public.campaign_maps add column if not exists objects_initialized_at timestamptz;
alter table public.campaign_map_objects add column if not exists live boolean not null default false,
  add column if not exists scale_factor numeric not null default 1;
do $check$
begin
  if exists (
    select from (values ('campaign_maps','objects_initialized_at','timestamp with time zone','YES',null::text),
      ('campaign_map_objects','live','boolean','NO','false'),
      ('campaign_map_objects','scale_factor','numeric','NO','1')) expected(t,c,typ,nullable,def)
    left join information_schema.columns x on x.table_schema='public' and x.table_name=t and x.column_name=c
    where (x.data_type,x.is_nullable,x.column_default) is distinct from (typ,nullable,def)
  ) then raise exception 'Unexpected campaign object column definition'; end if;
end $check$;
alter table public.campaign_map_objects add constraint prepared_map_object_finite_scale
  check (scale_factor>0 and scale_factor<'Infinity'::numeric);
