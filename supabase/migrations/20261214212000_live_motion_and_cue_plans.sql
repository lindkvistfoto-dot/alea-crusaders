-- Adapt DEV #1297 and #1316 to LIVE after #1315. No air or place-map dependencies.
set local lock_timeout='3s';
set local statement_timeout='20s';
do $guard$
begin
 if exists(select from public.combat_instances where status in ('active','paused')) then
  raise exception 'Install between encounters only';
 end if;
 if (select md5(prosrc) from pg_proc where oid='private.salamander_ground(public.campaign_maps,public.adventure_map_figures,jsonb)'::regprocedure)
      is distinct from 'a5bb7c93e6c7b9b1887266be1869a873'
    or (select md5(prosrc) from pg_proc where oid='private.adventure_notify(uuid,boolean)'::regprocedure)
      is distinct from 'f58be38c39e6479feb8bb11d2c15e98a' then
   raise exception 'Unexpected LIVE terrain or revision function';
 end if;
end $guard$;

-- Only the static free-floor mask is reusable. The actual outline, dimensions,
-- active object layer, secret passages and combat occupancy stay live.
create table private.movement_mask (
 map_id uuid primary key references public.campaign_map_academy(map_id) on update cascade on delete cascade,
 runs jsonb not null,
 pixels int4multirange not null
);
alter table private.movement_mask enable row level security;
revoke all on private.movement_mask from public, anon, authenticated;

-- Optional derived data must not introduce new validation on map saves.
-- The original path below still checks any data that cannot be compiled.
create function private.compile_movement_mask(runs jsonb) returns int4multirange
language plpgsql immutable strict set search_path='' as $compile$
begin
 if jsonb_typeof(runs)<>'array' then return null;end if;
 return (select range_agg(int4range((r->>0)::int,(r->>0)::int+(r->>1)::int,'[)'))
         from jsonb_array_elements(runs) r);
exception when data_exception then return null;
end
$compile$;
revoke all on function private.compile_movement_mask(jsonb) from public, anon, authenticated;

-- Only the source table's AFTER trigger maintains the private derived row.
-- No RPC or client write permission on the cache.
create function private.refresh_movement_mask() returns trigger
language plpgsql security definer set search_path='' as $refresh$
declare runs_in jsonb; compiled int4multirange;
begin
 if tg_relid<>'public.campaign_map_academy'::regclass or tg_when<>'AFTER' then
   raise exception 'Unexpected mask source';
 end if;
 runs_in=new.configuration#>'{freeSight,runs}';
 if tg_op='UPDATE' and old.map_id=new.map_id and
    (old.configuration#>'{freeSight,runs}') is not distinct from runs_in then return null;end if;
 compiled=private.compile_movement_mask(runs_in);
 if compiled is null then
   delete from private.movement_mask where map_id=new.map_id;
 else
   insert into private.movement_mask(map_id,runs,pixels) values(new.map_id,runs_in,compiled)
   on conflict(map_id) do update set runs=excluded.runs,pixels=excluded.pixels;
 end if;
 return null;
end
$refresh$;
revoke all on function private.refresh_movement_mask() from public, anon, authenticated;
create trigger refresh_movement_mask after insert or update of configuration
 on public.campaign_map_academy for each row execute function private.refresh_movement_mask();

with existing as materialized (
 select map_id,configuration#>'{freeSight,runs}' as runs,
   private.compile_movement_mask(configuration#>'{freeSight,runs}') as pixels
 from public.campaign_map_academy
)
insert into private.movement_mask(map_id,runs,pixels)
 select map_id,runs,pixels from existing where pixels is not null;

CREATE OR REPLACE FUNCTION private.salamander_ground(m public.campaign_maps, f public.adventure_map_figures, route jsonb)
 RETURNS void
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
 config jsonb; mask jsonb; ppm float8; width_px float8; pitch float8;
 edges lseg[]; solid polygon[]; a point; b point; edge lseg; cell jsonb;
 mw int; mh int; free_pixels int4multirange; ix int; iy int; dx float8; dy float8;
begin
 select configuration into config from public.campaign_map_academy where map_id=m.id;
 ppm=coalesce((config->>'pixelsPerMeter')::float8,(to_jsonb(m)->>'pixels_per_meter')::float8,m.height/45.0);
 width_px=sqrt(3::float8)*ppm; pitch=1.5*ppm;
 with outlines as (
  select array(select point((p->>0)::float8,(p->>1)::float8) from jsonb_array_elements(shape->'points') p) pts,
   (shape->>'closed')::boolean closed from jsonb_array_elements(config->'geometry') shape where shape->'movement'='true'
  union all
  select array(select point(o.x+u*w*cos(rad)-v*h*sin(rad),o.y+u*w*sin(rad)+v*h*cos(rad))
    from (values (-1,-1),(1,-1),(1,1),(-1,1)) corners(u,v)),true
  from public.campaign_map_objects o join public.arcane_object_definitions d on d.id=o.object_definition_id
  cross join lateral (select d.width_m*o.scale_factor*ppm/2 w,d.depth_m*o.scale_factor*ppm/2 h,radians(o.rotation::float8) rad) sizes
  where o.map_id=m.id and o.live=(m.objects_initialized_at is not null) and o.movement_blocking and w>0 and h>0
 )
 select array(select lseg(pts[i],pts[1+i%cardinality(pts)]) from outlines,
    generate_series(1,cardinality(pts)-case when closed then 0 else 1 end) i),
   array(select ('('||array_to_string(pts,',')||')')::polygon from outlines where closed and cardinality(pts)>=3)
 into edges,solid;
 mask=config->'freeSight';
 if jsonb_array_length(mask->'runs')>0 then
   mw=(mask->>'width')::int;mh=(mask->>'height')::int;dx=m.width::float8/mw;dy=m.height::float8/mh;
   -- The current map row, geometry and object layer are still authoritative.
   select c.pixels into free_pixels from private.movement_mask c
    where c.map_id=m.id and c.runs=mask->'runs';
   if not found then
     select range_agg(int4range((r->>0)::int,(r->>0)::int+(r->>1)::int,'[)')) into free_pixels from jsonb_array_elements(mask->'runs') r;
   end if;
 end if;
 a=point(width_px*(f.q+f.r/2.0),pitch*f.r);
 for cell in select value from jsonb_array_elements(route) loop
   b=point(width_px*((cell->>0)::int+(cell->>1)::int/2.0),pitch*(cell->>1)::int);edge=lseg(a,b);
   if b[0]-width_px/2<0 or b[0]+width_px/2>m.width or b[1]-ppm<0 or b[1]+ppm>m.height or
      exists(select from unnest(edges) e where edge ?# e) or exists(select from unnest(solid) poly where poly @> b)
      then raise exception 'Färdvägen är blockerad.'; end if;
   if free_pixels is not null then
     -- Enumerate intersected scan lines, then only the narrow X span of this segment within that line.
     for iy in floor(least(a[1],b[1])/dy)::int..floor(greatest(a[1],b[1])/dy)::int loop
       declare t0 float8=0; t1 float8=1; x0 float8; x1 float8; first_t float8; last_t float8;
       begin
         if b[1]<>a[1] then
           t0=(iy*dy-a[1])/(b[1]-a[1]);t1=((iy+1)*dy-a[1])/(b[1]-a[1]);
         end if;
         first_t=greatest(0,least(t0,t1));last_t=least(1,greatest(t0,t1));
         x0=a[0]+first_t*(b[0]-a[0]);x1=a[0]+last_t*(b[0]-a[0]);
         if not free_pixels @> int4range(iy*mw+floor(least(x0,x1)/dx)::int,iy*mw+floor(greatest(x0,x1)/dx)::int+1,'[)') then
           raise exception 'Färdvägen lämnar fri golvyta.'; end if;
       end;
     end loop;
   end if;
   a=b;
 end loop;
end $function$;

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

alter function private.adventure_push_cue() set plan_cache_mode='force_generic_plan';
alter function private.adventure_emit(uuid,uuid,uuid,text,jsonb) set plan_cache_mode='force_generic_plan';
